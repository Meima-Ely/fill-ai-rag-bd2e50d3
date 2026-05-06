## Correction du placement overlay dans `fill-document`

### Problème
La formule actuelle de placement vertical inclut un ajustement baseline (`+ fontSize * 0.2`) et un calcul intermédiaire (`boxCenterY - fontSize/2`) qui ne correspondent pas exactement au centre de la bbox renvoyée par Gemini. Résultat : le texte est légèrement décalé par rapport à la case détectée.

### Correction (un seul fichier)

**`supabase/functions/fill-document/index.ts`** — branche overlay (la boucle qui dessine `drawValue`).

Remplacer la logique de calcul `x` / `y` / `fontSize` par la formule universelle demandée :

```ts
// bbox en pourcentages 0-100 (normalisé si jamais déjà en 0-1)
const norm = (v: number) => (Math.abs(v) > 1 ? v / 100 : v);
const bx = norm(bbox.x);
const by = norm(bbox.y);
const bw = norm(bbox.w);
const bh = norm(bbox.h);

const boxWidthPx  = bw * pw;
const boxHeightPx = bh * ph;

// Police proportionnelle à la hauteur de la case
const fontSize = Math.max(8, Math.min(12, boxHeightPx * 0.5));

// Placement EXACT au centre de la bbox détectée
const x = (bx * pw) + 4;
const y = ph - (by * ph) - (boxHeightPx / 2) + (fontSize / 2);
```

La troncature avec `…` quand le texte dépasse `boxWidthPx - 8` est conservée telle quelle.

### Pourquoi ça marche pour tous les PDFs
- La bbox vient de Gemini et représente la zone fillable, pas le label.
- La formule projette directement les pourcentages sur les dimensions réelles de la page (`pw`, `ph`) sans hypothèse sur la mise en page.
- Aucun offset spécifique à un type de PDF n'est introduit.

### Hors périmètre
- Pas de changement DB.
- Pas de changement frontend (`Upload.tsx`).
- Pas de changement dans `analyze-document`.

### Validation après application
1. Re-remplir le PDF de test (document `5dde9478…`) et vérifier visuellement l'alignement.
2. Vérifier les logs `[fill-document] overlay draw` — `x`, `y` doivent rester dans `[0, pw]` / `[0, ph]`.
