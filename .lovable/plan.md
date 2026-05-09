# Redesign `/sign/:token` — professional signing experience

Polish the existing `src/pages/Sign.tsx` so it feels like DocuSign / Dropbox Sign: tighter spacing, refined typography, clearer step progression, prominent CTA. All work stays in `Sign.tsx` (frontend/presentation only) using existing semantic tokens from `index.css` / `tailwind.config.ts` — no new colors, no business-logic changes.

## Changes

### 1. Header refresh
- Slimmer top bar (`h-14`, subtle `border-b`, `backdrop-blur` background).
- Left: FillAI badge + thin separator + "Signature de document" in `text-sm text-muted-foreground`.
- Right: refined status pill (rounded-full, dot indicator, smaller text).

### 2. Stepper (Fill → Sign)
Replace the inline pill row with a real progress indicator above the right-hand card:
- Two numbered circles connected by a line.
- Active step: `bg-primary text-primary-foreground`, completed: filled with check icon, upcoming: `border-muted-foreground/30 text-muted-foreground`.
- Labels under each circle: "Remplir le formulaire" / "Signer le document".
- Hide entirely when `!hasFields` (single-step flow).

### 3. Right-side card (form / signature panel)
- Card: `rounded-2xl border-border/60 shadow-sm`, padding `p-6`, internal `space-y-5`.
- **Document / Signataire / Message** block:
  - Replace uppercase eyebrow + value with a compact 2-column micro-list (label muted `text-xs`, value `text-sm font-medium`).
  - Add subtle dividers between groups.
- **Fields list (step "fill")**:
  - Wrap each field in a `rounded-lg border bg-card/40 p-3` row.
  - Tighter labels: `text-xs font-medium text-muted-foreground`, `mb-1.5`.
  - Inputs: `h-9 text-sm`, focus ring uses `--ring`.
  - Required asterisk: small `text-destructive ml-0.5`.
  - Scrollable region capped at `max-h-[440px]`, custom scrollbar via `scrollbar-thin` utilities.
  - Counter pill at bottom showing "3 / 5 remplis" instead of plain text.
- **Signature step**:
  - Signature preview frame becomes a dashed `border-dashed border-border` box, `min-h-[120px]`, centered, with helper text "Aperçu de la signature" muted.
  - Buttons: outline "Modifier la signature" full width on its own line.
- **Primary CTAs**:
  - "Continuer vers la signature" / "Envoyer la signature" → `size="lg"`, `h-12`, `text-base font-semibold`, `shadow-md hover:shadow-lg transition-shadow`, full-width.
  - Add a subtle gradient using existing `--primary` (e.g. `bg-gradient-to-r from-primary to-primary` with hover brightness) — defined as a one-off Tailwind class, no new tokens.
  - Disabled state: clearly muted.
  - Add a tiny secure-lock icon (lucide `Lock`) before the label on the final submit button.

### 4. Document panel (left)
- Card: same `rounded-2xl shadow-sm`.
- Add a slim toolbar above the iframe: document name (truncate), file-type badge, "Ouvrir ↗" link (replaces the floating overlay).
- Iframe height: `h-[70vh] md:h-[760px]`, rounded bottom corners.
- Empty/preview-unavailable state: centered illustration block with `FileText` icon in a soft circle, `bg-muted/40`.

### 5. Signed / expired states
- Signed: large green check inside a soft `bg-green-500/10` circle, heading `text-xl font-semibold`, body muted, signature thumbnail in a bordered card, prominent download button (`size="lg"`, primary).
- Expired: matching destructive treatment with `AlertCircle`.

### 6. Layout & responsive
- Main grid: `lg:grid-cols-[1fr_400px]`, `gap-6`, `py-8`.
- Mobile: right column stacks below, sticky bottom CTA bar containing only the primary action so users always see the next step.
- Page background: subtle `bg-gradient-to-b from-background to-muted/30` for depth.

### 7. Typography pass
- Headings: `text-base font-semibold tracking-tight`.
- Body: `text-sm leading-relaxed`.
- Eyebrows: `text-[11px] uppercase tracking-wider font-medium text-muted-foreground`.
- Inputs/buttons: `text-sm` baseline, primary CTA `text-base`.
- No font-family change (keeps DM Sans from `index.html`).

## Files touched

- `src/pages/Sign.tsx` — redesign only (no logic, state, or data-fetching changes).

## Out of scope

- No changes to `SignaturePad`, `submit-signature`, `get-signature-request`, RLS, or DB.
- No new dependencies, no new design tokens, no new routes.
- No copy changes beyond minor label tightening (still in French).
