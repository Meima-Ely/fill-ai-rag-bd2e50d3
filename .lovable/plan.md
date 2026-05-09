# Make template fields optional by default

## Change
In `supabase/functions/generate-template/index.ts`, when inserting rows into `document_fields`, set `required` based on the field label instead of hardcoding `true`.

## Technical detail
Replace:
```ts
required: true,
```
with:
```ts
required: /signature stagiaire/i.test(f.label),
```

This makes only "Signature Stagiaire" required. All other fields — including "Gratification mensuelle", "Cachet Entreprise", text fields, and date fields — become optional.

## Out of scope
- No UI/PDF rendering changes (visual styling unchanged).
- No changes to other edge functions or the signing flow.
- Existing documents already in the database are not migrated.

## Verification
Generate a new template via Create page, then inspect `document_fields` rows for that document: only the row with `field_name = "Signature Stagiaire"` should have `required = true`.
