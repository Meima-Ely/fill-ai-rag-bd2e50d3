## Root cause

Edge function logs show:
```
TypeError: Cannot read properties of undefined (reading 'inputSchema')
    at McpServer.tool (mcp-lite/0.10.0/dist/index.js:726:61)
    at buildServer (mcp/index.ts:85)
```

`mcp-lite@0.10` changed the `tool()` signature. Current code calls:
```ts
server.tool({ name: "list_documents", description, inputSchema, handler })
```
But v0.10 expects:
```ts
server.tool("list_documents", { description, inputSchema, handler })
```
The library reads `arguments[1].inputSchema`, which is `undefined` → 500.

The transport API also changed: `transport.handleRequest(req, server)` → `transport.bind(server)(req)`.

## Fix

**`supabase/functions/mcp/index.ts`**:

1. Convert all 6 `server.tool({ name, ... })` calls to `server.tool(name, { ... })` form (list_documents, analyze_document, fill_document, search_rag, create_signature_request, send_email).
2. Replace transport invocation in the `app.all("/*")` handler:
   ```ts
   const transport = new StreamableHttpTransport();
   const httpHandler = transport.bind(server);
   const res = await httpHandler(c.req.raw);
   ```
3. Keep CORS merge and auth logic unchanged.

No DB, config, or frontend changes needed. After edit, deploy `mcp` and verify with a `tools/list` curl.