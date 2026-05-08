import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const NOTION = "https://connector-gateway.lovable.dev/notion/v1";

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

    const { database_id, properties_map, document } = await req.json();
    // properties_map: { [notion_property_name]: { type, source } } where source is a field_name or static
    if (!database_id || !document) return j({ error: "database_id et document requis" }, 400);

    const LOV = Deno.env.get("LOVABLE_API_KEY")!;
    const KEY = Deno.env.get("NOTION_API_KEY");
    if (!KEY) return j({ error: "Notion n'est pas connecté" }, 400);

    const properties: Record<string, any> = {};
    for (const [name, def] of Object.entries(properties_map || {})) {
      const d: any = def;
      const value = d.source === "__name__" ? document.name : (document.fields?.[d.source] ?? d.value ?? "");
      if (d.type === "title") {
        properties[name] = { title: [{ text: { content: String(value || "") } }] };
      } else if (d.type === "rich_text") {
        properties[name] = { rich_text: [{ text: { content: String(value || "") } }] };
      } else if (d.type === "number") {
        properties[name] = { number: Number(value) || 0 };
      } else if (d.type === "date") {
        properties[name] = { date: { start: value || new Date().toISOString() } };
      } else if (d.type === "url") {
        properties[name] = { url: String(value || "") };
      }
    }

    const r = await fetch(`${NOTION}/pages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOV}`,
        "X-Connection-Api-Key": KEY,
        "Content-Type": "application/json",
        "Notion-Version": "2022-06-28",
      },
      body: JSON.stringify({ parent: { database_id }, properties }),
    });
    const data = await r.json();
    if (!r.ok) return j({ error: data }, r.status);
    return j({ ok: true, page_id: data.id });
  } catch (e: any) {
    return j({ error: e?.message || String(e) }, 500);
  }
});
function j(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
