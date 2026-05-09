## Diagnosis

I inspected both files — the code is already correct:

- `supabase/functions/fill-document/index.ts` (lines 32–35) uses `resolveCallerUser(req, corsHeaders)` from `_shared/auth.ts`. No `getUser` call remains.
- `supabase/functions/analyze-document/index.ts` (around lines 21–24) uses the same helper. No `getUser` call remains.
- `supabase/functions/mcp/index.ts` correctly forwards `Authorization: Bearer <service-role>` plus `x-internal-user-id: <userId>` to downstream functions when the caller authenticated with a `fai_…` MCP token.
- `_shared/auth.ts` trusts `x-internal-user-id` only when the bearer equals `SUPABASE_SERVICE_ROLE_KEY`.

So the source files don't need to change. The "Jeton invalide" coming back from n8n is almost certainly because the **deployed bundles for `fill-document` and `analyze-document` are stale** (still the old `getUser` version). `list_documents` works because it runs inside the `mcp` function itself against `admin` directly, so it never depended on the downstream auth fix.

## Plan

1. Redeploy `analyze-document` and `fill-document` (and `mcp` for safety) so the live versions match the repo.
2. From n8n, retry `analyze_document` and `fill_document` with the existing `fai_…` token → expect 200.
3. If it still fails after redeploy, capture the response body + edge logs and we'll add `console.log` of `Authorization` prefix and `x-internal-user-id` presence inside `resolveCallerUser` to pinpoint why the helper rejects the request (e.g. n8n route bypassing `mcp` and hitting `fill-document` directly without the internal header).

No code changes are expected in step 1. Steps 2–3 only run if the redeploy alone doesn't resolve it.