## Goal
Ensure every internship/stage contract template generated via `generate-template` includes both a "Date de début" and "Date de fin" field.

## Change
In `supabase/functions/generate-template/index.ts`, after the AI returns the template and after we strip AI-emitted signature fields (and before appending the canonical signature fields), detect internship/stage intent and inject the two date fields if missing.

### Detection
Treat the document as an internship contract when any of the following is true:
- `template_type === "contract"` AND the prompt/title matches `/stage|intern|internship|stagiaire|alternance/i`
- The system already detects a stage-like contract via the prompt keywords above (case-insensitive, accent-insensitive simple check on prompt + tpl.title).

### Injection logic
- Build a normalized set of existing labels (lowercased, trimmed).
- If no field matches `/date.*d[ée]but|start.*date/i`, push `{ label: "Date de début", type: "date" }`.
- If no field matches `/date.*fin|end.*date/i`, push `{ label: "Date de fin", type: "date" }`.
- Insert these BEFORE the two canonical signature fields are appended, so the field order remains: regular fields → mandatory dates → signatures.

### Prompt hint (defense in depth)
Append a line to the system prompt: when the document is an internship/stage contract, the AI should already include "Date de début" and "Date de fin" date fields. The post-processing guarantees they exist even if the AI omits them.

## Out of scope
- No DB schema changes.
- No UI changes (Create.tsx already renders whatever fields the function returns).
- No changes to `analyze-document` or `fill-document`.

## Verification
1. Redeploy `generate-template`.
2. From `/create`: choose "Contrat", prompt "Convention de stage 6 mois marketing", generate. Confirm the rendered PDF shows both `Date de début` and `Date de fin` fields and that `document_fields` rows are inserted with `field_type = 'date'`.
3. Regression: a non-stage contract prompt (e.g. "NDA mutuel…") does NOT get the dates injected.
