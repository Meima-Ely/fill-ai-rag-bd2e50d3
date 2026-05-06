## Diagnostic actuel

J’ai lu les fichiers demandés et vérifié la base.

### 1. `analyze-document` : est-ce que `acro_field_name` est bien sauvegardé ?

Oui, le code essaie bien de le sauvegarder après la migration.

- Migration SQL : `supabase/migrations/20260506073820_a80be8d6-04fc-4874-ab10-2c82892162c0.sql`
  - `ALTER TABLE public.document_fields ADD COLUMN IF NOT EXISTS acro_field_name text;`
- Dans `supabase/functions/analyze-document/index.ts` :
  - lecture des champs AcroForm : lignes 105-125
  - normalisation finale : lignes 244-269
  - insertion DB : lignes 271-285
  - la ligne clé est : `acro_field_name: f.acro_field_name ?? null`

Donc côté code, la sauvegarde existe bien.

Mais pour le document testé, les logs montrent :
- `[analyze-document] acro fields: []`

Et en base, les dernières lignes de `document_fields` pour `document_id = 5dde9478-c35c-429b-9714-80420e849960` ont toutes :
- `acro_field_name = null`

Conclusion exacte :
- la colonne existe
- le code la remplit si un vrai champ AcroForm est trouvé
- pour ce PDF précis, aucun champ AcroForm n’a été détecté, donc rien n’a été sauvegardé dans `acro_field_name`

### 2. `fill-document` : comment `field_values` est reçu et comment `acro_field_name` est utilisé ?

Dans `supabase/functions/fill-document/index.ts` :

- Réception du body : lignes 64-67
  - `const body = (await req.json()) as FillBody;`
  - `const { document_id, field_values, flatten = true } = body;`

- Chargement des champs DB : lignes 77-80
  - `select("*") from document_fields where document_id = ...`

- Construction du mapping autoritaire AcroForm : lignes 166-180
  - pour chaque ligne `document_fields`, la valeur est cherchée dans cet ordre :
    - `field_values[f.id]`
    - `field_values[f.acro_field_name ?? ""]`
    - `field_values[f.field_name]`
  - puis seulement si `f.acro_field_name` existe ET que ce nom est présent dans le PDF :
    - `valueByAcro.set(f.acro_field_name, String(v))`

- Remplissage réel du PDF : lignes 185-204
  - `const f = form.getField(name)`
  - selon le type :
    - `form.getTextField(name).setText(value)`
    - `form.getCheckBox(name).check()/uncheck()`
    - `form.getDropdown(name).select(value)`
    - `form.getRadioGroup(name).select(value)`

Les logs du run courant montrent exactement :
- `[fill-document] AcroForm fields: []`
- `[fill-document] matched: {} unmatched: []`
- `[fill-document] { document_id: "5dde...", received_keys: 20, method: "overlay", filled: 10 }`

Conclusion exacte :
- `fill-document` utilise bien `acro_field_name`
- mais pour ce PDF il n’y a aucun champ AcroForm détecté dans le document chargé, donc la branche AcroForm ne s’exécute jamais
- la fonction bascule entièrement sur le fallback `overlay`

### 3. `Upload.tsx` : qu’est-ce qui est envoyé dans `field_values` au clic sur Continue ?

Dans `src/pages/Upload.tsx`, fonction `generateFilledPreview()` : lignes 263-296.

Le code fait d’abord un `update` des valeurs saisies en base, puis construit :

- `fieldValues[f.id] = v`
- `fieldValues[f.acro_field_name] = v` si présent
- `fieldValues[f.field_name] = v`

Puis l’appel envoyé est exactement :

```ts
await supabase.functions.invoke("fill-document", {
  body: {
    document_id: doc.id,
    field_values: fieldValues,
  },
});
```

Donc `field_values` contient un mélange de clés :
- UUID du champ (`document_fields.id`)
- nom AcroForm (`acro_field_name`) si présent
- libellé visible (`field_name`)

Les logs `fill-document` confirment pour ce document des clés comme :
- `7c140533-...`
- `Prénom`
- `46747675-...`
- `Nom`
- `Email`
- etc.

### 4. Vérification base : la colonne `acro_field_name` existe-t-elle bien ?

Oui.

Je l’ai vérifié de 3 façons :

1. Migration présente dans le repo
2. Schéma base lu via l’outil DB : `document_fields.acro_field_name (text, nullable)`
3. Requête SQL de lecture réussie :
   - `select id, document_id, field_name, acro_field_name ... from public.document_fields`

Donc la colonne existe bien dans la base.

## Problème exact

Le PDF reste vide pour une raison principale très précise :

### Cause réelle du PDF vide
Pour ce document, aucun champ AcroForm n’est détecté.

Donc :
- `analyze-document` enregistre des lignes avec `acro_field_name = null`
- `fill-document` ne peut pas remplir via `form.getField(...)`
- il tombe en fallback `overlay`

Or le code d’overlay convertit mal les coordonnées bbox.

Dans `supabase/functions/fill-document/index.ts` :
- `x = bbox.x * pw`
- `y = ph - (bbox.y + bbox.h) * ph`
- `fontSize = bbox.h * ph * 0.7`

Mais `analyze-document` demande à l’IA des bbox en pourcentages `0-100`.

Donc il faudrait normaliser par `/ 100` avant de multiplier par la largeur/hauteur de page.

Exemple réel de bbox en base pour ce document :
- `x: 37.03, y: 15.54, w: 41.57, h: 2.8`

Aujourd’hui, le code interprète `37.03` comme `37.03 pages`, pas `37.03%`.
Résultat : le texte est dessiné très loin hors de la page, donc le PDF paraît vide.

## Ce que cela implique

- Le problème n’est pas que `field_values` n’est pas envoyé.
- Le problème n’est pas que la colonne SQL manque.
- Le problème n’est pas que `fill-document` ignore `acro_field_name`.

Le vrai problème est :
1. ce PDF précis n’expose pas de champs AcroForm détectables ici (`[]`)
2. le fallback overlay est actif
3. le fallback overlay dessine aux mauvaises coordonnées car les pourcentages ne sont pas divisés par 100

## Fichiers à modifier

### Obligatoire
1. `supabase/functions/fill-document/index.ts`
   - corriger la conversion bbox `% -> coordonnées PDF`
   - garder `acro_field_name` quand disponible
   - éventuellement enrichir les logs de coordonnées calculées

### Recommandé
2. `src/pages/Upload.tsx`
   - ajouter `acro_field_name` au type `FieldRow`
   - éviter le cast `(f as any).acro_field_name`
   - garder le payload actuel, qui est globalement correct

### Optionnel selon le niveau de robustesse voulu
3. `supabase/functions/analyze-document/index.ts`
   - améliorer le diagnostic quand `pdf-lib` ne trouve aucun champ AcroForm
   - distinguer plus clairement les PDFs sans AcroForm des PDFs visuels/XFA
   - mais ce fichier n’est pas la cause directe du PDF vide observé ici

## Plan de correction proposé

1. Corriger le calcul overlay dans `fill-document` en convertissant toutes les bbox de `0-100` vers `0-1`.
2. Vérifier que les champs saisis apparaissent bien visiblement sur la page d’origine.
3. Nettoyer `Upload.tsx` pour typer explicitement `acro_field_name`.
4. Ajouter un peu plus de logs dans `analyze-document` et `fill-document` pour distinguer clairement :
   - PDF avec AcroForm
   - PDF sans AcroForm
   - fallback overlay utilisé
   - coordonnées réellement dessinées

Si tu veux, j’applique maintenant cette correction ciblée.