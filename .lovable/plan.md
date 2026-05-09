## Goal

Make the signed PDF reliably saved to storage on every signing, and downloadable from all three places: `/sign/:token`, `/documents`, and the signing confirmation email.

## Findings

- The signed PDF actually IS being saved today (all 6 `signed` requests have `signed_pdf_path` set and the file exists in the `documents` bucket).
- BUT the path can fail silently: `submit-signature` wraps the whole PDF-build + upload in `try/catch` that only logs the error and still returns `ok:true` with `signed_pdf_url: null`. If `pdf-lib` or the upload throws, the request gets marked `signed` with no PDF and the user sees a missing object.
- `/documents` download always opens the **original** `file_path`, never the signed version — so for a signed request the file the user expects (with signature drawn) is unreachable from the dashboard.
- The signing confirmation email sent by `submit-signature` (`sendConfirmation`) contains no link at all — there is nothing to click to retrieve the signed PDF.
- `get-signature-request` already returns a fresh signed URL for `signed_pdf_path` on every visit, so `/sign/:token` works **as long as** the upload actually happened. We need to guarantee that.

## Plan

### 1. Harden `submit-signature` so the signed PDF is always saved (or the request fails loudly)

In `supabase/functions/submit-signature/index.ts`:

- Move the `signature_requests` `status='signed'` update to AFTER the PDF build + upload succeeds. Order:
  1. Validate fields, mark request `processing` (or just keep current `pending/viewed`).
  2. Build the PDF, upload to `documents/{user_id}/signed/{request_id}.pdf` with `contentType: "application/pdf"` and `upsert: true`.
  3. Read the object back (`supabase.storage.from('documents').list(...)` or a HEAD via `createSignedUrl` + size check) to confirm it really exists.
  4. Only then update `signature_requests` with `status='signed'`, `signed_at`, `ip_address`, `signed_field_values`, AND `signed_pdf_path` in a single `update`.
- Replace the silent `catch` around `buildSignedPdf` with one that returns HTTP 500 and a clear `{ error: "..." }` so the front-end shows a real failure instead of a broken success.
- Add explicit logs around the upload step (`[submit-signature] uploading to <path>`, `[submit-signature] upload ok size=<n>`).
- Send the confirmation email AFTER we have a valid signed URL, and include a "Download signed document" button pointing at a fresh 7-day signed URL.

### 2. Make `/documents` download the signed PDF when available

In `src/pages/Documents.tsx`:

- Extend the `select` to also pull the most recent `signature_requests` row per document (`signed_pdf_path`, `status`).
- In `download(d)`, prefer `signed_pdf_path` over `file_path` when the document has a signed signature request. Fall back to original `file_path` otherwise.
- Show a small "Signé" badge when a signed version exists.

### 3. Confirmation email: add a real download CTA

In `submit-signature` `sendConfirmation`:

- Accept a `signedUrl` argument and render a button "Télécharger le document signé" linking to the freshly-created 24h signed URL.
- If `signedUrl` is null (shouldn't happen after step 1, but defensive), omit the button and add a line "You will receive the signed copy shortly."

### 4. One-time backfill check (read-only)

Run a `read_query` to confirm that all current `status='signed'` rows have a `signed_pdf_path` whose object exists in storage. If any are missing, list them so the user can decide whether to ask signers to re-sign — no automated migration needed since today every row is intact.

## Verification

1. Sign a fresh document via `/sign/:token` end-to-end → expect:
   - `submit-signature` logs `upload ok`.
   - Response contains a working `signed_pdf_url`.
   - "Télécharger le document signé" button on the success screen downloads the file.
2. Open `/documents` → the just-signed doc shows a "Signé" badge and the download icon returns the **signed** PDF (with signature + stamp visible).
3. Inbox: confirmation email has a "Télécharger le document signé" button that opens the same signed PDF.
4. Force a failure (temporarily corrupt `file_path`) and confirm `submit-signature` returns 500 instead of silently marking the request as signed.

## Out of scope

- No DB schema changes.
- No changes to `analyze-document`, `generate-template`, `fill-document`, or MCP code.
- No UI redesign of the Documents list beyond adding the badge + smarter download target.
