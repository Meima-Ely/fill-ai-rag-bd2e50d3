import { appUrl, emailConfigured, fromAddress, resendFetch } from "../_shared/email.ts";
import { brandedEmail, capitalize, companyOf, esc, loadBrand } from "../_shared/brand-email.ts";
// Owner-only — resend signature invitation
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: udata } = await userClient.auth.getUser();
    const user = udata.user;
    if (!user) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { request_id } = await req.json();
    const { data: r } = await supabase
      .from("signature_requests").select("*").eq("id", request_id).eq("owner_id", user.id).single();
    if (!r) {
      return new Response(JSON.stringify({ error: "Introuvable" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: doc } = await supabase.from("documents").select("name").eq("id", r.document_id).single();

    const baseUrl = appUrl();
    const signUrl = `${baseUrl}/sign/${r.token}`;

    if (emailConfigured()) {
      const brand = await loadBrand(supabase, user.id);
      const companyName = companyOf(brand);
      const docName = doc?.name ?? "votre document";
      const { html, text } = brandedEmail(brand, {
        preheader: `Petit rappel : « ${docName} » attend toujours votre signature.`,
        title: `Bonjour ${capitalize(r.signer_name) || "Madame, Monsieur"},`,
        intro: `Petit rappel : <strong>${esc(companyName)}</strong> attend toujours votre signature. Cela ne prend que 2 minutes.`,
        docName,
        docSubtitle: `En attente de votre signature`,
        buttonLabel: "Signer maintenant",
        buttonUrl: signUrl,
        showLinkFallback: true,
        note: "🔒 Ce lien est personnel et sécurisé. Merci de ne pas le transférer.",
      });
      await resendFetch("/emails", {
        from: fromAddress(companyName),
        to: [r.signer_email],
        subject: `⏰ Rappel : ${docName} — signature en attente`,
        html,
        text,
      });
    }

    await supabase.from("signature_requests")
      .update({ last_sent_at: new Date().toISOString() })
      .eq("id", r.id);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
