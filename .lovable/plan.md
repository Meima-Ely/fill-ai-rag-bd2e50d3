## Goal

Make `fill-document` auto-select the correct option for **radio buttons, checkboxes, and dropdowns** by reading the user's profile and RAG memory — not just text fields. Today, `autoFillFromProfileAndRag` produces values only for free-form text; the AcroForm path then tries `select(value)` blindly, which silently fails when the value doesn't match an option name.

## Approach

Two changes in `supabase/functions/fill-document/index.ts`, both inside `autoFillFromProfileAndRag` and its caller:

### 1. Extract option lists from the PDF before auto-filling

Today, auto-fill happens **before** the PDF is loaded. Move PDF load + AcroForm option discovery to run first, then pass per-field options into `autoFillFromProfileAndRag`.

For each AcroForm field, collect:
- `field_name` (acro name)
- `field_type`: `text` | `checkbox` | `radio` | `dropdown`
- `options`: for radios → `getOptions()`; for dropdowns → `getOptions()`; for checkboxes → `["yes","no"]`

This requires a small refactor: load `pdf` + `form` once near the top, build the field/options map, run auto-fill with that map, then continue with the existing fill loop using the same `pdf` instance.

### 2. Teach auto-fill to pick a valid option

Update `autoFillFromProfileAndRag` to accept the enriched field list `{ field_name, field_type, options? }[]` and:

**a. Profile-direct match for choice fields:**
- Add a `matchProfileChoice(fieldName, options, profile)` helper.
- Gender-style fields (`has("gender", "genre", "sexe", "civilite", "title", "civility")`):
  - Read `profile.custom_fields.gender` / `civilite` / `title` if present (e.g. `"M"`, `"F"`, `"Mr"`, `"Mme"`).
  - Fuzzy-pick from `options`: `"M"` / `"Monsieur"` / `"Mr"` / `"Male"` → first option matching `^m`; `"F"` / `"Madame"` / `"Mrs"` / `"Female"` → `^(f|mme|mrs|miss)`.
- Yes/No checkboxes whose label matches profile booleans in `custom_fields` (e.g. `newsletter`, `accept_terms`) → check if value is truthy.
- Country / language dropdowns: if profile has `country`, pick the option whose normalized label matches.
- For any other choice field with a custom_fields entry whose key normalizes to the field name and whose value matches an option (case-insensitive, accent-insensitive) → return that option.

**b. AI fallback for choice fields:**
- Extend the existing single AI call so each unresolved field carries its `options` array.
- Update the `set_values` tool schema: keep `field_name` + `value`, but in the prompt include each field as `name (type=radio, options=[…])` and instruct: "For radio/checkbox/dropdown, return value EXACTLY equal to one of the listed options. If unsure, omit."
- After parsing the response, validate: if `options` is present, only accept the value when it is one of the options (case-insensitive trim match → return the canonical option string).

### 3. Checkbox value normalization

`field_values["foo"] = "M"` for a radio like `gender` should still work via the existing `select(value)` path because we now return a valid option name. No change needed in the AcroForm fill loop — it already handles checkbox/radio/dropdown — but ensure dropdown/radio `select()` is called with the canonical option string returned by step 2.

## Out of scope

- No DB schema changes. Options are read live from the PDF on each call.
- No changes to `submit-signature`, `generate-template`, `mcp`, or `create-signature-request`.
- No changes to the widget-overlay fallback path (it's text-only by definition).
- No new profile columns. Gender and similar values continue to live in `user_profiles.custom_fields`.

## Verification

1. Deploy `fill-document`.
2. Test PDF with a `gender` radio (`M`/`F`) and a `country` dropdown:
   - Set `custom_fields.gender = "M"`, `country = "France"` on profile.
   - Call `fill-document` with empty `field_values` → expect both selected after flatten.
3. Test PDF with `accept_terms` checkbox + `custom_fields.accept_terms = "true"` → checked.
4. Test radio with no profile match but RAG memory containing `"Je suis une femme"` → AI fallback selects `F` option.
5. Confirm logs show `auto-filled N of M fields` including choice fields, and no `select()` warnings for matched options.