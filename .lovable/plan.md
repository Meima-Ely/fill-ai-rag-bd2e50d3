## Plan

The MCP edge function itself is correct — it's deployed at `https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp`. The "HTML response" issue happens when users mistakenly point n8n / Claude / Cursor at the app URL (e.g. `https://fill-ai-rag.lovable.app/mcp`), which hits the SPA and returns `index.html`.

Fix: surface the correct endpoint URL prominently in the Workspace → MCP Access card so users copy the right one.

### Changes

**`src/pages/Workspace.tsx`** — In the MCP Access card, add a read-only "Endpoint URL" field above the token generator:

- Label: `Endpoint URL`
- Value: `https://fohulvlhlsqbszmyczit.supabase.co/functions/v1/mcp` (read-only `<Input>`, monospaced)
- Copy button (reuse existing `Copy` icon + `navigator.clipboard.writeText` + `toast.success("Copied")` pattern already used for the API key)
- Helper text below: *"Use this URL in n8n, Claude Desktop, Cursor, or any MCP client. Do NOT use your app domain — that returns the web UI, not JSON-RPC."*

No changes to the edge function — it already lives at the correct path. No DB or backend changes.

### Notes
- URL is hardcoded (matches the value in `docs/MCP.md`); no need to derive from env since `VITE_SUPABASE_URL` would require string interpolation and the project ref is stable.
- No new dependencies.