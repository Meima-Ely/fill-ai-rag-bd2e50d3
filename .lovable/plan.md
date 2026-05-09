## Goal

Add a separate **« Profil Entreprise »** section in `/rag`, distinct from « Profil Personnel ». Auto-fill logic must use the company profile for company fields and the personal profile for personal fields.

## Approach

Reuse the existing `user_profiles` table by adding company-specific columns (the personal columns stay as-is). This keeps a single profile per user, avoids a new table/RLS, and `siret`/`company` already exist (we'll repurpose them as the "Nom entreprise" / SIRET of the company section).

### 1. Database migration (`user_profiles`)

Add columns:
- `company_legal_rep text` — Représentant légal
- `company_address text` — Adresse entreprise
- `company_email text` — Email entreprise
- `company_phone text` — Téléphone entreprise
- `company_website text` — Site web

Existing `company` (Nom entreprise) and `siret` are reused. RLS unchanged.

### 2. `src/pages/Rag.tsx`

- Split current "Professionnel" + "Financier / Légal" rendering. Keep **Profil Personnel** section with: Personnel (prénom, nom, email, téléphone), Adresse (perso), Financier (IBAN, TVA).
- Add new **Profil Entreprise** section (own card, own header, own save button) with fields:
  - Nom entreprise → `company`
  - Représentant légal → `company_legal_rep`
  - Adresse entreprise → `company_address`
  - SIRET → `siret`
  - Email entreprise → `company_email`
  - Téléphone entreprise → `company_phone`
  - Site web → `company_website`
- Extend `ProfileRow`, `standardKeys` in `handleSaveProfile`, and `COVERAGE_CATEGORIES` (add a "Entreprise" coverage card).

### 3. Auto-fill matchers

Update `matchProfileValue` in both:
- `supabase/functions/suggest-field-value/index.ts`
- `supabase/functions/fill-document/index.ts`

Add rules so company-context labels resolve to the new company columns, with French + English keywords:
- "représentant légal", "legal representative" → `company_legal_rep`
- "adresse entreprise", "company address", "siège social" → `company_address` (fallback: `address`)
- "email entreprise", "company email" → `company_email` (fallback: `email`)
- "téléphone entreprise", "company phone" → `company_phone` (fallback: `phone`)
- "site web", "website", "url" → `company_website`
- "nom entreprise", "company name", "raison sociale", "société" → `company`

Personal field matchers keep priority when label has no company context (existing behavior preserved).

Also update the `select(...)` column list in both functions to include the 5 new columns, and the `profileSnapshot` builder.

### 4. Out of scope

- No changes to `generate-template`, signature, or email functions.
- No new tables; `enrich-profile` keys stay as-is.
- `BrandConfig` (workspaces.brand_config) is unchanged — that's branding, not auto-fill source of truth.

## Verification

- Open `/rag` → see two distinct sections with their own save buttons; saving each persists correctly.
- Coverage strip shows new "Entreprise" card.
- Run a fill on a document with fields like "Représentant légal", "Adresse de l'entreprise", "Email de la société" → values come from the company profile, not personal.
- Personal fields ("Prénom", "Adresse", "Email") still resolve from personal profile.
