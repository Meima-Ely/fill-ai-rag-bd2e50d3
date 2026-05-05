# Architecture

## High-level overview

```text
                      ┌─────────────────────────────┐
                      │        Marketing site       │
                      │       (/, /docs/api,        │
                      │         /docs/mcp)          │
                      └──────────────┬──────────────┘
                                     │
                                     ▼
┌────────────────────────────────────────────────────────────────────┐
│                       React SPA (Vite + TS)                        │
│                                                                    │
│  Pages: Auth · Dashboard · Upload · Documents · Rag · Workspace    │
│         Brand · Team · Connectors · Sign · CheckoutReturn          │
│                                                                    │
│  Layers: TanStack Query  ◄──►  Hooks  ◄──►  Components/UI         │
│                                                                    │
└──┬───────────────────────────────┬──────────────────────────┬─────┘
   │ JWT (auth)                    │ JWT (data)               │ MCP token
   ▼                               ▼                          ▼
┌───────────────┐         ┌─────────────────┐         ┌─────────────────┐
│ Supabase Auth │         │ Postgres + RLS  │         │  Edge Function  │
└───────────────┘         │   (11 tables)   │         │      mcp        │
                          └────┬────────────┘         └────────┬────────┘
                               │                               │
            ┌──────────────────┴───────────────┐               │
            │            Edge Functions         │◄──────────────┘
            │              (~25 Deno)           │
            └─────┬──────────────┬──────┬──────┘
                  │              │      │
        ┌─────────▼──┐  ┌────────▼──┐ ┌─▼─────────────┐
        │ Lovable AI │  │  Stripe   │ │   Resend       │
        │  Gateway   │  │ (gateway) │ │  + Connectors  │
        └────────────┘  └───────────┘ └───────────────┘
```

## Frontend

### Routing

| Route | Layout | Auth |
|---|---|---|
| `/` | `<Landing>` | Public |
| `/auth`, `/reset-password` | bare | Public |
| `/sign/:token`, `/invite/:token` | bare | Token |
| `/docs/api`, `/docs/mcp` | bare | Public |
| `/checkout/return` | bare | Public |
| `/dashboard`, `/upload`, `/documents`, `/rag`, `/workspace`, `/brand`, `/team`, `/settings/connectors` | `<AppLayout>` | JWT |

### State management

- **Server state** — TanStack Query.
- **Auth state** — `useAuth` hook subscribed to `supabase.auth.onAuthStateChange`.
- **Subscription state** — `useSubscription` hook with realtime channel on `subscriptions` table.
- **Forms** — React Hook Form + Zod resolver.
- **Theming** — CSS variables in `index.css`, exposed as Tailwind tokens.

### Design system

All colors are HSL CSS variables (`--background`, `--primary`, …). Components use semantic tokens only. Variants implemented with `class-variance-authority`.

## Backend

### Lovable Cloud (Supabase)

- **Postgres 15** with RLS on every user-data table.
- **Auth** — JWT (RS256), email/password + Google OAuth.
- **Storage** — 3 buckets (`documents`, `rag-sources`, `brand-assets`).
- **Edge Functions** — Deno runtime, deployed automatically on push.
- **Realtime** — WAL streaming subscribed by `useSubscription`.

### Edge function shell

```ts
import { corsHeaders } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  try {
    const input = SchemaZod.parse(await req.json());
    // ... business logic
    return new Response(JSON.stringify(result), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), { status: 400, headers: corsHeaders });
  }
});
```

### AI gateway

Routes to:
- `google/gemini-2.5-pro` — vision-heavy field detection.
- `google/gemini-2.5-flash` — high-volume RAG queries.
- `openai/gpt-5-mini` — email composition.

No API key shipped — Lovable injects `LOVABLE_API_KEY` at runtime.

### Stripe gateway

All Stripe API calls go through Lovable's connector gateway via `createStripeClient(env)` from `_shared/stripe.ts`. The gateway holds the real `sk_…` secret; our code only sees an opaque `STRIPE_SANDBOX_API_KEY` / `STRIPE_LIVE_API_KEY`.

### Webhooks

| Provider | Endpoint | Verification |
|---|---|---|
| Stripe | `POST /functions/v1/stripe-webhook?env=sandbox\|live` | `stripe.webhooks.constructEventAsync` |

## Data flow examples

### Filling a document

```text
User uploads PDF
   │
   ▼
[Storage: documents bucket]──► [analyze-document edge fn] ──► Gemini vision
                                          │
                                          ▼
                                  detected fields[]
                                          │
                                          ▼
[fill-document]──► [search-rag] ──► Postgres pgvector
                                          │
                                          ▼
                                   filled fields[]
                                          │
                                          ▼
                              [PDFEditor] (user review)
                                          │
                                          ▼
[Storage: filled.pdf]──► [send-email | drive-upload | notion-push]
```

### Subscription lifecycle

```text
User clicks "Subscribe to Pro"
   │
   ▼
[create-checkout]──► Stripe Embedded Checkout (clientSecret)
   │
   ▼
User completes payment
   │
   ▼
Stripe → POST /stripe-webhook?env=sandbox
   │
   ▼
[stripe-webhook]──► UPSERT public.subscriptions
   │
   ▼
Postgres realtime ──► useSubscription hook ──► UI badges update
```

### MCP request

```text
Claude Desktop ──► HTTP POST /functions/v1/mcp
   │  Authorization: Bearer <fillai_token>
   ▼
[mcp]──► validate token (mcp_tokens table)
   │
   ▼
JSON-RPC dispatch (tools/list, tools/call)
   │
   ▼
Same business logic as REST API ──► response
```

## Deployment topology

- **Frontend** — Lovable.app CDN (Cloudflare under the hood).
- **Backend** — Supabase managed by Lovable, region `eu-central-1`.
- **Custom domain** — CNAME → `lovable.app`.
- **Backups** — Daily Postgres snapshots (7 days retention on Pro, 30 on Enterprise).

## Observability

- **Edge function logs** — `supabase--edge_function_logs` (Lovable cloud panel).
- **Frontend errors** — browser console + (planned) Sentry.
- **Stripe events** — Stripe dashboard + mirrored in `subscriptions` table.

## Future architecture (v2)

- Move embeddings to a dedicated `pgvector` extension or Pinecone.
- Add Cloudflare Queue for asynchronous heavy jobs (large PDF analysis).
- Multi-region read replicas for RAG search.
