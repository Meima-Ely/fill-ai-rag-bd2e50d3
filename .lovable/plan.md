## Objectif

Permettre à l'utilisateur depuis `/workspace` de :
- voir l'état de son abonnement Pro (actif, renouvellement, annulation programmée)
- ouvrir le portail de facturation Stripe pour gérer/annuler/renouveler
- accéder directement à l'historique de factures
- se réabonner si l'abonnement est inactif

## Ce qui est déjà en place

- Edge function `create-portal-session` (déjà créée à l'étape précédente)
- Hook `useSubscription` qui lit la table `subscriptions` avec realtime
- Hook `useStripeCheckout` + composant embedded checkout
- Produit Stripe `pro_monthly` à 29 €/mois

## Changements

### 1. Nouveau composant `src/components/SubscriptionCard.tsx`

Carte autonome qui :
- charge l'abonnement via `useSubscription(user.id)`
- affiche un badge de statut (Active / Trial / Canceled / Payment due…)
- affiche le plan, la date de prochain renouvellement OU date de fin d'accès si annulé
- montre un bandeau d'avertissement si `cancel_at_period_end = true`
- expose 3 boutons :
  - **Manage subscription / Renew subscription** → ouvre le portail Stripe (nouvel onglet)
  - **Invoice history** → ouvre le portail Stripe (le portail expose factures + reçus)
  - **Subscribe again** / **Upgrade to Pro** → ouvre le checkout intégré
- appelle `create-portal-session` avec `returnUrl = /workspace` et `environment = getStripeEnvironment()`

### 2. Intégration dans `src/pages/Workspace.tsx`

- import `SubscriptionCard`
- insertion entre la carte API key et la carte MCP

## Notes techniques

- Le portail Stripe regroupe annulation, renouvellement, mise à jour de carte ET historique des factures. Le bouton "Invoice history" pointe sur la même URL (Stripe ouvre directement la section factures dans le portail).
- Le portail s'ouvre dans un nouvel onglet (`window.open(url, "_blank")`) car non iframable.
- Realtime déjà câblé : si Stripe webhook met à jour l'état, l'UI se rafraîchit automatiquement.
- Aucune nouvelle migration ni edge function.
