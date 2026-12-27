import { appUrl } from "../_shared/email.ts";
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
    // fai_ tokens are permanent until revoked. Downstream edge functions are
    // invoked with the service-role key + an internal user-id header so they
    // never need a (short-lived) user JWT.
    await admin
      .from("mcp_tokens")
      .update({ last_used_at: new Date().toISOString() })
      .eq("token_hash", hash);
    return { userId: row.user_id, jwt: SUPABASE_SERVICE_ROLE_KEY };
  }

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return { userId: data.user.id, jwt: token };
}

async function invokeFn(name: string, jwt: string, body: unknown, userId?: string) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${jwt}`,
    // Les nouveaux projets Supabase refusent un appel dont l'apikey et l'Authorization
    // contiennent deux clés différentes : en appel interne, on envoie la même clé.
    "apikey": jwt === SUPABASE_SERVICE_ROLE_KEY ? SUPABASE_SERVICE_ROLE_KEY : SUPABASE_ANON_KEY,
  };
  // When invoking with the service-role key (MCP fai_ token path), pass the
  // resolved user id so downstream functions can scope queries to that user.
  if (jwt === SUPABASE_SERVICE_ROLE_KEY && userId) {
    headers["x-internal-user-id"] = userId;
  }
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  try { return { ok: res.ok, status: res.status, data: JSON.parse(text) }; }
  catch { return { ok: res.ok, status: res.status, data: text }; }
}

function buildServer(ctx: { userId: string; jwt: string }) {
  const server = new McpServer({ name: "fillai-mcp", version: "1.0.0" });
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  server.tool("list_documents", {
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

  server.tool("analyze_document", {
    description: "Detect fillable fields in a previously uploaded document",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string" } },
      required: ["document_id"],
    },
    handler: async (args: { document_id: string }) => {
      const r = await invokeFn("analyze-document", ctx.jwt, args, ctx.userId);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool("fill_document", {
    description: "Auto-fill a document's fields using user profile + RAG memory",
    inputSchema: {
      type: "object",
      properties: { document_id: { type: "string" } },
      required: ["document_id"],
    },
    handler: async (args: { document_id: string }) => {
      const r = await invokeFn("fill-document", ctx.jwt, args, ctx.userId);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool("search_rag", {
    description: "Search the user's RAG memory (sources, prior documents)",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
      required: ["query"],
    },
    handler: async (args: { query: string; limit?: number }) => {
      const r = await invokeFn("search-rag", ctx.jwt, args, ctx.userId);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool("create_signature_request", {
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
      const r = await invokeFn("create-signature-request", ctx.jwt, args, ctx.userId);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool("send_email", {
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
      const r = await invokeFn("send-email", ctx.jwt, args, ctx.userId);
      return { content: [{ type: "text", text: JSON.stringify(r.data) }] };
    },
  });

  server.tool("create_and_send_contract", {
    description:
      "Generate a contract from a natural-language prompt and immediately send it for e-signature. Returns the public sign URL. Use this single tool instead of chaining generate-template + create-signature-request.",
    inputSchema: {
      type: "object",
      properties: {
        template_type: { type: "string", description: "e.g. 'contract', 'nda', 'quote'" },
        prompt: { type: "string", description: "Natural-language description of the contract" },
        signer_name: { type: "string" },
        signer_email: { type: "string" },
        message: { type: "string", description: "Optional message to the signer" },
      },
      required: ["template_type", "prompt", "signer_name", "signer_email"],
    },
    handler: async (args: { template_type: string; prompt: string; signer_name: string; signer_email: string; message?: string }) => {
      // Stable idempotency key — retries from the agent resolve to the same document.
      const idemRaw = `${ctx.userId}|${String(args.template_type).toLowerCase()}|${String(args.prompt).trim().toLowerCase()}|${String(args.signer_email).trim().toLowerCase()}`;
      const idempotency_key = await sha256(idemRaw);

      const gen = await invokeFn("generate-template", ctx.jwt, {
        template_type: args.template_type,
        prompt: args.prompt,
        idempotency_key,
      }, ctx.userId);
      const documentId = (gen.data as any)?.document_id;
      if (!gen.ok || !documentId) {
        return { content: [{ type: "text", text: JSON.stringify({ error: "generate-template failed", status: gen.status, details: gen.data }) }] };
      }

      // Dedupe signature request: if a pending one already exists for this
      // (document, signer_email), reuse its sign URL instead of creating + emailing again.
      const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const { data: existingReq } = await admin
        .from("signature_requests")
        .select("token, status")
        .eq("document_id", documentId)
        .eq("signer_email", args.signer_email)
        .in("status", ["pending", "sent"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingReq?.token) {
        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              ok: true,
              document_id: documentId,
              title: (gen.data as any)?.title,
              sign_url: `${appUrl()}/sign/${existingReq.token}`,
              signer_email: args.signer_email,
              idempotent: true,
            }, null, 2),
          }],
        };
      }

      const sig = await invokeFn("create-signature-request", ctx.jwt, {
        document_id: documentId,
        signer_name: args.signer_name,
        signer_email: args.signer_email,
        message: args.message,
        // Le contrat généré doit être rempli par le destinataire, pas pré-rempli
        skip_autofill: true,
      }, ctx.userId);
      const signUrl = (sig.data as any)?.sign_url;
      if (!sig.ok || !signUrl) {
        return { content: [{ type: "text", text: JSON.stringify({ error: "create-signature-request failed", document_id: documentId, status: sig.status, details: sig.data }) }] };
      }

      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            ok: true,
            document_id: documentId,
            title: (gen.data as any)?.title,
            sign_url: signUrl,
            references: (gen.data as any)?.references ?? [],
            signer_email: args.signer_email,
          }, null, 2),
        }],
      };
    },
  });

  return server;
}

const app = new Hono();

app.options("/*", (c) => new Response(null, { headers: corsHeaders }));

app.all("/*", async (c) => {
  const auth = await resolveAuth(c.req.header("Authorization") ?? null);
  if (!auth) {
    return new Response(JSON.stringify({ error: "Non autorisé" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const server = buildServer(auth);
  const transport = new StreamableHttpTransport();
  const httpHandler = transport.bind(server);
  const res = await httpHandler(c.req.raw);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(corsHeaders)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
});

Deno.serve(app.fetch);

