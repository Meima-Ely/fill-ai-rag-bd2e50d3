## Problem

When the MCP agent calls `create_signature_request`, the email link points to the original, unfilled document. The signer sees an empty form and has to type values that already exist in the user's profile / RAG memory.

`fill-document` already supports auto-fill mode (called with just `{ document_id }` it derives values from `user_profiles` + `rag_chunks`, writes them to `document_fields.value`, and produces a filled PDF artifact). `create-signature-request` simply does not invoke it.

## Plan

### 1. Pre-fill inside `create-signature-request/index.ts`

Right after loading the document (and before inserting the `signature_requests` row), if the document has not been filled yet, invoke the existing `fill-document` function server-side:

- Trigger condition: `doc.fields_total > 0` AND `doc.fields_filled < doc.fields_total` (covers `analyzed`, `partially filled`, etc.). Skip if `fields_total = 0` (free-form doc) or already fully filled.
- Call: `fetch(${SUPABASE_URL}/functions/v1/fill-document, …)` with:
  - `Authorization: Bearer ${SERVICE_ROLE_KEY}`
  - `apikey: ${ANON_KEY}`
  - `x-internal-user-id: ${userId}` (matches the existing service-to-service contract used by `mcp/index.ts` + `_shared/auth.ts`)
  - body `{ document_id }` — no `field_values`, so `fill-document` runs its auto-fill path (profile match → RAG single-shot AI extraction → persist values + produce filled PDF).
- Treat fill as best-effort: on non-2xx, log a warning and continue with the original document instead of failing the signature flow. Surface a `fill_warning` field in the response alongside the existing `email_warning`.

### 2. Keep the rest of the flow unchanged

- The signature request, token, email rendering, and Resend send all stay as-is. Because `fill-document` overwrites the artifact at the same `documents.file_path`, the existing `/sign/<token>` page automatically serves the now-filled PDF — no UI or DB schema changes needed.
- UI calls from the web app are unaffected: they typically pre-fill via the editor, so `fields_filled === fields_total` and the new branch is skipped. Even if it runs, it's idempotent.

### 3. Verification

1. Redeploy `create-signature-request`.
2. From n8n MCP: upload → `analyze_document` → `create_signature_request` (no manual fill). Expect:
   - `documents.fields_filled > 0`, `document_fields.value` populated.
   - Signer email link opens a pre-filled PDF.
3. UI regression: send a signature request from the app on a manually filled document → still works, no double-fill side effects.

## Out of scope

- Changing MCP tool surface or arguments.
- New fill heuristics (relies entirely on `fill-document`'s existing auto-fill).
- Re-analyzing documents that have `fields_total = 0`.
