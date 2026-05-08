import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

    const { api_key, base_id, table_id, fields } = await req.json();
    if (!api_key || !base_id || !table_id || !fields) return j({ error: "Champs obligatoires manquants" }, 400);

    const r = await fetch(`https://api.airtable.com/v0/${base_id}/${encodeURIComponent(table_id)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${api_key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ records: [{ fields }] }),
    });
    const data = await r.json();
    if (!r.ok) return j({ error: data }, r.status);
    return j({ ok: true, id: data.records?.[0]?.id });
  } catch (e: any) {
    return j({ error: e?.message || String(e) }, 500);
  }
});
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
