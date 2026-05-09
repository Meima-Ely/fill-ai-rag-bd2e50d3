# Make MCP `fai_` tokens permanent end-to-end

## Goal
Calls from n8n (and any MCP client) using a `fai_…` token should keep working indefinitely until the token is revoked in the `mcp_tokens` table — independent of any Supabase user JWT lifetime.

## Why it currently fails
1. `supabase/functions/mcp/index.ts` resolves `fai_` tokens correctly and is permanent.
2. But for downstream calls it forwards `SUPABASE_SERVICE_ROLE_KEY` as the `Authorization: Bearer …`.
3. Downstream functions (`fill-document`, `analyze-document`, `search-rag`, `create-signature-request`, `send-email`, `list_documents` flows, etc.) call `supabase.auth.getUser(token)` → service-role key is not a user JWT → 401 "Jeton invalide".
4. Symptom looks like "the MCP token expires".

## Approach
Introduce a small **internal service-to-service auth** path that downstream edge functions accept, in addition to the existing user JWT path. The MCP function uses it; nothing else changes.

### 1. Shared auth helper
Create `supabase/functions/_shared/auth.ts` with a single function:

```ts
// Returns { userId } or a Response (401)
export async function resolveCallerUser(req: Request): Promise<
  { userId: string } | Response
>
```

Logic:
- Read `Authorization: Bearer <token>`.
- If token === `SUPABASE_SERVICE_ROLE_KEY` AND header `x-internal-user-id` is a valid uuid → trust it, return that userId. (This header is only honored when the Bearer is the service-role key, which is a server-only secret.)
- Otherwise fall back to current behavior: `admin.auth.getUser(token)`.
- On failure return a 401 JSON Response with CORS headers.

### 2. Update `mcp/index.ts`
- Stop relying on `getUser` happening downstream with a service-role bearer.
- Replace `invokeFn` to always send:
  - `Authorization: Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
  - `x-internal-user-id: ${ctx.userId}`
- Remove the dead `auth.admin.generateLink` block (it never minted a usable JWT).
- For the `fai_` branch, update `last_used_at` (already done) and keep `revoked_at` check (already done) — that's the only "expiry" mechanism, and it's manual.

### 3. Migrate downstream functions to the helper
Replace the `getUser` boilerplate at the top of each MCP-callable function with `resolveCallerUser(req)`:
- `fill-document`
- `analyze-document`
- `search-rag`
- `index-rag` (used by `add_rag_source`)
- `create-signature-request`
- `send-email`
- `drive-upload` / `notion-push` (push_to_drive / push_to_notion tools)
- `suggest-field-value`

No business logic changes. Only the first ~5 lines of each function change.

### 4. CORS
Add `x-internal-user-id` to the `Access-Control-Allow-Headers` list of `_shared/cors.ts` and any inline corsHeaders that downstream functions use, so future browser-side calls aren't blocked (defensive — the header is only meaningful with service-role key).

### 5. No DB / schema changes
- `mcp_tokens` already has no `expires_at`.
- Token revocation continues to work via `revoked_at` (checked on every call in `resolveAuth`).
- No migration required.

## Files touched
- `supabase/functions/_shared/auth.ts` *(new)*
- `supabase/functions/_shared/cors.ts`
- `supabase/functions/mcp/index.ts`
- `supabase/functions/fill-document/index.ts`
- `supabase/functions/analyze-document/index.ts`
- `supabase/functions/search-rag/index.ts`
- `supabase/functions/index-rag/index.ts`
- `supabase/functions/create-signature-request/index.ts`
- `supabase/functions/send-email/index.ts`
- `supabase/functions/drive-upload/index.ts`
- `supabase/functions/notion-push/index.ts`
- `supabase/functions/suggest-field-value/index.ts`

## Validation
1. Deploy all touched functions.
2. From n8n, call `tools/call` → `fill_document` with an old `fai_` token → expect 200.
3. Revoke the token in the dashboard → next call returns 401.
4. Existing app flows (using user JWT) keep working unchanged.

## Security notes
- `x-internal-user-id` is only trusted when the bearer equals `SUPABASE_SERVICE_ROLE_KEY`, which never leaves edge-function env. A browser/n8n cannot forge this — they don't have the service-role key.
- MCP token check (`mcp_tokens` lookup + `revoked_at`) remains the single source of truth for "is this MCP client allowed".
