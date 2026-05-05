# REST API Reference

Programmatic access to FillAI from your own backend. The in-app interactive docs live at [`/docs/api`](https://fill-ai-rag.lovable.app/docs/api).

## Base URL

```
https://fohulvlhlsqbszmyczit.supabase.co/functions/v1
```

## Authentication

Two modes:

1. **Workspace API key** (server-to-server) — generated in **Workspace → API key**. Send as `Authorization: Bearer <api_key>`.
2. **User JWT** (browser / mobile) — issued by Supabase Auth. Send as `Authorization: Bearer <jwt>`.

## Rate limits

| Bucket | Limit |
|---|---|
| `analyze-document` | 60 / hour (Pro: 600) |
| `search-rag` | 600 / hour |
| `send-email` | 200 / hour |

429 with `Retry-After` header when exceeded.

## Endpoints

### Documents

#### `POST /analyze-document`
```json
{ "document_id": "uuid" }
```
Returns `{ "fields": [...] }`.

#### `POST /fill-document`
```json
{ "document_id": "uuid" }
```
Returns `{ "filled_fields": [...] }`.

### RAG

#### `POST /index-rag`
```json
{ "workspace_id": "uuid", "kind": "text|file|url", "title": "string", "content": "string" }
```

#### `POST /search-rag`
```json
{ "workspace_id": "uuid", "query": "string", "top_k": 5 }
```

### Signature

#### `POST /create-signature-request`
```json
{ "document_id": "uuid", "recipient_email": "person@example.com", "message": "Please sign…" }
```
Returns `{ "token": "...", "url": "https://fill-ai-rag.lovable.app/sign/..." }`.

### Email

#### `POST /send-email`
```json
{ "to": "user@example.com", "subject": "Your contract", "html": "<p>…</p>" }
```

### Connectors

#### `POST /drive-upload`
#### `POST /airtable-push`
#### `POST /notion-push`
#### `POST /slack-notify`

See [Edge Functions reference](./EDGE_FUNCTIONS.md) for payload schemas.

## Errors

```json
{ "error": "Human-readable message" }
```

| Status | Meaning |
|---|---|
| 400 | Invalid input (validation failed) |
| 401 | Missing or invalid auth |
| 403 | Authenticated but not allowed (RLS / role) |
| 404 | Resource not found |
| 429 | Rate limited |
| 500 | Server error |

## Example

```bash
curl -X POST \
  -H "Authorization: Bearer $FILLAI_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"workspace_id":"…","query":"contact email"}' \
  https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/search-rag
```

## Versioning

The API is currently **v0** (preview). Breaking changes will be announced in the [CHANGELOG](../CHANGELOG.md) at least 30 days in advance once we move to v1.
