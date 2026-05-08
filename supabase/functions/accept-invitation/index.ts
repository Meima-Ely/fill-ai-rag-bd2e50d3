import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Non autorisé" }, 401);
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claims } = await userClient.auth.getClaims(token);
    if (!claims?.claims) return json({ error: "Non autorisé" }, 401);
    const userId = claims.claims.sub as string;
    const userEmail = (claims.claims.email as string | undefined)?.toLowerCase();

    const { invitation_token } = await req.json();
    if (!invitation_token) return json({ error: "invitation_token requis" }, 400);

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: inv, error } = await admin
      .from("invitations")
      .select("*")
      .eq("token", invitation_token)
      .maybeSingle();
    if (error || !inv) return json({ error: "Invitation introuvable" }, 404);
    if (inv.status !== "pending") return json({ error: `Invitation \${inv.status}` }, 400);
    if (new Date(inv.expires_at).getTime() < Date.now()) {
      await admin.from("invitations").update({ status: "expired" }).eq("id", inv.id);
      return json({ error: "Invitation expirée" }, 400);
    }
    if (userEmail && userEmail !== inv.email.toLowerCase()) {
      return json({ error: 'L'e-mail de l'invitation ne correspond pas à ton compte" }, 403);
    }

    await admin.from("workspace_members").upsert(
      { workspace_id: inv.workspace_id, user_id: userId, role: inv.role },
      { onConflict: "workspace_id,user_id" }
    );
    await admin.from("invitations").update({ status: "accepted" }).eq("id", inv.id);

    return json({ ok: true, workspace_id: inv.workspace_id });
  } catch (e: any) {
    return json({ error: e?.message || String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
