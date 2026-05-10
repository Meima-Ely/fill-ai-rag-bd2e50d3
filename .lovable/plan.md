# Pre-fill company fields for all document types

## Problem

`create-signature-request` already calls `fill-document` before sending the email, and `fill-document` auto-fills from `user_profiles` when the caller provides no `field_values` (the MCP path). The matcher in `supabase/functions/fill-document/index.ts` (`matchProfileValue`, lines ~44-84) already covers most company labels, but two of the labels the user listed are NOT matched today:

- **"Cachet" / "Cachet Entreprise"** — never matched. Falls through to `null`, so the company name is not stamped in.
- **"Représentant" / "Représentant Entreprise"** — only matched when the label contains the word *legal* (`"representant legal"`). Bare "Représentant" returns `null`.

The other labels already work via existing rules:
- "Nom entreprise" / "Société" → `company` ✓
- "Adresse entreprise" → `company_address` ✓ (via `address` + `isCompany`)
- "SIRET" → `siret` ✓
- "Email entreprise" → `company_email` ✓ (via `email` + `isCompany`)
- "Site web" → `company_website` ✓

This logic runs for every template type (contract, invoice, letter, nda, quote) — it's template-agnostic, driven by field labels — so fixing the matcher fixes all types at once.

## Change

Single edit to `supabase/functions/fill-document/index.ts`, inside `matchProfileValue`:

1. Add a `cachet` rule near the top of the company branch:
   ```ts
   if (has("cachet")) return v("company");
   ```
   Catches "Cachet", "Cachet Entreprise", "Cachet de l'entreprise", etc. → returns `user_profiles.company`.

2. Loosen the legal-rep rule so bare "Représentant" / "Représentant Entreprise" also resolves:
   ```ts
   if (has("representant")) {
     const rep = v("company_legal_rep");
     if (rep) return rep;
     const f = v("first_name"); const l = v("last_name");
     return [f, l].filter(Boolean).join(" ") || null;
   }
   ```
   (Replaces the existing `"representant legal" / "legal representative" / "legal rep"` rule — the broader term still catches the legal variants.)

No other matcher rules change. Order is preserved so "représentant" is tested before generic name rules and the cachet rule before the generic company rule.

## Why this is enough

- `autoFillFromProfileAndRag` runs once per `fill-document` call and is invoked by `create-signature-request` whenever the document still has unfilled fields, regardless of `template_type`. The MCP `create_and_send_contract` path always hits it (it never sends `field_values`).
- The matcher works on field **labels** (normalised), and `generate-template` writes the same French labels for all four template types, so the same rules apply to invoice/letter/nda/quote with no per-type branching.
- Signature-type fields (the actual hand-drawn signature widgets) are filled separately by the signer in `submit-signature` — adding text matches doesn't disturb that flow because text values only get written into AcroForm text fields.

## Verification

1. Deploy `fill-document`.
2. Via MCP, call `create_and_send_contract` for each of `contract`, `invoice`, `letter`, `nda`, `quote` using a test user whose `user_profiles` row has `company`, `company_legal_rep`, `company_address`, `siret`, `company_email`, `company_website` populated.
3. Open each generated signed URL and confirm the company-side fields (Cachet, Représentant, Nom entreprise / Société, Adresse entreprise, SIRET, Email entreprise, Site web) are pre-filled. Personal/signer fields should still be empty for the signer to fill.
4. Check `fill-document` logs — `auto-filled N of M fields` should now include the previously unmatched company labels.

## Out of scope

- No DB migration, no schema changes.
- No changes to `generate-template`, `create-signature-request`, `submit-signature`, or the MCP server.
- No UI changes.
