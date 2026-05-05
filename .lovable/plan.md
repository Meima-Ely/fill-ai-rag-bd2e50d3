# Tests unitaires FillAI v2

## État actuel

`src/lib/` ne contient que `utils.ts` et `supabaseClient.ts`. Aucun des modules à tester n'existe encore (`ragScoring`, `fileValidator`, `emailBuilder`, `validators`, `usePermissions`). Il faut donc **créer les modules ET leurs tests** ensemble.

Vitest n'est pas encore installé — je vais l'ajouter avec `jsdom` + Testing Library.

## À créer

### Modules (logique métier extraite/centralisée)

- `src/lib/validators.ts`
  - `validateSiret(s: string)` — Luhn 14 chiffres
  - `validateIban(s: string)` — mod 97
  - `validateHexColor(s: string)`
  - `validateHttpsUrl(s: string)`
  - `validateEmail(s: string)`
- `src/lib/fileValidator.ts`
  - `MAX_DOCUMENT_BYTES = 20MB`, `MAX_IMAGE_BYTES = 5MB`
  - `ALLOWED_DOC_MIME` (PDF + DOCX)
  - `validateDocumentFile(file)` → `{ ok, error? }`
  - `sanitizeFilename(name)` → strip `/\:*?"<>|` + chars de contrôle, trim, max 255
- `src/lib/ragScoring.ts`
  - `scoreChunk(query, content)` — score 0–1 basé sur intersection de tokens normalisés (lowercase, accents) + boost match exact
  - `rankChunks(query, chunks)` — retourne tableau trié desc, exclut score 0
- `src/lib/emailBuilder.ts`
  - `BrandConfig` (company, primaryColor, logoUrl, signature, footer)
  - `buildEmailHtml({ subject, body, brand })` — HTML inline-styled, header coloré, escape HTML, fallbacks sur defaults
  - `escapeHtml(s)` exporté
- `src/hooks/usePermissions.ts`
  - Lit le rôle dans le workspace courant (via `workspace_members` ou contexte existant)
  - Mapping rôle → set de permissions (`upload.document`, `rag.manage`, `team.invite`, `team.manage`, `billing.manage`, `workspace.delete`, `document.send`)
  - `can(permission)` → boolean
  - Owner: tout. Admin: tout sauf `billing.manage` + `workspace.delete`. Editor: upload/fill/send + rag.manage. Viewer: rien d'écriture.

### Setup Vitest

- `vitest.config.ts` (jsdom, alias `@`, setup file)
- `src/test/setup.ts` (matchMedia mock)
- `tsconfig.app.json` ajouter `"types": ["vitest/globals"]`
- Deps: `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`

### Fichiers de test

- `src/lib/validators.test.ts` — SIRET valide/invalide/non-numérique + IBAN/email/url
- `src/lib/fileValidator.test.ts` — PDF OK, >20MB rejet, mauvais MIME rejet, sanitize
- `src/lib/ragScoring.test.ts` — query vide → 0, exact match score haut, no overlap → 0, ranking correct
- `src/lib/emailBuilder.test.ts` — couleur appliquée, escape `<script>` & `&`, fallback defaults
- `src/hooks/usePermissions.test.ts` — owner/admin/editor/viewer (mock du contexte workspace)

## Hors scope (à confirmer)

**Playwright E2E + GitHub Actions** : à ne pas implémenter ici.
- Lovable n'exécute pas Playwright dans la sandbox preview (besoin d'un navigateur headless + serveur dev tournant + user de test seedé + fixtures PDF binaires).
- Les fixtures `sample_form.pdf` et `company_profile.pdf` n'existent pas et ne peuvent pas être générées de façon utile sans contenu réel.
- Le workflow `.github/workflows/e2e.yml` peut être ajouté mais il échouera sans secrets (`SUPABASE_URL`, user de test, etc.) configurés côté GitHub.

→ Recommandation : on livre les tests unitaires Vitest maintenant, et tu lances le E2E plus tard depuis ton repo local après l'export GitHub, avec tes propres fixtures et credentials de test.

## Détails techniques

- SIRET Luhn : doubler les chiffres en position paire (depuis la droite, 0-indexed), si >9 soustraire 9, somme % 10 == 0.
- IBAN mod-97 : déplacer 4 premiers chars à la fin, lettres → numéros (A=10..Z=35), bigint % 97 == 1.
- RAG scoring : tokenize (split sur `\W+`, filter stopwords FR/EN courts), `score = |intersect| / |query_tokens|`, +0.3 si la query brute est sous-chaîne du content, clamp [0,1].
- `usePermissions` : lit `workspace_members.role` du workspace actif via une query Supabase mise en cache (TanStack Query). Tests : mocker `useQuery` pour retourner le rôle.
