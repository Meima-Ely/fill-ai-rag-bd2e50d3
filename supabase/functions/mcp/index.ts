// FillAI MCP Server (Streamable HTTP, mcp-lite + Hono)
// Endpoint: /functions/v1/mcp
// Auth: Bearer <Supabase JWT> OR Bearer <fai_... MCP token>
import { Hono } from "hono";
import { McpServer, StreamableHttpTransport } from "mcp-lite";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Resolve auth -> { userId, jwt } where jwt is a valid Supabase JWT we can use to invoke functions
async function resolveAuth(authHeader: string | null): Promise<{ userId: string; jwt: string } | null> {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  if (token.startsWith("fai_")) {
    const hash = await sha256(token);
    const { data: row } = await admin
      .from("mcp_tokens")
      .select("user_id, revoked_at")
      .eq("token_hash", hash)
      .maybeSingle();
    if (!row || row.revoked_at) return null;
    // Mint a short-lived session for that user via admin API
    const { data: link, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: "noop@example.com",
    }).catch(() => ({ data: null, error: true }));
    // Fallback: we can't mint a JWT without service-role-signed flow; instead use service role for downstream invocations
    // by impersonating user_id via custom header is not supported. We'll call edge functions with the service role key,
    // and pass the user_id in the body where needed.
    await admin.from("mcp_tokens").update({ last_used_at: new Date().toISOString() }).eq("token_hash", hash);
    return { userId: row.user_id, jwt: SUPABASE_SERVICE_ROLE_KEY };
  }

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return { userId: data.user.id, jwt: token };
}

async function invokeFn(name: string, jwt: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${jwt}`,
      "apikey": SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) }; }
  catch { return { ok: res.ok, status: res.status, data: text }; }
}

function buildServer(ctx: { userId: string; jwt: string }) {
  const server = new McpServer({ name: "fillai-mcp", version: "1.0.0" });
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  server.tool({
    name: "list_documents",
    description: "List documents owned by the authenticated user",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", description: "Max results (default 20)" } },
    },
    handler: async ({ limit }: { limit?: number }) => {
      const { data, error } = await admin
        .from("documents")
        .select("id,name,status,fields_total,fields_filled,created_at")
        .eq("user_id", ctx.userId)
        .order("created_at", { ascending: false })
        .limit(Math.min(limit ?? 20, 100));
      if (error) return { content: [{ type: "text", text: `Error: ${error.message}` }] };
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    },
  });

  server.tool({
    name: "analyze_document",
    description: "Detect fillable fields in a previously uploaded document",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string" } },
      required: ["document_id"],
    },
    handler: async (args: { document_id: string }) => {
      const r = await invokeFn("analyze-document", ctx.jwt, args);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool({
    name: "fill_document",
    description: "Auto-fill a document's fields using user profile + RAG memory",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string" } },
      required: ["document_id"],
    },
    handler: async (args: { document_id: string }) => {
      const r = await invokeFn("fill-document", ctx.jwt, args);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool({
    name: "search_rag",
    description: "Search the user's RAG memory (sources, prior documents)",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
      required: ["query"],
    },
    handler: async (args: { query: string; limit?: number }) => {
      const r = await invokeFn("search-rag", ctx.jwt, args);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool({
    name: "create_signature_request",
    description: "Send a signature request to a recipient for a document",
    inputSchema: {
      type: "object",
      properties: {
        document_id: { type: "string" },
        signer_name: { type: "string" },
        signer_email: { type: "string" },
        message: { type: "string" },
      },
      required: ["document_id", "signer_name", "signer_email"],
    },
    handler: async (args: Record<string, unknown>) => {
      const r = await invokeFn("create-signature-request", ctx.jwt, args);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool({
    name: "send_email",
    description: "Send an email through the user's configured provider",
    inputSchema: {
      type: "object",
      properties: {
        to: { type: "string" },
        subject: { type: "string" },
        body: { type: "string" },
        document_id: { type: "string" },
      },
      required: ["to", "subject", "body"],
    },
    handler: async (args: Record<string, unknown>) => {
      const r = await invokeFn("send-email", ctx.jwt, args);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  return server;
}

const app = new Hono();

app.options("/*", (c) => new Response(null, { headers: corsHeaders }));

app.all("/*", async (c) => {
  const auth = await resolveAuth(c.req.header("Authorization") ?? null);
  if (!auth) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const server = buildServer(auth);
  const transport = new StreamableHttpTransport();
  const res = await transport.handleRequest(c.req.raw, server);
  // Merge CORS headers
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
});

Deno.serve(app.fetch);
