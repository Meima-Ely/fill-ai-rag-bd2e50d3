## Goal

Add two features to **Settings → Brand** page:
1. **Personal signature storage** — user draws/types/uploads their signature once, reused automatically on signing.
2. **Company stamp (Cachet)** — digital stamp built from logo + company name, auto-applied to fields named "Signature Entreprise" on signed PDFs.

## Current state

- `user_signatures` table already exists (id, user_id, kind, data_url, is_default).
- `SignaturePad` component supports `saveToProfile` (currently passed `false` from Sign page).
- `brand_config` JSONB on `workspaces` already stores brand settings via `useBrand()`.
- `brand-assets` storage bucket is public.
- `submit-signature` edge function builds the signed PDF and overlays the signer's signature.

## Plan

### 1. Brand page — Saved Signature card

In `src/pages/Brand.tsx`, add a new card "My Signature":
- Show current default signature (fetched from `user_signatures` where `is_default=true`).
- Buttons: **Create / Replace signature** (opens `SignaturePad` with `saveToProfile=true`) and **Delete**.
- On adopt, mark new row as `is_default=true` and clear `is_default` on others.

### 2. Brand page — Company Stamp card

Extend `BrandConfig` with:
```ts
stamp?: {
  enabled: boolean;
  image_url?: string;   // uploaded stamp PNG (optional)
  show_company_name?: boolean;
  show_logo?: boolean;
  shape?: "round" | "rect";
  color?: string;       // border/text color, defaults to primary
}
```

UI in Brand page:
- Toggle "Enable company stamp".
- Upload stamp image (stored in `brand-assets/{user_id}/stamp-*.png`, reuses existing pattern).
- Checkboxes: include logo, include company name.
- Color picker (border/text).
- **Live preview** rendered with HTML/CSS (round or rect badge with logo + company name).
- Saved through existing `useBrand().save()` (already JSONB-merge friendly).

### 3. Reuse personal signature in Sign page

In `src/pages/Sign.tsx`:
- On load, if the visitor is authenticated (`supabase.auth.getUser()`), look up `user_signatures` where `is_default=true` and prefill `signatureUrl` so the signer skips redrawing.
- Show "Use saved signature" / "Draw new" buttons.
- Pass `saveToProfile={!!user}` to `SignaturePad` so adopting also persists for next time.

### 4. Auto-apply company stamp server-side

In `supabase/functions/submit-signature/index.ts`:
- After loading the document, fetch the owner's workspace `brand_config` (via `owner_id` on `signature_requests` → `workspaces.user_id`).
- Build a stamp PNG on the server using `pdf-lib` drawing primitives (circle/rect + company name text + optional logo image fetched from `brand_config.logo_url`). Stamp can be produced once per request.
- Find any `document_fields` whose `field_name` matches `/signature.*entreprise/i` (or `acro_field_name` matches). For each:
  - Look up its widget rectangle (same code path used in widget-overlay fallback).
  - Draw the stamp inside that rectangle on the correct page.
- Independent of the signer's personal signature (still drawn at bottom-right).

### 5. Types

Regenerate types automatically (no manual edits). `brand_config` is `Json`, so no migration needed for stamp settings. No DB schema change required (`user_signatures` already exists).

## Technical details

- **Stamp rendering (server):** use `page.drawCircle`/`drawRectangle`, `embedPng` for logo (download from `brand_config.logo_url` via `fetch`), `drawText` with Helvetica for company name. Aspect-fit inside widget rect.
- **Field detection:** case-insensitive match on `field_name` containing both "signature" and "entreprise" (or exact match `Signature Entreprise`). Also allow `acro_field_name` match.
- **Default signature switch:** wrap insert in two ops — `update user_signatures set is_default=false where user_id=?`, then insert new row with `is_default=true`. Add a small helper hook `useDefaultSignature()` for Brand and Sign pages to share.
- **No new tables, no new buckets** — reuse `user_signatures`, `workspaces.brand_config`, `brand-assets`.

## Files touched

- `src/pages/Brand.tsx` — add Signature + Stamp cards.
- `src/components/SignaturePad.tsx` — ensure default-signature swap on save (set old defaults to false).
- `src/hooks/useBrand.ts` — extend `BrandConfig` type with `stamp`.
- `src/hooks/useDefaultSignature.ts` — new small hook.
- `src/pages/Sign.tsx` — preload saved signature, persist after adopt.
- `supabase/functions/submit-signature/index.ts` — fetch brand stamp, render into "Signature Entreprise" widgets.
