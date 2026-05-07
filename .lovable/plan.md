
# Recipient field-filling on the sign page

Today `/sign/:token` only collects a signature. We'll add a step where the recipient fills the document's form fields (from `document_fields`), then signs. The final PDF will contain both the filled values and the signature, and the recipient can download it.

## Flow

```text
Open link → [Fill fields] → [Sign] → Submit
   → Backend fills PDF (AcroForm or overlay) + stamps signature
   → Recipient downloads completed PDF
```

If the document has zero fields, the fill step is skipped automatically and the page behaves as today.

## 1. `get-signature-request` edge function

Also return the document's fields so the public sign page can render them without auth:

- Query `document_fields` for `document_id`, select `id, field_name, field_type, required, value, page_number, acro_field_name`.
- Add `fields: [...]` to the response payload.
- (No schema change — `value` is the owner's prefill; we surface it as the initial value for each input.)

## 2. `submit-signature` edge function

Accept filled values from the recipient and bake them into the same signed PDF, in one pass:

- New body shape: `{ token, signature_data, field_values?: Record<string, string> }`.
- After auth/expiry checks and updating `signature_requests` (now also persist `field_values` into a new `jsonb` column — see migration), do the PDF work in one combined helper `buildSignedPdf()`:
  1. Download original PDF from `documents` bucket.
  2. Load with `pdf-lib`. Fetch `document_fields` for the document.
  3. **Fill fields** using the same logic already proven in `fill-document`:
     - Try AcroForm `setText / check / select` keyed by `acro_field_name` (fallback to direct name match).
     - If no AcroForm match, fall back to widget-rect overlay using `Helvetica`.
     - If no widgets either, skip silently (signature still applied).
     - Call `form.flatten()` when any AcroForm fields were filled.
  4. **Embed signature** image (PNG/JPEG from data URL) on the last page bottom-right (same placement as today: 180×60pt, 40pt from edges).
  5. `pdf.save()` → upload to `${doc.user_id}/signed/${signature_request_id}.pdf` with `upsert: true`.
  6. Generate 24h signed URL, update `signature_requests.signed_pdf_path` and `signed_field_values`.
- Keep email confirmation unchanged.
- Response unchanged: `{ ok: true, signed_pdf_url }`.

To avoid a 600+ line copy/paste, factor the AcroForm + overlay logic into a small inline helper inside `submit-signature/index.ts` (the file stays self-contained — edge functions can't share local modules cleanly across functions). Code is borrowed from `fill-document`, trimmed: no rate-limit / auth / RLS branching, no summary page, no audit log.

## 3. Database migration

```sql
ALTER TABLE public.signature_requests
  ADD COLUMN IF NOT EXISTS signed_field_values jsonb;
```

Stored so the owner can later see what the signer entered. No RLS change — existing owner-only policies apply.

## 4. Frontend — `src/pages/Sign.tsx`

Add a two-step flow with a small stepper UI:

- Extend `SigData` with `fields: Array<{ id; field_name; field_type; required; value; page_number; acro_field_name }>`.
- New state:
  - `step: "fill" | "sign" | "done"` — initialised to `"fill"` if `fields.length > 0` and not yet signed, else `"sign"`.
  - `fieldValues: Record<string, string>` — keyed by `field.id`, initialised from each field's `value` (owner prefill) so the recipient sees defaults.
- Fill step UI (replaces the right-side card content while `step==="fill"`):
  - Render one input per field, grouped in a scrollable card.
  - Use `<Input type="text">` for `text/email/number/date` (mapped to native types where useful), `<Textarea>` for long text, `<Checkbox>` for `checkbox`, `<Input type="date">` for `date`.
  - Show `*` for required fields.
  - "Continue to signature" button — disabled until all required fields are filled. On click → `setStep("sign")`.
- Sign step: existing signature pad UI, with a "Back" button to return to fill.
- Submit: pass `field_values: fieldValues` alongside `signature_data` to `submit-signature.invoke`. On success, set `signedPdfUrl` and switch the success block (already exists) which already shows the "Download signed document" button.
- If `fields.length === 0`, skip step entirely (start at `"sign"`, no Back button).

The PDF preview iframe on the left stays visible during both steps so the recipient can refer to it while filling.

## Technical notes

- All AcroForm/overlay logic lives server-side in `submit-signature` — the recipient never needs auth and never directly calls `fill-document` (which is owner-gated and rate-limited).
- We do NOT modify or call `fill-document`. The recipient's filled+signed PDF is a separate artifact under `${owner_id}/signed/${request_id}.pdf` so the owner's own filled copy under `filled/${document_id}.pdf` is untouched.
- Validation: server enforces required fields by re-checking against `document_fields.required` before building the PDF; returns 400 with the missing field names if any are blank.
- Field ordering on the form: `ORDER BY page_number ASC, created_at ASC` so the recipient sees them in document order.
- No new dependencies — `pdf-lib` is already imported in `submit-signature`.
- No frontend route changes; only `Sign.tsx` is touched.
