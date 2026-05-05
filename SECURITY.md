# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in FillAI, **please do not open a public GitHub issue**. Instead, email:

📧 **security@braindcode.com**

Include:
- A description of the vulnerability and its potential impact.
- Steps to reproduce (proof-of-concept welcome).
- Your name and contact info if you would like credit in our advisories.

We aim to:
- Acknowledge receipt within **48 hours**.
- Provide a triage assessment within **5 business days**.
- Release a patch for confirmed issues within **30 days** for critical/high severity.

## Supported Versions

Only the latest released version on `main` receives security updates.

## Security Posture

- All user-data tables have **Row-Level Security (RLS)** enabled with explicit policies.
- Authentication uses Supabase Auth (JWT). No anonymous sign-ups.
- Roles live in a dedicated `workspace_members` table — never on the user/profile row — and are checked via `SECURITY DEFINER` functions.
- Edge functions validate all inputs with **Zod**.
- Stripe API calls go through Lovable's connector gateway — the real Stripe secret key never reaches client or server code.
- Stripe webhook signatures are verified with `stripe.webhooks.constructEventAsync`.
- MCP tokens are hashed at rest (only the prefix is stored in plaintext for display).
- File uploads go to private Supabase Storage buckets with per-user folder policies.
- Secrets are managed through Lovable Cloud, never committed to the repo.

## Threat Model Highlights

| Asset | Threat | Mitigation |
|---|---|---|
| User documents | Cross-tenant access | RLS on `documents`, `signature_requests`, storage path `<user_id>/…` |
| API keys | Leakage | Stored hashed; client masks; rotation endpoint |
| Stripe customer data | Unauthorized cancellation | Portal session created server-side after JWT verification |
| MCP tokens | Replay / brute-force | Hashed storage, revocation, rate limiting |
| AI prompt injection | Data exfiltration | Server-side sanitisation; no tool-use without explicit user action |

## Responsible Disclosure

We follow a coordinated-disclosure model. Once a fix is deployed (max 30 days post-patch), we publish an advisory in `SECURITY-ADVISORIES.md` crediting the reporter (unless anonymity is requested).
