# Fix AI Suggest to use real profile data

## Problem
`suggest-field-value` ignores `user_profiles` and asks the LLM for a generic example, which returns "John" for a name field, etc.

## Fix
In `supabase/functions/suggest-field-value/index.ts`:

1. After authenticating the user, load their `user_profiles` row (service-role client, filtered by `user_id`) plus their `custom_fields`.
2. Build a normalized field key from `field_name` (lowercase, strip punctuation/accents) and try a direct match against the profile before calling the LLM.

   Mapping (case-insensitive, matches any variant containing these terms):
   - given name / first name / prénom / firstname → `first_name`
   - family name / last name / surname / nom → `last_name`
   - full name / name → `${first_name} ${last_name}`
   - email / e-mail / courriel → `email`
   - phone / tel / mobile / téléphone → `phone`
   - address / street / adresse → `address`
   - city / town / ville → `city`
   - postal / zip / cp / code postal → `postal_code`
   - country / pays → `country`
   - company / société / entreprise → `company`
   - job title / position / poste / fonction → `job_title`
   - siret → `siret`
   - vat / tva → `tva_number`
   - iban → `iban`

   If a `custom_fields[key]` matches the normalized field name, use that.

3. If a profile value is found and non-empty, return it immediately as `{ suggestion, source: "profile" }` — skip the AI call.
4. Otherwise, enrich the LLM prompt with the available profile snapshot so even fallback suggestions stay coherent, and return `{ suggestion, source: "ai" }`.

## Out of scope
No changes to `analyze-document` / `fill-document` (those already pull from profile via the RAG/fill pipeline). No schema or frontend changes.
