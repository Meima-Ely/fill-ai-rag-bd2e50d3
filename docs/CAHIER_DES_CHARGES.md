# Cahier des Charges — FillAI

> Document de spécifications fonctionnelles et techniques
> Version 1.0 — Mai 2026
> © BraindCode SAS

---

## 1. Présentation du projet

### 1.1. Contexte

FillAI est né du constat que la majorité des PME perdent **3 à 5 heures par semaine** à remplir, signer et envoyer manuellement des formulaires PDF (contrats, devis, NDA, fiches client). Les outils existants sont fragmentés :

- **DocuSign / Adobe Sign** — bons sur la signature, mauvais sur le remplissage automatique.
- **Zapier / Make** — automatisation lourde et coûteuse.
- **LLM playgrounds** — pas connectés aux données client.
- **CRM mail-merge** — limités aux templates pré-définis.

FillAI consolide ces tâches en un workflow unique : *upload → analyze → fill → sign → send*, en moins de 60 secondes.

### 1.2. Vision produit

> *"Un agent IA qui remplit, signe et envoie n'importe quel document à votre place — sur le web, ou directement depuis votre LLM préféré."*

### 1.3. Objectifs business

| Objectif | Métrique cible (12 mois) |
|---|---|
| Acquisition | 5 000 inscriptions |
| Conversion Free → Pro | 8 % |
| MRR à M+12 | 12 000 € |
| Churn mensuel < | 4 % |
| NPS > | 45 |

---

## 2. Périmètre fonctionnel

### 2.1. Utilisateurs cibles (personas)

| Persona | Profil | Besoin principal |
|---|---|---|
| **Marie, RH PME** | 30-45 ans, gère 50 contrats / mois | Pré-remplir contrats salarié + signer |
| **Karim, Freelance** | 25-40 ans, signe 10 devis / semaine | Devis + NDA rapides |
| **Élise, Notaire** | 40-60 ans, traite formulaires Cerfa | Remplissage exact + audit légal |
| **Tom, Agent IA** | Développeur LLM | Endpoint MCP pour automatiser |

### 2.2. User stories prioritaires

#### Epic 1 — Onboarding (P0)

- US-01 *En tant que visiteur*, je peux créer un compte avec email/mot de passe ou Google en moins de 30 s.
- US-02 *En tant que nouvel utilisateur*, je vois un dashboard vide avec une CTA claire "Upload your first document".

#### Epic 2 — Remplissage IA (P0)

- US-03 *En tant qu'utilisateur*, je peux uploader un PDF (≤ 20 MB) ou un DOCX.
- US-04 *Le système* détecte automatiquement les champs (text, checkbox, date, signature) avec un modèle vision.
- US-05 *L'éditeur* affiche les champs détectés en overlay, je peux les ajuster manuellement.
- US-06 *Le système* propose une valeur pour chaque champ depuis ma base RAG.
- US-07 *Je peux exporter* le PDF rempli ou le pousser dans Drive / Notion / Airtable.

#### Epic 3 — RAG & Mémoire (P0)

- US-08 *En tant qu'utilisateur*, je peux ajouter des sources RAG : texte libre, fichier (PDF, DOCX, CSV), ou URL.
- US-09 *Le système* indexe et embed les sources, recherche sémantique sub-300 ms.
- US-10 *Le plan Free* est limité à 5 sources, *Pro* illimité.

#### Epic 4 — Signature électronique (P0)

- US-11 *Je peux dessiner* une signature ou en uploader une.
- US-12 *Je peux envoyer* une demande de signature à un tiers par email.
- US-13 *Le destinataire* signe via un lien public (`/sign/:token`) sans créer de compte.
- US-14 *Le système* enregistre un audit log (IP, user-agent, timestamp).
- US-15 *Le PDF signé* est renvoyé à l'expéditeur par email + Drive si configuré.

#### Epic 5 — Email IA (P1)

- US-16 *Le système* rédige automatiquement l'email d'envoi en utilisant ma charte (logo, couleurs, signature).
- US-17 *Je peux éditer* l'email avant envoi.

