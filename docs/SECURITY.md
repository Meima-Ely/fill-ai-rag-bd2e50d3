# Security

This document complements the top-level [`SECURITY.md`](../SECURITY.md) (vulnerability disclosure) with engineering-level guidance.

## Authentication

- **Provider:** Supabase Auth (JWT, RS256).
- **Methods:** email/password, Google OAuth.
- **Anonymous sign-up:** **disabled**. All accounts must be authenticated.
- **Email verification:** required by default unless explicitly disabled by an admin.
- **Password reset:** standard flow, link expires after 1 hour.

## Authorization

- All user-data tables have **RLS enabled**.
- Roles live in `workspace_members.role` (`owner` / `admin` / `member`) — **never on the user/profile row**.
- Role checks use the `SECURITY DEFINER` function `has_workspace_role(_workspace_id, _user_id, _roles[])` to avoid recursive RLS.
- The `is_workspace_member(_workspace_id, _user_id)` helper is used in `USING` clauses.

## Storage

- 3 buckets: `documents` (private), `rag-sources` (private), `brand-assets` (public).
- Private buckets enforce per-user folder paths (`<user_id>/<file>`) via storage policies.
- Public bucket is read-only for anonymous, write-restricted to the workspace owner.

## Edge functions

- **CORS:** `Access-Control-Allow-Origin: *` for public endpoints; tightened to known origins for sensitive ones in production.
- **Input validation:** every function uses Zod to validate `req.json()` and query params. 400 with structured errors on failure.
- **Auth:** functions touching user data extract `Authorization: Bearer <jwt>`, call `supabase.auth.getUser(token)`, and 401 on failure.
- **Service-role client:** used only after JWT validation, never with raw user input.
- **No raw SQL:** never call `rpc("execute_sql")` or build SQL strings from input. Use the Supabase typed client.

## Stripe

- API calls go through Lovable's connector gateway via `createStripeClient(env)`. The real `sk_…` secret never reaches our code.
- Webhooks verify the `stripe-signature` header with `constructEventAsync` and the per-env signing secret (`PAYMENTS_SANDBOX_WEBHOOK_SECRET` / `PAYMENTS_LIVE_WEBHOOK_SECRET`).
- The portal URL is generated server-side after JWT validation — clients cannot construct one.
- Subscription lookups always filter by `environment` to prevent cross-env contamination.

## MCP tokens

- Generated server-side, displayed once.
- Stored hashed (SHA-256). Only the first 8 characters are kept in plaintext for display.
- Per-workspace scoping enforced at insertion-time and on every `mcp` invocation.
- Revocation is instant (sets `revoked_at`).

## Signatures

- Public signing pages (`/sign/:token`) use opaque tokens (URL-safe base64, 32 bytes).
- Each request has an `expires_at` (default 14 days).
- Audit log captures IP, User-Agent, timestamps; immutable after `signed_at`.
- Document hash (SHA-256) stored alongside the signed file to prove integrity.

## Rate limiting

`increment_rate_limit(_user_id, _bucket, _window_start)` (security-definer) atomically upserts and returns the new count. Edge functions call it before processing and 429 if the per-bucket cap is exceeded.

## Secrets management

- Stored in **Lovable Cloud → Edge Functions → Secrets**, injected as Deno env at runtime.
- **Never** committed to the repo.
- `.env*` files are git-ignored.

## Dependencies

- Renovate / Dependabot recommended for automatic PRs.
- `npm audit` on every CI run.
- Lockfile (`bun.lockb`) committed to ensure reproducible installs.

## CSP & headers (planned)

- Content-Security-Policy with strict `frame-ancestors`, `script-src 'self' https://js.stripe.com`.
- Strict-Transport-Security (HSTS).
- Referrer-Policy: `strict-origin-when-cross-origin`.

## Logging & monitoring

- Edge function logs accessible via `supabase--edge_function_logs`.
- No PII in logs (emails redacted to `…@domain`).
- Stripe events available in the Stripe Dashboard.
- (Planned) Sentry for frontend + backend exceptions.

## Incident response

1. Confirm and contain (revoke leaked secrets, disable affected account).
2. Notify affected users within 72 h (RGPD).
3. Post-mortem within 7 days, action items tracked in GitHub issues.
4. Public advisory if customer data was impacted.

## Known limitations / Roadmap

- 2FA / MFA — planned for v0.5.
- Hardware-key (WebAuthn) — planned for v1.
- eIDAS *advanced* signatures (qualified certificate) — v2.
- SSO/SAML for Enterprise — v0.6.
