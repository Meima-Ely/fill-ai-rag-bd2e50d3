# Fix `index-rag` for PDF sources

## Problem

Indexing a PDF in the Knowledge Base fails with a non-2xx response. Three concrete bugs in `supabase/functions/index-rag/index.ts`:

1. **Stack overflow on PDF bytes.** `btoa(String.fromCharCode(...bytes))` spreads every byte as a function argument. For any non-trivial PDF this throws `RangeError: Maximum call stack size exceeded` before we ever reach the AI gateway.
2. **Wrong content-type for PDFs at the AI gateway.** PDFs are sent as `image_url` with `data:application/pdf;base64,...`. Gemini's `image_url` channel expects images. PDFs must be passed as a `file` part (`{ type: "file", file: { filename, file_data: dataUrl } }`) or pre-rendered to images.
3. **Silent failure path.** When extraction returns an empty string, the function still marks the source `ready` with `chunks_count: 0`, so the user sees "indexed" but search returns nothing. We should surface an error instead.

There is also a latent issue: very large PDFs would exceed the 2s CPU budget if we tried to OCR them inline. We keep this fix scoped to small/medium PDFs (the current product limit) and return a clear error for oversized inputs rather than introducing an external OCR service in this pass.

## Changes (single file: `supabase/functions/index-rag/index.ts`)

1. Replace the `btoa(String.fromCharCode(...bytes))` call with a chunked base64 encoder that walks the `Uint8Array` in 8 KB slices — safe for files up to the 20 MB upload cap.
2. In `extractText`, branch on mime:
   - `text/*`, `.txt`, `.csv`, `.json` → decode as UTF-8 (unchanged).
   - `application/pdf` → call Lovable AI Gateway with a `file` content part:
     ```ts
     content: [
       { type: "text", text: "Extract all readable text..." },
       { type: "file", file: { filename: name, file_data: `data:application/pdf;base64,${b64}` } },
     ]
     ```
     Use `google/gemini-2.5-flash`.
   - DOCX / other office formats → return empty and let the caller surface a clear error (full DOCX support is out of scope for this fix).
3. Guard against oversized PDFs (> ~10 MB raw) by returning a 400 with `"PDF too large to index — please upload a smaller file or split it"` before calling the gateway.
4. Check the gateway response status: log and throw on 429 / 402 / 5xx with a message that propagates to the client (`"AI extraction failed: <status>"`).
5. After chunking, if `chunks.length === 0`, mark the source `status = 'failed'` and return 422 with `"No text could be extracted from this document"` instead of silently succeeding.
6. Add `console.error` around the download, extraction, and insert steps so future failures show up in `edge_function_logs`.

## Out of scope

- Switching to an external PDF service (iLovePDF etc.).
- DOCX / XLSX extraction.
- Re-indexing existing sources that were marked `ready` with 0 chunks (user can delete + re-upload).

## Verification

1. Redeploy `index-rag`.
2. From the Knowledge Base UI, upload a small text-based PDF → expect `status = ready` and `chunks_count > 0`.
3. Upload a 15 MB PDF → expect a clean 400 with the size message, not a 500.
4. Upload a `.txt` file → still works (regression check).
5. Tail `edge_function_logs index-rag` to confirm no `RangeError` and that gateway non-2xx responses are logged.
