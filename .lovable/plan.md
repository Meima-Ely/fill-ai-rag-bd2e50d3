# Traduction complète de FillAI en français

Objectif : remplacer tout le texte visible par l'utilisateur (anglais → français), en gardant le code, la structure, les noms de variables, les routes et les clés de base de données identiques. Ton informel (tutoiement) pour les pages marketing, ton neutre/professionnel concis pour l'app.

## Périmètre

### 1. Pages (`src/pages/`) — 20 fichiers
Toutes les pages traduites : `Auth`, `Dashboard`, `Documents`, `Upload`, `Rag`, `Sign`, `Create`, `Workspace`, `Brand`, `Team`, `Connectors`, `Pricing`, `Landing`, `Invite`, `Unsubscribe`, `ResetPassword`, `CheckoutReturn`, `NotFound`, `ApiDocs`, `McpDocs`.

Inclut : titres, sous-titres, descriptions, labels, placeholders, boutons, badges, messages vides ("No documents yet" → "Aucun document pour le moment"), tooltips, toasts (`toast.success/error`), `confirm()`, balises `<title>` et `meta description` mises à jour via `document.title`.

### 2. Composants (`src/components/`) — 12 fichiers
`AppSidebar` (libellés de navigation : Dashboard → Tableau de bord, Documents, Upload → Téléverser, Knowledge Base → Base de connaissances, Sign → Signer, Brand → Marque, Team → Équipe, Workspace → Espace de travail, etc.), `EmailComposer`, `PDFEditor`, `SignaturePad`, `SignaturePlacer`, `SignatureRequests`, `SubscriptionCard`, `PaymentTestModeBanner`, `PageHeader`, `AppLayout`, `StripeEmbeddedCheckout`, `NavLink`.

### 3. HTML racine
`index.html` : `<title>` et `<meta name="description">` en français.

### 4. Edge Functions (`supabase/functions/`)
Uniquement les chaînes renvoyées au client ou affichées dans des emails. Les logs internes, noms de paramètres, codes d'erreur techniques (`unauthorized`, `not_found`) restent en anglais.
- Messages d'erreur retournés (`error: "..."`)
- Sujets et corps d'emails dans `send-email`, `create-signature-request`, `resend-signature`, `send-invitation`, `process-email-queue`, `send-transactional-email`.
- Templates React Email : `_shared/email-templates/*.tsx` (signup, magic-link, recovery, invite, email-change, reauthentication) et `_shared/transactional-email-templates/signature-request.tsx`.
- Page de désinscription / page publique de signature.

### 5. Bibliothèques utilitaires
`src/lib/emailBuilder.ts`, `src/lib/validators.ts`, `src/lib/fileValidator.ts` : messages d'erreur visibles uniquement.

## Hors périmètre
- `src/integrations/supabase/types.ts`, `client.ts` (générés)
- Noms de colonnes/tables, valeurs d'enum (`status: "ready"`), clés de stockage, slugs de routes
- Console logs techniques, commentaires de code
- Documentation `docs/*.md`, `README.md`, `CHANGELOG.md`
- Tests (`*.test.ts`)
- Données seed ou contenu utilisateur déjà en base

## Approche technique

1. Traduction inline : remplacement direct des chaînes JSX, `placeholder=`, `toast.*()`, `title=`, `aria-label=`, `confirm()`, `alert()`.
2. Aucune dépendance i18n ajoutée.
3. Conventions :
   - Format dates via `date-fns` avec `locale: fr` (import `import { fr } from "date-fns/locale"`) là où `format()` est utilisé avec un format texte ("MMM d, yyyy" → "d MMM yyyy").
   - Pluriel français géré au cas par cas ("1 document" / "2 documents").
   - Termes techniques conservés en anglais quand standard : "PDF", "email", "RAG", "MCP", "API", "token", "webhook", "Stripe".
4. Vérification : `npm run build` automatique après les éditions.

## Déroulement

1. Composants partagés et navigation (`AppSidebar`, `PageHeader`, `AppLayout`).
2. Pages app authentifiées (`Dashboard`, `Documents`, `Upload`, `Rag`, `Sign`, `Workspace`, `Brand`, `Team`, `Create`, `Connectors`, `Pricing`).
3. Pages publiques (`Landing`, `Auth`, `Invite`, `Unsubscribe`, `ResetPassword`, `CheckoutReturn`, `NotFound`, `ApiDocs`, `McpDocs`).
4. Composants restants (`EmailComposer`, `PDFEditor`, `SignaturePad`, `SignaturePlacer`, `SignatureRequests`, `SubscriptionCard`, `PaymentTestModeBanner`, `StripeEmbeddedCheckout`).
5. `index.html`.
6. Edge functions (messages clients + emails).
7. Templates email partagés.
8. Re-déploiement des edge functions modifiées.

## Glossaire principal

| Anglais | Français |
|---|---|
| Dashboard | Tableau de bord |
| Documents | Documents |
| Upload | Téléverser |
| Knowledge Base | Base de connaissances |
| Sign / Signature | Signer / Signature |
| Workspace | Espace de travail |
| Brand | Marque |
| Team | Équipe |
| Connectors | Connecteurs |
| Pricing | Tarifs |
| Settings | Paramètres |
| Save | Enregistrer |
| Cancel | Annuler |
| Delete | Supprimer |
| Download | Télécharger |
| Send | Envoyer |
| Sign in / Sign up | Se connecter / Créer un compte |
| Email | E-mail |
| Password | Mot de passe |
| Forgot password? | Mot de passe oublié ? |
| Loading… | Chargement… |
| Search… | Rechercher… |
| No X yet | Aucun X pour le moment |
| Last 30 days | 30 derniers jours |
| Documents filled / signed | Documents remplis / signés |
| Emails sent | E-mails envoyés |
| Time saved | Temps gagné |
| Recent documents | Documents récents |
| Top contributors | Meilleurs contributeurs |
| RAG coverage | Couverture RAG |
| Daily activity | Activité quotidienne |
| Generate token | Générer un jeton |

## Risques
- Volume important (~7 800 lignes) → traduction par lots, en gardant les éditions ciblées (`code--line_replace`) pour limiter les régressions.
- Quelques chaînes peuvent être plus longues en français : à surveiller dans la sidebar étroite et les boutons compacts.
