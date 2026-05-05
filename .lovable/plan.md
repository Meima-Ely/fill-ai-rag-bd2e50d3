Cause identifiée
- Les pages Workspace et Team s’appuient sur des politiques RLS qui utilisent les fonctions `is_workspace_member(...)` et `has_workspace_role(...)`.
- Une migration a révoqué l’exécution de ces fonctions pour `authenticated`, ce qui casse l’évaluation des politiques et produit l’erreur `permission denied for function is_workspace_member`.

Plan
1. Restaurer les permissions backend nécessaires
- Créer une migration qui redonne `EXECUTE` à `authenticated` sur :
  - `public.is_workspace_member(uuid, uuid)`
  - `public.has_workspace_role(uuid, uuid, public.workspace_role[])`
- Ne pas rouvrir inutilement `add_owner_member()` ni `touch_updated_at()` aux clients, car elles sont utilisées côté trigger et n’ont pas besoin d’être appelables par l’utilisateur.

2. Vérifier les flux Workspace et Team
- Retester les lectures qui cassent actuellement sur `/workspace` et `/team`.
- Vérifier que les requêtes suivantes refonctionnent :
  - lecture du workspace pour un owner
  - lecture du workspace pour un membre invité
  - lecture de `workspace_members`
  - lecture de `invitations`

3. Corriger l’exposition de la clé API du workspace
- Le schéma actuel permet à tout membre du workspace de lire `api_key` via la table `workspaces`, ce qui est trop permissif.
- Sécuriser cela en séparant l’accès à la clé API du reste des données du workspace :
  - soit via une vue/fonction dédiée sans `api_key` pour les lectures standard
  - soit via une récupération protégée réservée au owner/admin
- Mettre à jour `/workspace` pour que seuls les rôles autorisés voient/copient/régénèrent la clé.

4. Renforcer l’UI et les erreurs
- Ajouter une gestion claire des erreurs de permission dans `Workspace.tsx` et `Team.tsx`.
- Désactiver ou masquer les actions non autorisées selon le rôle au lieu de laisser l’utilisateur cliquer puis échouer.

Détails techniques
- Fichiers backend concernés :
  - nouvelle migration SQL de correction des permissions
- Fichiers frontend probablement concernés :
  - `src/pages/Workspace.tsx`
  - `src/pages/Team.tsx`
- Règle de sécurité visée : les membres peuvent voir les données nécessaires du workspace, mais pas les secrets sensibles comme `api_key`.

Résultat attendu
- `/workspace` et `/team` chargent normalement sans erreur de permission.
- Les membres invités voient bien leur workspace et l’équipe.
- La clé API n’est visible/modifiable que par les rôles autorisés.