## Goal
Ensure `generate-template` always emits both a signer signature field ("Signature Stagiaire") and a company stamp field ("Cachet Entreprise") so `submit-signature` can render both.

## Changes (single file: `supabase/functions/generate-template/index.ts`)

### 1. Update the AI system prompt
Tell the model to NOT include signature fields itself — the function will append the two required signature fields deterministically. This prevents duplicates and inconsistent labels.

### 2. Post-process `tpl.fields` before rendering
After the AI returns the template:
- Strip any field with `type === "signature"` from the AI output (avoid duplicates / wrong labels).
- Append two canonical signature fields in this order:
  1. `{ label: "Signature Stagiaire", type: "signature" }`
  2. `{ label: "Cachet Entreprise", type: "signature" }`

### 3. Render both fields as AcroForm widgets
The existing `renderPdf` loop already creates an AcroForm text field per entry with name `field_${i}`. Both new entries will go through the same path, so they automatically get widgets named e.g. `field_N` and `field_N+1` with proper rectangles. No change to the rendering loop is needed beyond ensuring they appear in `tpl.fields`.

### 4. Persist to `document_fields`
The existing insert loop maps `f.type === "signature"` → `field_type: "signature"`. Both new fields will be inserted with:
- `field_name`: "Signature Stagiaire" / "Cachet Entreprise"
- `acro_field_name`: matching `field_N`
- `field_type`: `"signature"`
- `required`: true

This is exactly what `submit-signature`'s `applySignatureFields` + `classifySignatureField` already expect (signer vs company classification by label).

### 5. Logging
Log the final field list (label + acro name + type) so we can confirm both signature fields are emitted.

## Out of scope
- No DB schema changes
- No frontend changes
- No `submit-signature` changes (already handles both classifications)

## Deploy
Redeploy `generate-template` after the edit.