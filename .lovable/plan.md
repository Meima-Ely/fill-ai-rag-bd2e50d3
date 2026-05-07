# Fix: signatures covered by flattened empty text widgets

## Root cause
`generate-template` creates EVERY field (including the two signature ones) as a `PDFTextField` with a light-blue background and 1px border. In `submit-signature`:

1. `applySignatureFields` draws the signer image and company stamp directly on the page content stream.
2. `fillFields` then calls `form.updateFieldAppearances()` + `form.flatten()`.
3. Flatten paints the empty text-widget appearance (border + bg) for `field_5` and `field_6` ON TOP of the signature/stamp pixels we just drew.

Logs confirm signer/company were drawn (`signer drawn=1 company drawn=1`) — they're just visually covered.

## Fix in `supabase/functions/submit-signature/index.ts`

Replace `applySignatureFields` with two functions and re-order the pipeline:

### 1. `collectSignaturePlacements(pdf, fieldDefs, stampEnabled): SigPlacement[]`
- Same matching logic as today (acro_field_name → index fallback).
- Same classification + auto-classify-last-as-company safety.
- After capturing each widget's `{pageIndex, rect, target}`, **call `form.removeField(ff)`** on the matched signature field. This prevents flatten from painting its empty appearance over the area.
- Return the placements array (rects are absolute page coords, independent of the form).

### 2. `drawSignaturePlacements(pdf, placements, brand, signatureDataUrl, helv, helvBold)`
- Identical drawing loop to current code (drawStamp / drawSignerSignature).
- Includes the existing fallback (bottom-right last page if signerDrawn === 0).

### 3. Re-order `buildSignedPdf`
```text
1. Load PDF + fonts
2. placements = collectSignaturePlacements(...)   // also removes widgets
3. fillFields(...)                                 // updates appearances + flattens text fields
4. drawSignaturePlacements(...)                    // draws AFTER flatten → cannot be covered
5. pdf.save() + upload
```

## Why this works
- Removing the signature fields from the form before `flatten()` means flatten has nothing to paint at those rectangles.
- Drawing after flatten guarantees the signature/stamp pixels sit on top of any flattened content.
- Rect coordinates were captured before removal, so we still know exactly where to draw.

## Out of scope
- No DB changes.
- No `generate-template` changes (the transparent-widget belt-and-braces from the prior message is unnecessary once removal works).
- No frontend changes.

## Files touched
- `supabase/functions/submit-signature/index.ts` (only)
- Deploy `submit-signature` after edits.
