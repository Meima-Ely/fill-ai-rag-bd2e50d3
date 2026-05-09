# Branded PDF in `generate-template`

Render generated PDFs with the user's workspace brand: logo header, company info, primary-color headings, and a professional footer.

## File: `supabase/functions/generate-template/index.ts`

### 1. Load brand config
After resolving `userId`, fetch the user's workspace:
```ts
const { data: ws } = await supabase
  .from("workspaces")
  .select("brand_config")
  .eq("user_id", userId)
  .maybeSingle();
const brand = (ws?.brand_config ?? {}) as BrandConfig;
```
Local `BrandConfig` type mirrors `src/hooks/useBrand.ts` (logo_url, primary_color, company_name, address, phone, website, siret, legal_mentions). Defaults: primary `#0070e8`, fallbacks empty.

### 2. Helpers
- `hexToRgb(hex)` → `rgb(r,g,b)` for pdf-lib (fallback to `rgb(0.04, 0.44, 0.91)` on parse failure).
- `fetchLogoBytes(url)`: `await fetch(url)`, return `{ bytes, mime }`. If the URL points to Supabase storage `brand-assets`, derive object path and use `supabase.storage.from('brand-assets').download(path)` for a private-safe path. Wrap in try/catch — logo failure must NOT abort PDF generation.
- `embedLogo(pdf, bytes, mime)`: `pdf.embedPng` for png, `pdf.embedJpg` otherwise.

### 3. Refactor `renderPdf(tpl, brand)`
Pass `brand` in. Layout changes per page:

**Header band (top of every page)** — height ~70pt:
- Filled rectangle `0, PAGE_H-70, PAGE_W, 70` in primary color at 100% opacity.
- Logo (if present): drawn at `x=MARGIN, y=PAGE_H-58`, max height 36pt, preserve aspect ratio.
- Company name (bold, 14pt, white) right of logo (or at left margin if no logo).
- Address line below (9pt, white @ 0.85 opacity), single line, truncated.

**Body start**: `y = PAGE_H - 70 - 28` (below header).

**Title**: keep 22pt bold, but color = primary.

**Section headings**: 13pt bold, color = primary (instead of near-black).

**Body text**: keep current dark gray.

**Field labels**: 10pt bold, primary color.

**Footer band (every page)** — height ~50pt at bottom:
- Thin 0.5pt horizontal rule in primary color at `y = 60`.
- Lines 9pt, color = neutral gray:
  - Line 1: `{company_name} • {address}`
  - Line 2: `{phone} • {website} • SIRET {siret}` (only included parts)
  - Line 3 (8pt, lighter): `{legal_mentions}` truncated to one line.
- Page number `Page X / Y` right-aligned on line 1.

`newPageIfNeeded` updated to also redraw header+footer on each new page. Implementation: extract `drawChrome(page, pageNumber)` and call it for the first page and inside `newPageIfNeeded` after creating a new page. Page numbers fixed up at the end (loop pages, draw `Page i / N` over a small white rect to allow late total).

Effective drawable area becomes `MARGIN_TOP_BODY = 70 + 28`, `MARGIN_BOTTOM_BODY = 70`.

### 4. Threading
`renderPdf` signature → `renderPdf(tpl, brand)`. Caller passes `brand` loaded above.

## Out of scope
- No new tables, no schema changes, no migrations.
- No frontend changes — `Brand.tsx` already manages brand_config.
- No changes to `submit-signature`, `fill-document`, or other functions.
- Stamp rendering stays in `submit-signature` (already there).

## Verification
1. Generate a contract from `/create` with a workspace that has logo + company name + primary color set → header band shows logo + company, headings are in primary color, footer shows company info + page number.
2. Generate one with empty brand_config → PDF still renders with sensible defaults (no header band crash, default blue primary), no logo image.
3. Multi-page contract → header and footer appear on every page.
4. QA: download the generated PDF, render with `pdftoppm -jpeg -r 150` and visually inspect first + last page for overlap, clipping, color contrast.
