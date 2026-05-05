# Edge function `fill-document` + page de doc API publique

## État actuel

Sur les 5 edge functions demandées, **4 existent déjà** :
- `analyze-document`, `index-rag`, `search-rag`, `generate-email-content`

**Manquante** : `fill-document` (remplissage PDF + upload).

La page `/docs/api` n'existe pas non plus.

## À créer

### 1. `supabase/functions/fill-document/index.ts`

- Auth : `getUser(token)`, ownership check `documents.user_id = auth.uid()`
- Rate limiting partagé (`api` 100/min, `fill` 10/h) via `_shared/security.ts` + audit log
- Charge le PDF depuis le bucket `documents`
- **AcroForm en priorité** (pdf-lib `getForm`) : remplit text/checkbox/dropdown/radio par nom de champ
- **Fallback overlay** : si aucun champ AcroForm rempli, lit `document_fields.bbox` (x/y/w/h normalisés) et `drawText` aux coordonnées (page = `page_number - 1`, conversion top-left → bottom-left)
- Option `flatten` (default true) après remplissage AcroForm
- Upload vers `documents/filled/{document_id}.pdf` (`upsert: true`)
- Génère une signed URL 1h, met à jour `documents.status='filled'`, `fields_filled`
- Réponse : `{ filled_url, file_path, fields_filled, method: 'acroform'|'overlay' }`
- DOCX non supporté côté serveur (415) — on renvoie une erreur claire

### 2. `src/pages/ApiDocs.tsx` + route `/docs/api`

Layout 3 colonnes (sidebar gauche / contenu centre / exemples code droite), inspiré Stripe :
- **Sidebar** : Authentication, Endpoints (analyze-document, fill-document, search-rag, create-signature-request), Errors, TypeScript SDK
- **Authentication** : explication du Bearer token (anon key + JWT utilisateur), header `Authorization`
- **Endpoints documentés** : description, body params (table), response shape, snippets curl + JS (`supabase.functions.invoke`) + Python (`requests`)
- **Errors** : table 400 / 401 / 403 / 404 / 413 / 429 / 500 avec causes
- **TypeScript SDK** : section informative avec snippet `import { FillAI } from '@braindcode/fillai-sdk'` (le package n'existe pas réellement — juste un exemple d'usage envisagé)
- Page **publique** (ajoutée au routing avant le guard auth si présent)
- Composant `<CodeBlock>` simple avec onglets curl/js/python (pas de lib externe, juste tabs shadcn)
- Tokens du design system uniquement (bg/foreground/muted/primary, etc.)

### 3. Routing

- Ajouter dans `src/App.tsx` : `<Route path="/docs/api" element={<ApiDocs />} />`
- Lien discret depuis Connectors / Settings vers `/docs/api` (optionnel)

## Hors scope

- Pas de génération réelle du SDK npm `@braindcode/fillai-sdk` (juste documenté).
- Pas de modification des 4 edge functions existantes.
- Pas de versioning d'API ni de changelog (à demander séparément si voulu).
