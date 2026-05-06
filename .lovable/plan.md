## What I found from the real data

I inspected both edge functions and queried the latest saved document field data from the backend.

### Latest test document
- Document ID: `cd490965-b00c-4a38-bb72-91164ac0770b`
- Name: `formulaire_test.pdf`
- Status: `ready`
- Fields detected: `10`

### Current overlay code
In `supabase/functions/fill-document/index.ts`, the current overlay Y formula is:

```ts
const yTop = (byPct / 100) * ph;
const y = ph - yTop + (h * 0.5);
```

That means the text baseline is placed using the bbox top edge only, plus a fixed half-height push.

## All real bbox.y values from the latest document

All fields in the latest test have the same detected height:
- `bbox.h = 2.5`

And these `bbox.y` values:

- `Prénom` → `17.5`
- `Nom` → `22`
- `Email` → `26.5`
- `Téléphone` → `31`
- `Entreprise` → `35.5`
- `Poste` → `40`
- `Adresse` → `44.5`
- `Ville` → `49`
- `Code Postal` → `53.5`
- `Pays` → `58`

This is a perfectly regular sequence:
- each field increases by `4.5` percentage points
- field height is `2.5`
- row pitch is larger than field height

## Why “every other field” can look correct or wrong

The key result is: the latest database data does **not** show alternating bbox heights or alternating bbox.y mistakes.
The saved y-values are regular and consistent.

So the alternating visual result is **not** caused by alternating rows in the database.
It comes from how the overlay baseline is computed from a bbox that represents the field rectangle.

### The real problem
The current formula assumes:
- `bbox.y` is the top of the input box
- drawing text at `ph - yTop + h*0.5` will visually center the text inside that box

But `drawText()` uses a **text baseline**, not the top of the text.
So adding `h * 0.5` places the baseline too low for some rows.
Depending on font metrics and nearby box borders, some rows may appear acceptable while others look one row below.

In short:
- Gemini is returning a regular field grid in the latest document
- the overlay math is mixing **box-top coordinates** with a **text baseline** placement
- because the baseline is not the visual center of the glyphs, placement looks inconsistently low

## Evidence from the deployed fill logs
For the same latest document, the function logged these overlay Y outputs:

- `Prénom` → `y = 705.0827075000001`
- `Nom` → `y = 667.1976665000001`
- `Email` → `y = 629.3126255`
- `Téléphone` → `y = 591.4275845000001`
- `Entreprise` → `y = 553.5425435000001`
- `Poste` → `y = 515.6575025`
- `Adresse` → `y = 477.7724615`
- `Ville` → `y = 439.8874205`
- `Code Postal` → `y = 402.00237949999996`
- `Pays` → `y = 364.1173385`

These are also evenly spaced. Again, no alternating database pattern.

## Permanent solution
The permanent fix should not depend on whether Gemini sometimes points at the label or sometimes at the box. The fill step should interpret bbox the same way every time:

- treat `bbox.y` as the **top edge of the input area**
- convert that to PDF coordinates
- place the text baseline using the box height and font size, not an arbitrary constant alone

### Definitive formula
Use this in `fill-document`:

```ts
const yTop = (byPct / 100) * ph;
const y = ph - yTop - h + ((h - fontSize) / 2) + fontSize * 0.85;
```

## Why this formula is the right permanent fix

This formula does the full geometry correctly:

1. `ph - yTop - h`
   - moves from PDF top-based bbox to the **bottom edge of the field box**

2. `((h - fontSize) / 2)`
   - vertically centers the text block inside the field height

3. `fontSize * 0.85`
   - converts from centered text box to the PDF text **baseline**, using a stable Helvetica baseline approximation

So this places text inside the field rectangle rather than below it.

## Why the current formula fails
Current code:

```ts
const y = ph - yTop + (h * 0.5);
```

Problems:
- it never subtracts `h`, so it does **not** move from the top edge of the bbox down into the box correctly
- it treats the baseline as if it were anchored near the top of the box
- it uses a box-relative offset only, without compensating for font ascent/descent

That is why text ends up visually below the box or appears inconsistent across rows.

## What I would change after approval

1. Update `fill-document` to use the geometry-based baseline formula above.
2. Add a debug log that prints, for every field:
   - bbox.y
   - bbox.h
   - yTop
   - final y
   - fontSize
3. Keep the stricter analyze prompt, but make the renderer robust so placement stays correct even when field sizes vary.

## Technical notes

- Latest real dataset does **not** support the theory that alternating fields have alternating bbox.y mistakes.
- The real pattern is a uniform vertical sequence.
- Therefore the permanent fix belongs in the overlay renderer, not in a special-case odd/even adjustment.
- This solution should generalize across PDFs as long as bbox describes the input box top and height.

If you approve, I’ll implement exactly this formula in `fill-document` and keep the extra debug output so we can verify the next test with real coordinates.