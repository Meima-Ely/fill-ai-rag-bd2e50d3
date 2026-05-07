## Goal
Make `submit-signature` place visuals inside the actual signature widgets created by `generate-template` instead of relying on text-name matching alone.

## What I found
- `generate-template` creates AcroForm fields named `field_0`, `field_1`, etc., and stores the human label separately in `document_fields.field_name`.
- In `submit-signature`, normal text/date fields are filled correctly, but:
  - company stamp currently depends on label regex matching only
  - signer signature is currently drawn in a fixed spot at the bottom-right of the last page, not inside the signature field widget
- Recent logs confirm this:
  - `brand_config loaded: yes stamp.enabled: true`
  - `company stamp drawn on 0 field(s)`
  - the inspected document only had one signature field row: `field_5 / Signature Stagiaire`
- That means the current logic is not using the actual signature widget rectangles, which is why signature fields remain visually empty.

## Plan

### 1. Add a dedicated signature-field placement pipeline in `submit-signature`
Refactor the PDF build flow so signature-type fields are handled separately from normal text fields.

This pipeline will:
- load all `document_fields` with `field_type = 'signature'`
- inspect all AcroForm fields in the PDF
- match each signature definition to the correct widget by:
  1. `acro_field_name` exact match first
  2. fallback to generated field index (`field_5` ↔ index 5)
  3. fallback to ordered position when needed

### 2. Classify each signature field as company stamp vs signer signature
For every matched signature field, classify it using the human-readable `field_name`.

Rules:
- Company stamp field if label matches words like:
  - `cachet`, `tampon`, `stamp`, `signature`
  - plus company terms like `entreprise`, `company`, `societe`, `société`
- Signer field for labels like:
  - `stagiaire`, `client`, `prestataire`, `signataire`, `signer`
- Safe fallback:
  - if there is exactly one signature field and no company match, treat it as the signer field

### 3. Draw the correct image inside the matched widget rectangle
Use the widget rectangle for the actual AcroForm field and render into that box.

Implementation behavior:
- Company field:
  - call the existing stamp renderer inside that widget rect
- Signer field:
  - embed `signature_data` image and draw it centered/scaled inside that widget rect
- Preserve page detection from the widget `/P` reference
- Scale images to fit the field bounds without overflow

### 4. Stop treating signature widgets like normal text fields
Adjust `submit-signature` logic so signature-type definitions are no longer expected to be filled like text inputs.

This includes:
- excluding signature fields from normal text fill logic
- excluding them from “missing required text fields” validation when they are satisfied by:
  - `signature_data` for signer signature fields
  - enabled brand stamp for company signature fields

### 5. Keep strong debug logs for this flow
Add targeted logs so the next run clearly shows what happened.

Logs will include:
- all signature `document_fields` rows found
- all AcroForm field names found in the PDF
- per-signature-field match results:
  - db field id
  - label
  - `acro_field_name`
  - matched AcroForm name
  - page index
  - rectangle
  - classified target (`company_stamp` or `signer_signature`)
- summary counts:
  - signer signatures drawn
  - company stamps drawn
  - unmatched signature defs
  - fallback used or not

### 6. Keep a fallback only if no signature widget is found
If no signer signature field can be resolved, keep the current bottom-right last-page signature placement as a last-resort fallback so signing still produces a visible result.

## Technical details
- File to update: `supabase/functions/submit-signature/index.ts`
- No database migration needed
- No frontend change required for this requested fix
- I will reuse the existing brand stamp drawing helper and add a parallel helper for drawing the signer signature image into a widget rect

## Important note
The latest document I inspected has only one signature field in `document_fields`:
- `field_5` → `Signature Stagiaire`

It does **not** currently have a `Cachet Entreprise` field row. So after this fix:
- signer signature should render correctly in that document
- company stamp will render automatically in documents that actually include a company signature/cachet field

If you want, I can implement this now, and then we can do a small follow-up to make `generate-template` always create both signer and company signature fields for the relevant document types.