#### Epic 6 — Équipe & Workspaces (P1)

- US-18 *En tant qu'owner*, je peux inviter des membres par email.
- US-19 *Trois rôles* : owner, admin, member, avec permissions différenciées.
- US-20 *Plan Pro* limité à 5 membres, Enterprise illimité.

#### Epic 7 — Connecteurs (P1)

- US-21 *Je peux connecter* : Gmail, Drive, Docs, Notion, Slack, HubSpot, Airtable.
- US-22 *Je peux pousser* un document rempli vers un connecteur en 1 clic.

#### Epic 8 — Abonnement & facturation (P0)

- US-23 *Je peux souscrire* au plan Pro depuis la landing ou `/workspace`.
- US-24 *Stripe Embedded Checkout* — pas de redirection.
- US-25 *Je peux gérer* mon abonnement (renouvellement, annulation, méthode de paiement, factures) via le portail Stripe.
- US-26 *Le système* calcule, collecte, déclare et reverse la TVA dans 80 pays.
- US-27 *Bandeau orange* visible en mode test.

#### Epic 9 — API & MCP (P1)

- US-28 *Je dispose* d'une clé API par workspace pour intégration REST.
- US-29 *Je peux générer* des tokens MCP pour brancher Claude / Cursor.
- US-30 *Documentation* `/docs/api` et `/docs/mcp` accessibles publiquement.

### 2.3. Hors périmètre (v1)

- App mobile native (PWA suffisante).
- OCR de documents manuscrits (uniquement formulaires structurés).
- Intégration directe SAP / Oracle (Enterprise sur devis).
- Multi-langue interface (EN uniquement à v1, FR à v1.1).

---

## 3. Spécifications techniques

### 3.1. Stack

| Couche | Technologie |
|---|---|
| Frontend | React 18, Vite 5, TypeScript 5, Tailwind 3, shadcn/ui |
| Routing | React Router 6 |
| State / data | TanStack Query, React Hook Form, Zod |
| Backend | Lovable Cloud (Supabase) — Postgres, Auth, Storage, Edge Functions (Deno) |
| IA | Lovable AI Gateway — Gemini 2.5 Pro/Flash, GPT-5 mini |
| Paiement | Stripe via Lovable Payments (managed compliance) |
| Email | Resend (via connecteur) |
| Connecteurs | Google OAuth (Gmail/Drive/Docs), Notion, Slack, HubSpot, Airtable |
| Hébergement | Lovable.app (CDN edge) + custom domain |

### 3.2. Architecture cible

Voir [`ARCHITECTURE.md`](./ARCHITECTURE.md).

### 3.3. Modèle de données (résumé)

11 tables principales : `workspaces`, `workspace_members`, `workspace_invitations`, `documents`, `rag_sources`, `signature_requests`, `mcp_tokens`, `subscriptions`, `rate_limit_counters`, `brand`, plus tables techniques. Détails dans [`DATABASE.md`](./DATABASE.md).

### 3.4. Sécurité (exigences)

- RLS activée sur **toutes** les tables utilisateur.
- Rôles stockés dans `workspace_members` (jamais sur la table profile) et vérifiés via `SECURITY DEFINER`.
- JWT validé sur toutes les edge functions sensibles.
- Stripe : signatures webhook vérifiées, secrets via gateway, jamais exposés.
- MCP tokens hashés au repos (prefix uniquement en clair).
- Audit log immuable pour les signatures (IP, UA, timestamp, doc hash).
- Conformité RGPD : export et suppression de compte, hébergement EU.
- Conformité eIDAS niveau "simple" (signature électronique simple) — niveau "avancé" prévu en v2.

### 3.5. Performance (SLO)

| Métrique | Cible |
|---|---|
| TTFB landing | < 300 ms |
| Détection champs (PDF 5 pages) | < 8 s P95 |
| Recherche RAG | < 300 ms P95 |
| Disponibilité API | 99.9 % |
| RPO base | 24 h |
| RTO | 4 h |

### 3.6. Conformité & légal

