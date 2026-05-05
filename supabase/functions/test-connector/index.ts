import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GATEWAY = "https://connector-gateway.lovable.dev";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return j({ error: "Unauthorized" }, 401);
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: claims } = await supa.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return j({ error: "Unauthorized" }, 401);

    const { provider, config } = await req.json();
    const LOV = Deno.env.get("LOVABLE_API_KEY")!;

    let ok = false;
    let detail = "";
    try {
      if (provider === "gmail") {
        const k = Deno.env.get("GOOGLE_MAIL_API_KEY");
        if (!k) throw new Error("Gmail not connected");
        const r = await fetch(`${GATEWAY}/google_mail/gmail/v1/users/me/profile`, {
          headers: { Authorization: `Bearer ${LOV}`, "X-Connection-Api-Key": k },
        });
        ok = r.ok; if (!ok) detail = await r.text();
      } else if (provider === "google_drive") {
        const k = Deno.env.get("GOOGLE_DRIVE_API_KEY");
        if (!k) throw new Error("Drive not connected");
        const r = await fetch(`${GATEWAY}/google_drive/drive/v3/about?fields=user`, {
          headers: { Authorization: `Bearer ${LOV}`, "X-Connection-Api-Key": k },
        });
        ok = r.ok; if (!ok) detail = await r.text();
      } else if (provider === "google_docs") {
        const k = Deno.env.get("GOOGLE_DOCS_API_KEY") || Deno.env.get("GOOGLE_DRIVE_API_KEY");
        if (!k) throw new Error("Google Docs not connected");
        ok = true;
      } else if (provider === "notion") {
        const k = Deno.env.get("NOTION_API_KEY");
        if (!k) throw new Error("Notion not connected");
        const r = await fetch(`${GATEWAY}/notion/v1/users/me`, {
          headers: { Authorization: `Bearer ${LOV}`, "X-Connection-Api-Key": k, "Notion-Version": "2022-06-28" },
        });
        ok = r.ok; if (!ok) detail = await r.text();
      } else if (provider === "slack") {
        const url = config?.webhook_url;
        if (!url) throw new Error("Webhook URL required");
        const r = await fetch(url, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: "✅ FillAI test message — your Slack connector is working." }),
        });
        ok = r.ok; if (!ok) detail = await r.text();
      } else if (provider === "airtable") {
        const k = config?.api_key; const base = config?.base_id;
        if (!k || !base) throw new Error("API key and Base ID required");
        const r = await fetch(`https://api.airtable.com/v0/meta/bases/${base}/tables`, {
          headers: { Authorization: `Bearer ${k}` },
        });
        ok = r.ok; if (!ok) detail = await r.text();
      } else {
        throw new Error("Unknown provider");
      }
    } catch (e: any) {
      detail = e.message; ok = false;
    }
    return j({ ok, detail });
  } catch (e: any) {
    return j({ error: e?.message || String(e) }, 500);
  }
});
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
