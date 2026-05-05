# Deployment

## Hosting model

The default deployment is **Lovable hosting**: pushing to `main` (or hitting **Publish** in Lovable) ships the SPA to Lovable's CDN. The Supabase backend (database, edge functions, storage) is provisioned and managed by Lovable Cloud.

## Publish from Lovable

1. Open the project in Lovable.
2. Click **Publish** (top-right).
3. Pick visibility (public / unlisted) and confirm.
4. The preview URL becomes the production URL: `https://<slug>.lovable.app`.
5. Optional: add a **custom domain** under **Settings → Domains** (Pro plan or above).

Edge functions deploy automatically on each commit. No manual `supabase functions deploy` needed.

## Self-hosting the frontend

The frontend is a standard Vite SPA — host the `dist/` output anywhere.

```bash
bun install
bun run build           # outputs dist/
```

| Platform | Notes |
|---|---|
| Vercel | Framework: Vite. Build: `bun run build`. Output: `dist`. |
| Netlify | Build: `bun run build`. Publish dir: `dist`. Add `_redirects`: `/* /index.html 200` |
| Cloudflare Pages | Build: `bun run build`. Output: `dist`. |
| S3 + CloudFront | Sync `dist/` to a bucket; configure SPA fallback (404 → `index.html`). |

Set the env vars in your hosting provider:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_SUPABASE_PROJECT_ID`
- `VITE_PAYMENTS_CLIENT_TOKEN` (live)

The backend keeps running on Lovable Cloud — only the static frontend moves.

## Custom domain

1. **Lovable → Settings → Domains → Add domain**.
2. Add the CNAME record in your DNS:
   ```
   fillai.example.com  CNAME  lovable.app
   ```
3. Lovable provisions a Let's Encrypt certificate.

For self-hosted frontends, point the CNAME at your hosting provider (`cname.vercel-dns.com`, etc.).

## Database migrations

- Stored in `supabase/migrations/`.
- Applied automatically by Lovable on deploy.
- Forward-only — write a new migration to revert.

## Edge function secrets

Manage in **Lovable → Cloud → Edge functions → Secrets**:

- `LOVABLE_API_KEY`
- `STRIPE_SANDBOX_API_KEY` (auto-set when payments enabled)
- `STRIPE_LIVE_API_KEY` (after go-live)
- `PAYMENTS_SANDBOX_WEBHOOK_SECRET`
- `PAYMENTS_LIVE_WEBHOOK_SECRET`
- `RESEND_API_KEY` (managed by connector)
- `GOOGLE_*_API_KEY` (managed by connector)

## Environments

| Env | Source of truth | Stripe |
|---|---|---|
| Local dev | `.env.development` | sandbox |
| Lovable preview | `.env.development` (sandbox token) | sandbox |
| Production | `.env.production` (live token, set on publish) | live |

Vite picks the right `.env.*` automatically based on `--mode`.

## CI/CD

Lovable runs lint, build, and tests on every push. Add GitHub Actions workflows in `.github/workflows/` for additional checks (e2e, visual regression, …). See [`.github/workflows/ci.yml`](../.github/workflows/ci.yml).

## Rollback

- **Frontend:** redeploy a previous git commit (or use Lovable's built-in version history).
- **Database:** Postgres point-in-time recovery (Lovable Cloud Pro retains 7 days, Enterprise 30 days).
- **Edge functions:** revert the commit and re-deploy.

## Monitoring

- Lovable dashboard → Edge Function logs.
- Supabase dashboard → Database, Auth, Storage, Logs.
- Stripe dashboard → Payments, Subscriptions, Webhooks.
- (Planned) Sentry for frontend and backend exceptions.

## Going live with Stripe

See [`PAYMENTS.md`](./PAYMENTS.md#going-live).
