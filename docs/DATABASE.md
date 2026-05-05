# Database Schema

Postgres schema served by Lovable Cloud (Supabase). All user-data tables have **RLS enabled** with explicit policies.

## Tables

### `workspaces`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `user_id` | `uuid` | Owner (creator) |
| `name` | `text` | |
| `plan` | `text` | `free` \| `pro` \| `enterprise` |
| `api_key` | `text` | REST API key |
| `logo_url` | `text` | |
| `created_at` / `updated_at` | `timestamptz` | |

**Trigger** — `add_owner_member` adds the creator as `owner` in `workspace_members`.

### `workspace_members`

| Column | Type | Notes |
|---|---|---|
| `workspace_id` | `uuid FK → workspaces` | |
| `user_id` | `uuid` | |
| `role` | `workspace_role` enum | `owner` \| `admin` \| `member` |
| `created_at` | `timestamptz` | |

Unique on `(workspace_id, user_id)`.

### `workspace_invitations`

| Column | Type |
|---|---|
| `id` | `uuid PK` |
| `workspace_id` | `uuid FK` |
| `email` | `text` |
| `role` | `workspace_role` |
| `token` | `text unique` |
| `expires_at` | `timestamptz` |
| `accepted_at` | `timestamptz nullable` |

### `documents`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `workspace_id` | `uuid FK` | |
| `user_id` | `uuid` | Uploader |
| `name` | `text` | |
| `storage_path` | `text` | Path in `documents` bucket |
| `status` | `text` | `uploaded` \| `analyzed` \| `filled` \| `signed` |
| `fields` | `jsonb` | Detected fields |
| `filled_storage_path` | `text` | |

### `rag_sources`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `workspace_id` | `uuid FK` | |
| `kind` | `text` | `text` \| `file` \| `url` |
| `title` | `text` | |
| `content` | `text` | |
| `embedding` | `vector(1536)` | (pgvector) |
| `metadata` | `jsonb` | |

### `signature_requests`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `document_id` | `uuid FK` | |
| `recipient_email` | `text` | |
| `token` | `text unique` | Public signing token |
| `status` | `text` | `pending` \| `signed` \| `declined` \| `expired` |
| `signed_at` | `timestamptz` | |
| `audit_log` | `jsonb` | IP, UA, timestamps |
| `expires_at` | `timestamptz` | |

### `mcp_tokens`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `workspace_id` | `uuid FK` | |
| `label` | `text` | User-visible name |
| `token_prefix` | `text` | First chars (display) |
| `token_hash` | `text` | SHA-256 of full token |
| `last_used_at` | `timestamptz` | |
| `revoked_at` | `timestamptz` | |

### `subscriptions`

| Column | Type | Notes |
|---|---|---|
| `id` | `uuid PK` | |
| `user_id` | `uuid` | |
| `stripe_customer_id` | `text` | |
| `stripe_subscription_id` | `text unique` | |
| `status` | `text` | Stripe subscription status |
| `price_id` | `text` | Lookup key (e.g. `pro_monthly`) |
| `product_id` | `text` | Stripe `prod_…` |
| `current_period_end` | `timestamptz` | |
| `cancel_at_period_end` | `boolean` | |
| `environment` | `text` | `sandbox` \| `live` |

Index `(user_id, environment)`.

### `rate_limit_counters`

| Column | Type |
|---|---|
| `user_id` | `uuid` |
| `bucket` | `text` |
| `window_start` | `timestamptz` |
| `count` | `int` |

Composite PK `(user_id, bucket, window_start)`.

### `brand`

| Column | Type |
|---|---|
| `id` | `uuid PK` |
| `workspace_id` | `uuid FK unique` |
| `primary_color` | `text` |
| `secondary_color` | `text` |
| `logo_url` | `text` |
| `signature_url` | `text` |
| `email_signature_html` | `text` |

## Helper functions (SECURITY DEFINER)

- `is_workspace_member(_workspace_id, _user_id) → bool`
- `has_workspace_role(_workspace_id, _user_id, _roles[]) → bool`
- `has_active_subscription(_user_id, _env) → bool`
- `increment_rate_limit(_user_id, _bucket, _window_start) → int`
- `add_owner_member()` — trigger function on `workspaces`.
- `set_updated_at()` / `touch_updated_at()` — trigger functions.

## RLS pattern

```sql
-- Read: members of workspace
CREATE POLICY "members can read documents"
ON public.documents FOR SELECT TO authenticated
USING (public.is_workspace_member(workspace_id, auth.uid()));

-- Write: admins+ of workspace
CREATE POLICY "admins can write documents"
ON public.documents FOR INSERT TO authenticated
WITH CHECK (public.has_workspace_role(workspace_id, auth.uid(), ARRAY['owner','admin']::workspace_role[]));
```

## Migrations

All schema changes go through `supabase/migrations/*.sql` files. Rollbacks are forward-only — write a new migration to revert.

## ER diagram (textual)

```text
auth.users 1───* workspace_members *───1 workspaces
                                        │
                                        ├──* documents 1──* signature_requests
                                        ├──* rag_sources
                                        ├──* mcp_tokens
                                        ├──1 brand
                                        └──* workspace_invitations

auth.users 1───* subscriptions
auth.users 1───* rate_limit_counters
```
