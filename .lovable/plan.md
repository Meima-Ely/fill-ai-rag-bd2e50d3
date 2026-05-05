# Fix : la page Documents n'affiche rien

## Cause
`src/pages/Documents.tsx` est statique — elle ne fait aucune requête à la BDD. Vérifié en base : 2 documents existent bien pour ton compte (`status=ready`), donc l'upload + analyze fonctionnent, c'est uniquement l'affichage qui manque.

## Correctif

Réécriture de `src/pages/Documents.tsx` pour :
- Charger les documents via `supabase.from("documents").select(...)` (RLS filtre déjà par `user_id = auth.uid()`)
- Afficher la liste avec nom, date, taille, progression (`fields_filled/fields_total`) et badge de statut
- Recherche live par nom (filtrage côté client)
- Bouton **Download** → `supabase.storage.from("documents").createSignedUrl(file_path, 60)` → ouverture dans un nouvel onglet
- Bouton **Delete** → `supabase.from("documents").delete().eq("id", ...)` avec confirmation
- Bouton **Upload** en haut → lien vers `/upload`
- États loading / vide / "aucun résultat"

Aucune autre modification, aucune migration nécessaire.
