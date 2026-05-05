# Edge Functions Reference

All functions live in `supabase/functions/<name>/index.ts` and run on Deno.
Base URL: `https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/<name>`

Unless noted, every function:
- accepts `POST` with `application/json`
- replies with `application/json`
- returns `400` on invalid input, `401` on missing auth, `500` on server error
- handles CORS preflight (`OPTIONS` → 200 with `Access-Control-Allow-*`)

## Document workflow

### `analyze-document`
Detect fields on an uploaded document.

Body: `{ document_id }` → `{ fields: Field[] }` where `Field = { id, label, type, page, bbox, value? }`.

### `fill-document`
Fill detected fields from RAG context + user data.

Body: `{ document_id }` → `{ filled_fields: Field[] }`.

### `suggest-field-value`
Single-field AI suggestion (autocomplete).

Body: `{ document_id, field_id, query? }` → `{ value: string }`.

## RAG

### `index-rag`
Embed and store a new RAG source.

Body: `{ workspace_id, kind, title, content, metadata? }`.

### `search-rag`
Semantic search.

Body: `{ workspace_id, query, top_k? }` → `{ results: { content, score, metadata }[] }`.

## Signature

### `create-signature-request`
Create a public signing request and email the recipient.

Body: `{ document_id, recipient_email, message? }` → `{ token, url }`.

### `get-signature-request` *(verify_jwt = false)*
Public read for the signing page.

Body: `{ token }` → `{ document, recipient_email, expires_at, status }`.

### `submit-signature` *(verify_jwt = false)*
Submit a signed file from the public page.

Body: `{ token, signature_image_base64, audit: { ip, ua } }` → `{ ok: true }`.

### `resend-signature`
Re-send the signing email.

Body: `{ signature_request_id }` → `{ ok: true }`.

## Email

### `send-email`
Send a transactional email through Resend.

Body: `{ to, subject, html, attachments? }` → `{ id }`.

### `generate-email-content`
AI-write the cover email using brand context.

Body: `{ workspace_id, document_id, tone? }` → `{ subject, html }`.

## Connectors

### `connector-status`
Returns health of all connected providers for a workspace.

Body: `{ workspace_id }` → `{ gmail: ok, drive: ok, … }`.

### `test-connector`
Manually test a single connector.

Body: `{ workspace_id, provider }` → `{ ok, message }`.

### `drive-upload`
Push a filled document to Google Drive.

Body: `{ document_id, folder_id? }` → `{ drive_file_id, web_view_link }`.

### `airtable-push`
Body: `{ workspace_id, document_id, base_id, table_id, mapping }` → `{ record_id }`.

### `notion-push`
Body: `{ workspace_id, document_id, database_id, mapping }` → `{ page_id }`.

### `slack-notify`
Body: `{ workspace_id, channel, text, attachments? }` → `{ ts }`.

### `enrich-profile`
Look up a person/company online (used as RAG enrichment).

Body: `{ query: string }` → `{ data: object }`.

## Workspace

### `send-invitation`
Body: `{ workspace_id, email, role }` → `{ token }`.

### `accept-invitation` *(verify_jwt = false)*
Body: `{ token }` → `{ workspace_id }`.

### `generate-mcp-token`
Body: `{ workspace_id, label }` → `{ token }` (full token shown once).

### `mcp` *(verify_jwt = false)*
JSON-RPC 2.0 endpoint. Auth via `Authorization: Bearer <fillai_token>`.

Methods: `tools/list`, `tools/call`. Tools: `analyze_document`, `fill_document`, `search_rag`, `create_signature_request`, `send_email`, `push_to_drive`, …

See [`MCP.md`](./MCP.md).

## Payments

### `create-checkout` *(verify_jwt = false)*
Create a Stripe Embedded Checkout session.

Body: `{ priceId, quantity?, customerEmail?, userId?, returnUrl, environment }` → `{ clientSecret }`.

### `create-portal-session` *(verify_jwt = false but checks JWT in code)*
Create a Stripe Customer Portal URL.

Header: `Authorization: Bearer <jwt>`.
Body: `{ returnUrl?, environment }` → `{ url }`.

### `stripe-webhook` *(verify_jwt = false)*
Stripe webhook receiver. Query: `?env=sandbox|live`. Verifies `stripe-signature`.

Handles: `customer.subscription.{created,updated,deleted}`. Upserts into `public.subscriptions`.

## Conventions

- Pin all imports (`https://esm.sh/...@version`).
- Validate input with Zod.
- Never log secrets.
- Use `createStripeClient(env)` from `_shared/stripe.ts` — never instantiate `new Stripe(...)`.
- Use `corsHeaders` from `_shared/cors.ts` on every response.
- Use service-role Supabase client only after manually verifying the user's JWT.
