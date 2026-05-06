## Problem

Gemini's bbox coordinates are visually estimated and consistently off by ~1 row, even after multiple geometry corrections. Vision-based detection will never give pixel-precise text placement.

## New approach: read positions directly from the PDF

Instead of trusting Gemini for *where* to draw, use it only for *what* the field is. Read the actual coordinates from the PDF structure with `pdf-lib`.

### Two PDF categories

1. **AcroForm PDFs** (interactive forms — most government / admin / HR templates)
   - Already have widget annotations with exact `/Rect` coordinates in PDF user-space.
   - `pdf-lib` exposes them via `field.acroField.getWidgets()[i].getRectangle()` → `{ x, y, width, height }` in real PDF points.
   - Today we only call `setText()` and let pdf-lib render. We will additionally use these rects as the **authoritative bbox** for any overlay path (e.g. when flattening fails or when Gemini-detected fields need to be merged with real widgets).

2. **Flat PDFs** (scanned, exported-from-Word, no widgets)
   - No widgets exist → pdf-lib has nothing to read.
   - Gemini bbox is the only signal, and it is unreliable.
   - For these we stop pretending to overlay precisely. We render a clean **"Filled values" companion page** (already partially implemented as the `summary` method) and mark the document as `method: "summary"`.

## Plan

### 1. `analyze-document` — prefer real widgets over Gemini

- Open the PDF with `pdf-lib`. If `form.getFields().length > 0`:
  - For each field, read `widget.getRectangle()` and the page index (from widget's `P` ref).
  - Convert to percentage bbox (`x / pageWidth * 100`, etc.) so the existing schema stays the same.
  - Store `acro_field_name`, `bbox` (from widget, not Gemini), and field type from pdf-lib.
  - Use Gemini only to produce a **human label** for each acro field name (which is often cryptic like `Text1`).
- If no AcroForm fields exist, fall back to the current Gemini detection (only path where vision is needed).

### 2. `fill-document` — three-tier strategy

Tier A — **AcroForm path (unchanged, preferred)**
Already works. `form.getTextField(name).setText(value)` then `form.flatten()`. No coordinates needed.

Tier B — **Widget-rect overlay (new fallback)**
Used only when AcroForm `setText` fails for a field (rare: malformed widget, unsupported type) but the widget rect is still known. Draw text using the widget rectangle from pdf-lib — not Gemini bbox — with simple baseline math:
```ts
const { x, y, width, height } = widget.getRectangle(); // PDF points, origin bottom-left
const fontSize = Math.min(height * 0.7, 12);
page.drawText(value, { x: x + 2, y: y + (height - fontSize) / 2 + 1, size: fontSize, font: helv });
```
No percentage conversion, no `ph - yTop` flipping — pdf-lib already uses bottom-left origin.

Tier C — **Summary page (flat PDFs)**
For PDFs with no widgets, stop drawing on the original pages entirely. Append the existing summary page listing `label: value`. Honest and readable, vs. wrong-position overlays.

### 3. Remove the Gemini-bbox overlay code path

Delete the `ph - yTop - h + ((h - fontSize) / 2) + fontSize * 0.85` block and all percentage conversion in `fill-document`. It is the source of every alignment bug we have chased.

### 4. Update `Field.bbox` semantics in DB

`bbox` becomes "informational only" for flat PDFs (used by the editor UI to draw highlight rectangles). It is no longer used for fill placement.

## Files to change

- `supabase/functions/analyze-document/index.ts` — widget-first detection
- `supabase/functions/fill-document/index.ts` — remove Gemini-bbox overlay, add widget-rect overlay tier, keep summary fallback
- No DB migration needed (schema unchanged)

## What this fixes

- AcroForm PDFs: pixel-perfect (already worked, now also robust if flatten fails)
- Flat PDFs: no more "off by one row" — we stop guessing and produce a clear summary page instead

## What it does *not* do

- It will not magically place text correctly inside scanned/flat PDFs. That genuinely requires either OCR + layout analysis (heavy) or accepting the summary-page approach. We pick the latter.
