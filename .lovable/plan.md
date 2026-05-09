## Goal

Expose a single MCP tool `create_and_send_contract` so n8n agents (gpt-4o-mini via OpenRouter) can generate a contract and send it for signature in one call, instead of orchestrating two tools.

## Changes

### 1. `supabase/functions/generate-template/index.ts`
Switch auth to the shared `resolveCallerUser` helper so it accepts the service-role + `x-internal-user-id` path used by the `mcp` function (currently it only accepts a user JWT, which breaks `fai_…` MCP tokens).

- Replace the manual `Authorization` / `supabase.auth.getUser()` block with:
  ```ts
  const { resolveCallerUser } = await import("../_shared/auth.ts");
  const auth = await resolveCallerUser(req, corsHeaders);
  if (!auth.ok) return auth.response;
  const userId = auth.userId;
  ```
- Add `x-internal-user-id` to the function's CORS `Access-Control-Allow-Headers`.
- No behavior change for normal user-JWT callers.

### 2. `supabase/config.toml`
No change needed — `generate-template` keeps `verify_jwt` default; auth is still validated in code.

### 3. `supabase/functions/mcp/index.ts`
Register a new tool inside `buildServer`:

```ts
server.tool("create_and_send_contract", {
  description:
    "Generate a contract from a prompt and immediately send it for e-signature. Returns the public sign URL.",
  inputSchema: {
    type: "object",
    properties: {
      template_type: { type: "string", description: "e.g. 'contract', 'nda', 'quote'" },
      prompt:        { type: "string", description: "Natural-language description of the contract" },
      signer_name:   { type: "string" },
      signer_email:  { type: "string" },
      message:       { type: "string", description: "Optional message to the signer" },
    },
    required: ["template_type", "prompt", "signer_name", "signer_email"],
  },
  handler: async (args) => {
    // 1. Generate the document
    const gen = await invokeFn("generate-template", ctx.jwt, {
      template_type: args.template_type,
      prompt: args.prompt,
    }, ctx.userId);
    if (!gen.ok || !gen.data?.document_id) {
      return { content: [{ type: "text", text: JSON.stringify({ error: "generate-template failed", details: gen.data }) }] };
    }
    const documentId = gen.data.document_id;

    // 2. Create the signature request
    const sig = await invokeFn("create-signature-request", ctx.jwt, {
      document_id: documentId,
      signer_name: args.signer_name,
      signer_email: args.signer_email,
      message: args.message,
    }, ctx.userId);
    if (!sig.ok || !sig.data?.sign_url) {
      return { content: [{ type: "text", text: JSON.stringify({ error: "create-signature-request failed", document_id: documentId, details: sig.data }) }] };
    }

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          ok: true,
          document_id: documentId,
          title: gen.data.title,
          sign_url: sig.data.sign_url,
          signer_email: args.signer_email,
        }, null, 2),
      }],
    };
  },
});
```

### 4. Docs
- `docs/MCP.md`: add `create_and_send_contract` to the tools table.
- `src/pages/McpDocs.tsx`: add a row to the `TOOLS` array.

## Out of scope
- No changes to `create-signature-request`, RLS, DB schema, or the n8n workflow itself.
- No changes to the Pro entitlement gate — `create-signature-request` still enforces it, so non-Pro users will get the existing 402 surfaced as a tool error.

## Verification
1. Deploy `mcp` and `generate-template`.
2. From n8n, call `tools/list` → confirm `create_and_send_contract` appears.
3. Call it with a sample payload → confirm response contains `sign_url` and the signer receives the email.