- **RGPD** : DPA signée avec Supabase et Stripe ; registre des traitements tenu à jour.
- **eIDAS** : signature électronique simple conforme (audit log + hash document).
- **PCI-DSS** : aucune donnée carte ne touche nos serveurs (Stripe Embedded Checkout iframe).
- **Sous-traitants** : liste publique sur `/legal/subprocessors`.

---

## 4. Tarification

| Plan | Prix | Quotas | Cible |
|---|---|---|---|
| **Free** | 0 € | 10 docs/mo · 1 user · 5 RAG sources · e-sign incluse | Découverte |
| **Pro** | **29 €/mo** HT | 200 docs/mo · 5 users · RAG illimité · tous connecteurs · email brandé | PME, freelances |
| **Enterprise** | Sur devis | Illimité · SSO/SAML · on-prem option · SLA 99.9 % · support dédié | Grandes entreprises |

TVA UE gérée par Stripe (managed payments). +3.5 % par transaction sur le coût Stripe pour la prise en charge complète.

---

## 5. Planning indicatif (livré)

| Sprint | Période | Livrables |
|---|---|---|
| S0 — Setup | J-7 | Lovable + Cloud + repo |
| S1 — Core | J0-J3 | Auth, upload, AI fill, e-signature |
| S2 — Plateforme | J3-J7 | Workspaces, brand, connecteurs, REST API |
| S3 — IA agents | J7-J10 | MCP server, docs, generate-mcp-token |
| S4 — Monétisation | J10-J12 | Stripe Pro, portail, webhook, subscription card |
| S5 — Documentation | J12-J14 | README, CONTRIBUTING, docs/, cahier des charges |

---

## 6. Critères d'acceptation (Definition of Done)

Une fonctionnalité est considérée DONE si :

- [ ] Code review approuvée par 1 reviewer.
- [ ] Tests Vitest présents pour la logique métier.
- [ ] RLS testée pour les tables impactées.
- [ ] CORS et validation Zod sur les nouvelles edge functions.
- [ ] CHANGELOG mis à jour.
- [ ] Documentation `docs/` ou in-app à jour.
- [ ] Build + lint + tests verts en CI.
- [ ] Démontrée à l'équipe produit en preview Lovable.

---

## 7. Risques & mitigations

| Risque | Probabilité | Impact | Mitigation |
|---|---|---|---|
| Détection IA insuffisante sur formulaires complexes | Moyenne | Élevé | Fallback éditeur manuel + feedback loop |
| Coût IA gateway supérieur au prévu | Faible | Moyen | Cache embeddings + modèles less-cost (Flash) |
| Litige signature électronique | Faible | Élevé | Audit log immuable + opt-in eIDAS avancé v2 |
| Stripe gel du compte | Très faible | Critique | Compliance handling activé, KYC complet |
| Concurrence (Notion AI, Adobe Acrobat AI) | Élevée | Moyen | Différenciation MCP + connecteurs européens |

---

## 8. Glossaire

| Terme | Définition |
|---|---|
| **RAG** | Retrieval Augmented Generation — base de connaissances vectorielle. |
| **MCP** | Model Context Protocol — standard pour exposer des outils à un LLM. |
| **eIDAS** | Règlement européen sur l'identification électronique et services de confiance. |
| **RLS** | Row-Level Security — contrôle d'accès au niveau ligne dans Postgres. |
| **JWT** | JSON Web Token — token d'authentification signé. |
| **DPA** | Data Processing Agreement — accord de sous-traitance RGPD. |

---

## 9. Annexes

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — schéma d'architecture détaillé.
- [`DATABASE.md`](./DATABASE.md) — schéma SQL complet.
- [`API.md`](./API.md) — référence REST.
- [`MCP.md`](./MCP.md) — référence MCP.
- [`PAYMENTS.md`](./PAYMENTS.md) — flux Stripe.
- [`SECURITY.md`](./SECURITY.md) — posture sécurité.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — procédures de déploiement.

---

*Ce document est vivant. Toute modification doit être validée par le product owner et tracée dans le CHANGELOG.*
