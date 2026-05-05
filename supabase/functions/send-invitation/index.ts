import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_GATEWAY = "https://connector-gateway.lovable.dev/resend";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) return json({ error: "Unauthorized" }, 401);

    const { invitation_id } = await req.json();
    if (!invitation_id) return json({ error: "invitation_id required" }, 400);

    const { data: inv, error } = await supabase
      .from("invitations")
      .select("*, workspaces(name)")
      .eq("id", invitation_id)
      .maybeSingle();
    if (error || !inv) return json({ error: "Invitation not found" }, 404);

    await supabase.from("invitations").update({ last_sent_at: new Date().toISOString() }).eq("id", invitation_id);

    const origin = req.headers.get("origin") || "https://lovable.app";
    const link = `${origin}/invite/${inv.token}`;
    const workspaceName = (inv as any).workspaces?.name || "the workspace";

    const html = `<!doctype html><html><body style="font-family:Inter,sans-serif;background:#f4f5f7;padding:24px">
      <div style="max-width:560px;margin:auto;background:#fff;border-radius:8px;padding:32px">
        <h2 style="margin:0 0 12px">You're invited to join ${workspaceName}</h2>
        <p style="color:#444;line-height:1.6">You have been invited as <strong>${inv.role}</strong>. Click below to accept.</p>
        <p><a href="${link}" style="display:inline-block;background:#0070e8;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;margin-top:8px">Accept invitation</a></p>
        <p style="color:#888;font-size:12px;margin-top:24px">This invitation expires on ${new Date(inv.expires_at).toLocaleDateString()}.</p>
      </div></body></html>`;

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;
    const RESEND_KEY = Deno.env.get("RESEND_API_KEY")!;
    const r = await fetch(`${RESEND_GATEWAY}/emails`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": RESEND_KEY,
      },
      body: JSON.stringify({
        from: `${workspaceName} <onboarding@resend.dev>`,
        to: [inv.email],
        subject: `Invitation to join ${workspaceName}`,
        html,
      }),
    });
    const data = await r.json();
    if (!r.ok) return json({ error: data }, r.status);
    return json({ ok: true, link });
  } catch (e: any) {
    return json({ error: e?.message || String(e) }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
