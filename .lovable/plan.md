## Objectif
Corriger l’aperçu PDF sur la page Upload & Fill (`/upload`) quand Chrome bloque l’affichage des PDF chargés depuis une URL externe de stockage. Le rendu doit fonctionner dans l’app, sans dépendre d’un `iframe` pointant directement vers une URL distante.

## Ce que je vais faire

### 1. Remplacer l’aperçu distant par un aperçu basé sur Blob local
Dans `src/pages/Upload.tsx` :
- conserver la récupération de l’URL signée du PDF (`createSignedUrl`) pour l’accès au fichier,
- ajouter une étape de téléchargement du PDF via `fetch(previewUrl)` ou `fetch(filled_url)`,
- convertir la réponse en `Blob`,
- créer une URL locale avec `URL.createObjectURL(blob)`,
- utiliser cette URL locale pour l’aperçu PDF.

Résultat : Chrome ne verra plus un `iframe` vers un domaine externe, mais un `blob:` local, ce qui contourne le blocage.

### 2. Réutiliser l’infrastructure PDF déjà présente dans le projet
Le projet a déjà `react-pdf` et `pdfjs-dist`, et `PDFEditor.tsx` configure déjà le worker PDF.js.
Je vais donc implémenter l’une de ces deux approches, avec priorité à la plus légère et robuste pour ce cas :
- soit un viewer simple basé sur `react-pdf`,
- soit garder un `iframe`, mais uniquement avec une `blob:` URL locale.

Vu le besoin exprimé et l’existant, l’option la plus sûre est :
- charger le PDF en Blob,
- afficher l’aperçu avec une URL `blob:`,
- garder une interface simple et stable.

### 3. Faire utiliser au bouton “Open in new tab” la bonne URL
Le bouton “Open in new tab” sera mis à jour pour ouvrir :
- en priorité la `blob:` URL locale si elle existe,
- sinon l’URL signée du fichier comme fallback.

Ainsi, même si l’aperçu intégré échoue, l’ouverture manuelle reste possible.

### 4. Gérer les états d’attente et d’erreur
Je vais améliorer `PdfPreview` pour gérer clairement :
- `filled_url` / `previewUrl` absent : afficher “Generating preview...”
- chargement du Blob : afficher un état de chargement
- échec du fetch ou du rendu : afficher un message de fallback propre
- fichier non-PDF : conserver le message “Preview not available for this file type.”

### 5. Nettoyer les URL Blob pour éviter les fuites mémoire
J’ajouterai le nettoyage avec `URL.revokeObjectURL(...)` quand :
- le composant change de document,
- une nouvelle preview remplace l’ancienne,
- le composant est démonté.

## Détails techniques
- Fichier principal : `src/pages/Upload.tsx`
- Références existantes réutilisées :
  - `src/components/PDFEditor.tsx` pour la config `pdfjs-dist`
  - flux actuel `createSignedUrl(...)`
  - flux actuel `fill-document` qui renvoie `filled_url`

### Flux cible
```text
Storage signed URL
  -> fetch PDF as Blob
  -> URL.createObjectURL(blob)
  -> preview uses blob: URL
  -> Open in new tab uses blob: URL (fallback: signed URL)
```

## Résultat attendu
- Plus de page “This page has been blocked by Chrome” dans `/upload`
- L’aperçu PDF fonctionne dans les étapes Fill et Export
- Le bouton “Open in new tab” reste visible et ouvre bien le document
- Le cas sans `filled_url` affiche “Generating preview...” au lieu d’un aperçu cassé