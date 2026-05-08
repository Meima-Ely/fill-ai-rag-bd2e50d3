import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROVIDER_ENV: Record<string, string> = {
  gmail: "GOOGLE_MAIL_API_KEY",
  google_drive: "GOOGLE_DRIVE_API_KEY",
  google_docs: "GOOGLE_DOCS_API_KEY",
  notion: "NOTION_API_KEY",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return j({ error: "Non autorisé" }, 401);
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: claims } = await supa.auth.getClaims(auth.replace("Bearer ", ""));
    if (!claims?.claims) return j({ error: "Non autorisé" }, 401);

    const env: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(PROVIDER_ENV)) env[k] = !!Deno.env.get(v);
    return j({ env });
  } catch (e: any) {
    return j({ error: e?.message || String(e) }, 500);
  }
});
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
