# Embed Signature into PDF + Download

When the signer submits, the `submit-signature` Edge Function will stamp the signature image into the original PDF using `pdf-lib`, store the signed PDF in the `documents` bucket, and return a signed download URL. The Sign page will then show a "Download signed document" button.

## 1. Database migration

Add a column to track the signed PDF location:

```sql
ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS signed_pdf_path text;
```

(Status enum already covers `signed`; no other schema change needed.)

## 2. `submit-signature` edge function changes

After updating `signature_requests` with the signature data:

1. Load `documents` row → get `file_path`, `mime_type`, `user_id`.
2. Skip embedding if `mime_type` is not a PDF (return as today, no `signed_pdf_url`).
3. Download original PDF from the `documents` storage bucket via service role.
4. Use `pdf-lib` (`https://esm.sh/pdf-lib@1.17.1`) to:
   - Load the PDF.
   - Embed the signature image (PNG via `embedPng`, JPEG via `embedJpg`, detected from the `data:` URI prefix).
   - Draw it on the **last page**, bottom-right area: width 180pt, height 60pt, placed `40pt` from right edge, `40pt` from bottom — keeps document content fully intact (no overlap with body text, just stamped in the signature zone).
   - `pdf.save()` → `Uint8Array`.
5. Upload to `documents` bucket at path `${doc.user_id}/signed/${signature_request_id}.pdf` with `upsert: true` and `contentType: application/pdf`.
6. Update `signature_requests.signed_pdf_path` with that path.
7. Generate a 24h signed URL via `supabase.storage.from('documents').createSignedUrl(path, 86400)`.
8. Continue sending the confirmation email (unchanged).
9. Return `{ ok: true, signed_pdf_url }` (null when not a PDF or embedding failed — embedding errors are caught so the signature itself still saves).

## 3. `get-signature-request` edge function

If the request status is `signed` and `signed_pdf_path` is set, also return a fresh 24h signed URL as `signed_pdf_url` in the response so a returning signer can re-download.

## 4. Frontend — `src/pages/Sign.tsx`

- Extend `SigData['request']` with optional `signed_pdf_url?: string | null`.
- Add local state `signedPdfUrl` initialised from `j.request.signed_pdf_url`.
- In `handleSubmit`, read `signed_pdf_url` from the function response and store it in state.
- In the "Thanks for signing!" success block, render a `Download signed document` button (lucide `Download` icon) that links to `signedPdfUrl` with `download` attribute and `target="_blank"`. Only show it when the URL exists.

## Technical notes

- `pdf-lib` runs fine in Deno via esm.sh and matches the version already used in `SignaturePlacer.tsx`.
- Signature placement is fixed (bottom-right of last page) — this matches the simple "stamp" flow in `submit-signature`. The richer drag-to-place flow in `SignaturePlacer` is unchanged and still used by the document owner; this only covers the signer-side automatic embedding.
- All document content remains intact because we only call `drawImage` on the existing page; we never rewrite content.
- Storage path lives under the **owner's** user folder so existing RLS/storage policies for `documents` keep working (owner can list, signed URL works for the signer without auth).
- Embedding is wrapped in try/catch — failure logs an error but does not block the signature submission.
