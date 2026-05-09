# MCP (Model Context Protocol)

FillAI ships an MCP server so AI agents (Claude Desktop, Cursor, ChatGPT Agents, custom LLMs) can fill, sign, and send documents on behalf of users.

In-app docs: [`/docs/mcp`](https://fill-ai-rag.lovable.app/docs/mcp).

## Endpoint

```
POST https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp
Authorization: Bearer <FILLAI_TOKEN>
Content-Type: application/json
```

The endpoint speaks **JSON-RPC 2.0** following the [MCP spec](https://modelcontextprotocol.io).

## Generating a token

1. Go to **Workspace → MCP Access**.
2. Enter a label (e.g. *"Claude Desktop"*) and click **Generate token**.
3. Copy the token immediately — it is shown once.
4. Tokens can be revoked at any time.

## Setup — Claude Desktop

Edit `~/Library/Application Support/Claude/claude_desktop_config.json`:

```jsonc
{
  "mcpServers": {
    "fillai": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp"],
      "env": { "FILLAI_TOKEN": "fai_live_…" }
    }
  }
}
```

Restart Claude Desktop. The FillAI tools appear in the tool palette.

## Setup — Cursor

Add to `~/.cursor/mcp.json`:

```jsonc
{
  "mcpServers": {
    "fillai": {
      "url": "https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp",
      "headers": { "Authorization": "Bearer fai_live_…" }
    }
  }
}
```

## Tools exposed

| Tool | Description |
|---|---|
| `list_documents` | List documents in the workspace |
| `analyze_document` | Detect fields on a document |
| `fill_document` | Auto-fill detected fields from RAG |
| `search_rag` | Semantic search the workspace knowledge base |
| `add_rag_source` | Add a new RAG source |
| `create_signature_request` | Send a doc for signature |
| `create_and_send_contract` | Generate a contract from a prompt and send it for signature in one call |
| `send_email` | Send a transactional email with a doc attached |
| `push_to_drive` | Push a doc to Google Drive |
| `push_to_notion` | Create a Notion page from a doc |

## Methods

### `tools/list`
Returns the catalogue with JSON-Schema input definitions.

### `tools/call`
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "search_rag",
    "arguments": { "query": "Acme contact email" }
  }
}
```

## Security

- Tokens are hashed (SHA-256) at rest. Only the prefix is stored in plaintext.
- Each token is scoped to one workspace.
- All actions are logged with the token ID.
- Revoking a token invalidates it immediately.
- Same RLS policies apply as in the web app.

## Example — Claude conversation

> **User:** "Fill my Acme NDA template with their CEO's info and send it for signature."
>
> **Claude:**
> 1. `list_documents` → finds `nda_acme_template.pdf`
> 2. `search_rag` → fetches Acme CEO contact
> 3. `analyze_document` → detects fields
> 4. `fill_document` → fills them
> 5. `create_signature_request` → emails the CEO
> 6. *"Done. The NDA was sent to ceo@acme.io and is awaiting signature."*
