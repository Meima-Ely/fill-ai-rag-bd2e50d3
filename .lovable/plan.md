# Center the PDF header in generate-template

## Change
In `supabase/functions/generate-template/index.ts`, rewrite the `drawChrome` header section so the logo, company name, and address are stacked and centered horizontally at the top of every page.

## Layout
```text
┌────────────────────────────────────────┐
│             [ Company Logo ]           │
│             Company Name               │
│             Company Address            │
└────────────────────────────────────────┘
```

## Technical detail
- Increase `HEADER_H` from 70 to ~110 to fit three stacked, centered elements without crowding.
- Bump `BODY_TOP` accordingly (it's derived from `HEADER_H`, so this falls out automatically).
- Keep the colored header band (`primary` background, white text).
- Logo:
  - Keep max height ~36–40px.
  - Center horizontally: `x = (PAGE_W - logoDims.w) / 2`.
  - Place near the top of the band.
- Company name (`bold`, size 14, white):
  - Truncate to `MAX_W`.
  - Center: `x = (PAGE_W - bold.widthOfTextAtSize(name, 14)) / 2`.
- Address (`font`, size 9, white @ 0.85 opacity):
  - Truncate to `MAX_W`, centered the same way.
- If logo is missing, the company name/address still center within the band (no left-alignment fallback).
- Footer is unchanged.

## Out of scope
- No changes to body content, fields, footer, page numbers, fonts, or colors.
- No DB or other edge-function changes.

## Verification
Generate a new template via the Create page, then open the resulting PDF: header band shows logo (if set) on top, then company name, then address — all horizontally centered on every page.
