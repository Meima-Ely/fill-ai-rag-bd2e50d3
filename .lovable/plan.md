## Objectif

Créer une documentation GitHub complète et un cahier des charges pour FillAI, prête à être lue par contributeurs, partenaires, auditeurs et nouveaux développeurs.

## Fichiers à créer

### Racine du repo
- `README.md` — overview projet, stack, getting started, structure, déploiement, liens vers la doc
- `CONTRIBUTING.md` — workflow de contribution, conventions de code, checklist PR
- `CHANGELOG.md` — historique des versions au format Keep a Changelog
- `SECURITY.md` — politique de divulgation responsable + posture sécurité
- `LICENSE` — licence propriétaire BraindCode

### `docs/` (documentation technique + métier)
- `docs/CAHIER_DES_CHARGES.md` — spécifications fonctionnelles & techniques (FR) : contexte, personas, user stories par epic, hors-périmètre, stack, données, sécurité, SLO, conformité RGPD/eIDAS, tarifs, planning, DoD, risques, glossaire
- `docs/ARCHITECTURE.md` — schémas ASCII, flow data (fill, subscription, MCP), shells edge functions, observabilité
- `docs/DATABASE.md` — schéma des 11 tables, helpers SECURITY DEFINER, ER diagram texte, pattern RLS
- `docs/EDGE_FUNCTIONS.md` — référence I/O des ~25 fonctions Deno
- `docs/API.md` — référence REST publique (auth, rate limits, endpoints, erreurs)
- `docs/MCP.md` — setup Claude/Cursor, tools exposés, méthodes JSON-RPC, sécurité, exemple
- `docs/PAYMENTS.md` — flux Stripe abonnement / portail / webhook, environnements, cartes de test, go-live
- `docs/SECURITY.md` — auth, RLS, storage, edge functions, Stripe gateway, MCP tokens, signatures, rate limit
- `docs/DEPLOYMENT.md` — Lovable hosting, self-hosting (Vercel/Netlify/CF), domaines, secrets, CI

### `.github/` (templates GitHub)
- `.github/README.md` — note d'orientation
- `.github/PULL_REQUEST_TEMPLATE.md` — checklist PR
- `.github/ISSUE_TEMPLATE/bug_report.yml` — formulaire bug
- `.github/ISSUE_TEMPLATE/feature_request.yml` — formulaire feature
- `.github/ISSUE_TEMPLATE/config.yml` — désactive les issues vides, redirige sécurité/sales
- `.github/workflows/ci.yml` — workflow GitHub Actions (lint + test + build avec Bun)

## Points clés du cahier des charges

- 4 personas (RH PME, freelance, notaire, agent IA)
- 9 epics priorisées (P0/P1) couvrant onboarding, IA fill, RAG, signature, email, équipe, connecteurs, abonnement, API/MCP
- Stack : React 18 / Vite / TS / Tailwind / shadcn / Lovable Cloud (Supabase) / Stripe managed / Lovable AI
- Conformité : RGPD, eIDAS simple (avancé v2), PCI-DSS via Stripe iframe
- SLO mesurables (TTFB, détection IA, RAG, dispo)
- Tarification 0 / 29€ / sur devis
- Risques + mitigations
- Definition of Done

## Aucun changement de code applicatif

100% documentation : aucun changement à `src/`, `supabase/functions/` ou `supabase/migrations/`.