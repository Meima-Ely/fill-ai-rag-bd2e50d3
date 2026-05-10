# Prevent duplicate documents from `create_and_send_contract`

## Findings

I audited every code path that could create a document:

- **Only `generate-template`** ever inserts into the `documents` table (verified via repo-wide search). `create-signature-request` does **not** call `generate-template`. It only calls `fill-document`, which updates fields on an existing document and never creates one.
- `create_and_send_contract` in `mcp/index.ts` calls `generate-template` exactly once and then `create-signature-request` exactly once. So a single MCP invocation produces a single document.
- Recent DB rows confirm this: each test run produced one document per `template_type`, no in-burst duplicates from a single call.

So the edge functions themselves are not creating duplicates per call. The duplicates the user is seeing come from **the MCP tool being invoked more than once** by the n8n agent (gpt-4o-mini commonly retries tool calls when a response is slow, when it doesn't immediately see the expected fields in the result, or when it loops the agent step). Today nothing protects us against that — every retry runs the full generation again.

The fix: make `generate-template` idempotent so any retry of `create_and_send_contract` (whether from n8n, an agent loop, or a network retry) returns the existing document instead of creating a new one.

## Plan

### 1. Add an idempotency key to `generate-template`

In `supabase/functions/generate-template/index.ts`:

- Accept an optional `idempotency_key: string` in the request body (also read `Idempotency-Key` header as a fallback).
- If not provided, derive a stable one server-side from `sha256(user_id + template_type + normalized(prompt) + normalized(details))`. This makes the same prompt from the same user idempotent within a short window even when the caller forgets to pass a key.
- Before doing any AI work / PDF rendering / storage upload:
  - Look up `documents` for `(user_id, idempotency_key)` created in the last 10 minutes.
  - If found, short-circuit: return the existing `document_id`, `title`, `file_path`, and a fresh signed URL. Do **not** call the AI, do **not** re-render the PDF, do **not** increment quota.
- On successful creation, persist the key on the row.

### 2. Storage column for the key

New migration: add `idempotency_key text` to `public.documents` plus a partial unique index:

```sql
alter table public.documents add column if not exists idempotency_key text;
create unique index if not exists documents_user_idem_key
  on public.documents (user_id, idempotency_key)
  where idempotency_key is not null;
```

The unique index turns a race (two concurrent retries) into a single insert + one collision that we catch and resolve to the winning row.

### 3. Pass the key from the MCP tool

In `supabase/functions/mcp/index.ts`, inside `create_and_send_contract`:

- Compute `idempotency_key = sha256(user_id + template_type + prompt + signer_email)` and pass it to `generate-template`.
- This guarantees that if the agent retries the same `create_and_send_contract` call, it resolves to the same document, and `create-signature-request` is then called against that single document.

Optionally also dedupe the signature-request side: if a `pending` `signature_requests` row already exists for `(document_id, signer_email)`, return the existing `sign_url` instead of creating a second token + sending a second email. This prevents the recipient from receiving two emails when the agent retries.

### 4. Verify

- Call `create_and_send_contract` twice in quick succession with identical args via `curl_edge_functions` against the MCP endpoint and confirm:
  - `documents` table grows by exactly 1.
  - Both responses return the same `document_id` and `sign_url`.
  - Only one signature email is logged in `email_send_log`.

## Out of scope

- No UI changes.
- No change to `fill-document`, `submit-signature`, or any other function.
- Quota counter only increments on real (non-deduped) creations.
