import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), { status: 401, headers: corsHeaders });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), { status: 401, headers: corsHeaders });
    }

    const body = await req.json();
    const { document_fields = [], document_type = "document", brand_config = {}, recipient_name = "" } = body;

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const fieldsList = Array.isArray(document_fields)
      ? document_fields.map((f: any) => `${f.field_name ?? f.label ?? "field"}: ${f.value ?? "(empty)"}`).join("\n")
      : "";

    const companyName = brand_config?.company_name || "our team";
    const prompt = `You are an assistant writing a professional email to accompany a filled ${document_type}.
Recipient: ${recipient_name || "the recipient"}
Sender company: ${companyName}
Document fields:
${fieldsList || "(none)"}

Generate a short, friendly, professional email. Return JSON only:
{ "subject": "...", "body_text": "plain text body (no HTML)", "body_html_inner": "HTML for the email body only — do not include <html> or <body> tags. Use <p>, <strong>, <a> only." }`;

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${LOVABLE_API_KEY}` },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      }),
    });
    if (!aiRes.ok) {
      const t = await aiRes.text();
      return new Response(JSON.stringify({ error: `Erreur IA : ${t}` }), { status: 500, headers: corsHeaders });
    }
    const aiData = await aiRes.json();
    const content = aiData.choices?.[0]?.message?.content ?? "{}";
    let parsed: any = {};
    try { parsed = JSON.parse(content); } catch { parsed = { subject: "Document ready", body_text: content, body_html_inner: `<p>${content}</p>` }; }

    const body_html = renderBrandedHtml(parsed.body_html_inner || `<p>${parsed.body_text || ""}</p>`, brand_config);

    return new Response(
      JSON.stringify({ subject: parsed.subject || "Your document", body_text: parsed.body_text || "", body_html, body_html_inner: parsed.body_html_inner || "" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || String(e) }), { status: 500, headers: corsHeaders });
  }
});

function renderBrandedHtml(inner: string, brand: any): string {
  const primary = brand?.primary_color || "#0070e8";
  const text = brand?.text_color || "#111111";
  const font = brand?.font_family || "Inter, sans-serif";
  const logo = brand?.logo_url || "";
  const company = brand?.company_name || "";
  const address = brand?.address || "";
  const phone = brand?.phone || "";
  const website = brand?.website || "";
  const legal = brand?.legal_mentions || "";
  const socials = brand?.social_links || {};
  const socialLinks = Object.entries(socials)
    .filter(([, v]) => v)
    .map(([k, v]) => `<a href="${v}" style="color:#fff;margin:0 6px;text-decoration:none">${k}</a>`)
    .join("");

  return `<!doctype html><html><body style="margin:0;font-family:${font};color:${text};background:#f4f5f7">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
    <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden">
      <tr><td style="background:${primary};padding:20px;color:#fff" align="left">
        ${logo ? `<img src="${logo}" alt="${company}" style="max-height:40px;vertical-align:middle"/>` : ""}
        <span style="font-weight:600;font-size:18px;margin-left:${logo ? "12px" : "0"};vertical-align:middle">${company}</span>
      </td></tr>
      <tr><td style="padding:24px;color:${text};font-size:14px;line-height:1.6">${inner}</td></tr>
      <tr><td style="background:${primary};padding:16px;color:#fff;font-size:12px" align="center">
        <div>${company}${address ? " • " + address : ""}</div>
        <div>${phone ? phone + " • " : ""}${website ? `<a href="${website}" style="color:#fff">${website}</a>` : ""}</div>
        ${socialLinks ? `<div style="margin-top:8px">${socialLinks}</div>` : ""}
        ${legal ? `<div style="margin-top:8px;opacity:.85">${legal}</div>` : ""}
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
}
