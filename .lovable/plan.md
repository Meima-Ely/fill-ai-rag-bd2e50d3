
## Diagnostic

**1. `analyze-document` ne sauvegarde PAS le vrai nom AcroForm.**
Il envoie le PDF en image à Gemini Vision, qui invente des libellés lisibles ("Prénom", "Nom", "Email") à partir du visuel. Le code (lignes 232-244) insère ces libellés tels quels dans `document_fields.field_name`. Le PDF n'est jamais ouvert avec `pdf-lib`, donc les vrais noms AcroForm (souvent `Text1`, `Field_2`, `topmostSubform[0].Page1[0].nom[0]`…) ne sont jamais lus. La colonne `acro_field_name` n'existe d'ailleurs pas dans la table `document_fields`.

**2. `fill-document` essaie de deviner.**
Il liste les champs AcroForm du PDF (`form.getFields()`) et tente un matching flou (exact → normalisé sans accents → `includes`) entre les clés envoyées par le client (libellés Gemini) et les vrais noms AcroForm. Si le PDF a des noms techniques (`Text1`, `topmostSubform…`), le matching échoue → `acroFilled = 0` → fallback overlay avec les bbox Gemini (estimations visuelles imprécises) → souvent rien de visible, ou page de résumé ajoutée à la fin.

**3. Vraie cause du PDF "vide".**
Désynchronisation totale entre les deux fonctions : Gemini renvoie des libellés humains, le PDF contient des noms techniques. Aucun pont entre les deux. Le fallback overlay/summary peut aussi échouer silencieusement si bbox absent ou mal positionné.

## Plan de correction

### Fichiers à modifier

1. **Migration SQL (nouveau fichier)** — ajouter `acro_field_name text` à `document_fields`.
2. **`supabase/functions/analyze-document/index.ts`** — lire les vrais champs AcroForm avec `pdf-lib` AVANT d'appeler Gemini, puis fusionner.
3. **`supabase/functions/fill-document/index.ts`** — utiliser `acro_field_name` (autoritaire) au lieu du matching flou.
4. **`src/pages/Upload.tsx`** — envoyer `field_values` keyé par l'id du champ (et/ou ajouter `acro_field_name`) pour résolution sans ambiguïté côté serveur.
5. **`src/integrations/supabase/types.ts`** — régénéré automatiquement après la migration (pas d'édition manuelle).

### Logique cible

**`analyze-document`** :
- Charger le PDF avec `pdf-lib`, énumérer `form.getFields()` → liste autoritaire `[{name, type}]`.
- Passer cette liste à Gemini en lui demandant : pour CHAQUE champ AcroForm, fournir un libellé humain (`field_name`), un `field_type` sémantique, et une bbox visuelle. Conserver le vrai nom dans `acro_field_name`.
- Si le PDF n'a aucun AcroForm → comportement actuel (Gemini seul, `acro_field_name = null`, remplissage par overlay uniquement).
- Insertion : `{ field_name, acro_field_name, field_type, page_number, bbox, ... }`.

**`fill-document`** :
- Pour chaque ligne `document_fields` avec `acro_field_name` non null → `form.getField(acro_field_name)` direct, plus de matching flou.
- Pour les lignes sans `acro_field_name` → overlay via bbox (fallback existant).
- Garder la détection "déjà rempli" et le retour 200 même en erreur.

**`Upload.tsx`** :
- Construire `field_values` keyé par `field.id` (ou envoyer la liste complète des champs avec id + value), pour que le serveur lookup `acro_field_name` directement depuis `document_fields` au lieu de matcher par libellé.

### Schéma du flux corrigé

```text
PDF upload
  → analyze-document
      ├─ pdf-lib: liste AcroForm names (autoritaire)
      ├─ Gemini: libellé humain + bbox + type
      └─ insert document_fields { field_name, acro_field_name, bbox, ... }

User remplit → Continue
  → fill-document
      ├─ pour chaque field: si acro_field_name → form.getField(acro_field_name).setText(value)
      └─ sinon → overlay bbox
```

### Points de vigilance

- Les noms AcroForm peuvent contenir des `.` `[` `]` (XFA/AcroForm hiérarchiques) — utiliser `form.getFieldMaybe()` ou try/catch.
- Si Gemini renvoie un nombre de champs ≠ AcroForm, garder l'union : tous les AcroForm + champs visuels supplémentaires (signatures dessinées hors AcroForm).
- La migration ajoute juste une colonne nullable, pas de données à migrer.
