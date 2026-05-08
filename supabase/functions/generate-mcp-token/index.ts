import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: userData, error: userErr } = await admin.auth.getUser(authHeader.replace("Bearer ", ""));
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Jeton invalide" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const label = (body.label as string)?.slice(0, 80) || "MCP Token";
    const workspaceId = body.workspace_id as string | undefined;
    if (!workspaceId) {
      return new Response(JSON.stringify({ error: "workspace_id requis" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Verify caller is admin/owner of workspace
    const { data: roleOk } = await admin.rpc("has_workspace_role", {
      _workspace_id: workspaceId, _user_id: userId, _roles: ["owner", "admin"],
    });
    if (!roleOk) {
      return new Response(JSON.stringify({ error: "Accès refusé" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Pro-only feature
    const { requirePro } = await import("../_shared/entitlements.ts");
    const proGate = await requirePro(userId, "sandbox");
    if (proGate) return proGate;

    // Generate random token
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const raw = "fai_" + Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
    const hash = await sha256(raw);
    const prefix = raw.slice(0, 10);

    const { data: inserted, error: insErr } = await admin
      .from("mcp_tokens")
      .insert({ workspace_id: workspaceId, user_id: userId, label, token_hash: hash, token_prefix: prefix })
      .select("id, label, token_prefix, created_at")
      .single();
    if (insErr) {
      return new Response(JSON.stringify({ error: insErr.message }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ token: raw, ...inserted }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
