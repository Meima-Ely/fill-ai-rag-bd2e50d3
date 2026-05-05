# Réalisation Niveau 2 + Niveau 3 MCP

## Niveau 2 — Edge function MCP interne

**Nouvelle edge function** `supabase/functions/mcp/index.ts`
- Stack : `mcp-lite` (npm:mcp-lite@^0.10.0) + `Hono` via Streamable HTTP
- Auth : Bearer JWT validé via `supabase.auth.getClaims(token)` (token long-life généré dans le workspace, ou JWT user standard)
- CORS : headers complets incluant `Accept: application/json, text/event-stream`
- Config : entrée dédiée dans `supabase/config.toml` avec `verify_jwt = false` (validation faite en code)

**Tools MCP exposés** (proxy vers les edge functions existantes) :
1. `list_documents` → `SELECT` sur table `documents` filtré par workspace du user
2. `analyze_document` → invoke `analyze-document` (détection champs PDF/Word)
3. `fill_document` → invoke `fill-document` (remplissage IA)
4. `search_rag` → invoke `search-rag` (mémoire RAG)
5. `create_signature_request` → invoke `create-signature-request`
6. `send_email` → invoke `send-email`

Chaque tool reçoit le JWT du caller et le repasse en `Authorization` aux fonctions internes pour respecter RLS.

**Endpoint final** : `https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp`

## Niveau 3 — UI & Documentation

### A. Page `/docs/mcp` (`src/pages/McpDocs.tsx`)
Page publique avec :
- Présentation MCP + cas d'usage (Claude Desktop, Cursor, ChatGPT Agents)
- Endpoint URL à copier
- Snippet JSON `claude_desktop_config.json` pré-rempli :
```text
{
  "mcpServers": {
    "fillai": {
      "url": "https://.../functions/v1/mcp",
      "headers": { "Authorization": "Bearer <TOKEN>" }
    }
  }
}
```
- Liste des tools disponibles avec descriptions
- Lien vers Workspace pour générer le token
- Route ajoutée dans `src/App.tsx`

### B. Générateur de token MCP dans `src/pages/Workspace.tsx`
Nouvelle Card "MCP Access" :
- Bouton "Generate MCP token" → appelle nouvelle edge function `generate-mcp-token`
- Affichage one-time du token (masqué par défaut, copy-to-clipboard)
- Liste des tokens actifs (label, created_at, last_used_at) avec bouton Révoquer

**Migration DB** :
```text
table public.mcp_tokens (
  id uuid pk, workspace_id uuid fk, user_id uuid,
  token_hash text unique, label text,
  created_at, last_used_at, revoked_at
)
```
+ RLS : seuls les membres du workspace voient/créent/révoquent leurs tokens
+ Le token brut renvoyé une seule fois ; on stocke le hash SHA-256

**Edge function `generate-mcp-token`** : crée un JWT signé (HS256 avec `SUPABASE_SECRET_KEYS`) avec `sub=user_id`, `workspace_id`, `exp` longue (1 an), enregistre le hash en DB.

L'edge `mcp` accepte les deux types de Bearer : JWT Supabase user standard OU JWT MCP custom (vérifié contre `mcp_tokens.token_hash`).

### C. Bloc landing "MCP-ready"
Ajout dans `src/pages/Landing.tsx` d'une section :
- Titre "Connect FillAI to your AI agents"
- Logos Claude / Cursor / ChatGPT
- CTA "Read MCP docs" → `/docs/mcp`

## Récap des fichiers

Créés :
- `supabase/functions/mcp/index.ts`
- `supabase/functions/generate-mcp-token/index.ts`
- `src/pages/McpDocs.tsx`
- migration SQL pour `mcp_tokens`

Modifiés :
- `src/App.tsx` (route `/docs/mcp`)
- `src/pages/Workspace.tsx` (Card MCP tokens)
- `src/pages/Landing.tsx` (section MCP-ready)
- `supabase/config.toml` (entrée fonction `mcp`)
