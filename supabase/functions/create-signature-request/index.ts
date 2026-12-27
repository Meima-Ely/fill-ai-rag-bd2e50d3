import { appUrl, emailConfigured, fromAddress, resendFetch } from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { brandedEmail, capitalize, companyOf, esc, loadBrand } from "../_shared/brand-email.ts";
import { hasArabic } from "../_shared/arabic.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-user-id",
};

// Sender for Resend. To send from your own domain, verify it in Resend
// (do NOT use notify.startupforge.fr — that subdomain is delegated to Lovable's
// nameservers and Resend cannot verify DNS there). Use a different host such as
// send.startupforge.fr or the root startupforge.fr. Until your domain is verified
// in Resend, the default `onboarding@resend.dev` address works for testing.

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { resolveCallerUser } = await import("../_shared/auth.ts");
    const auth = await resolveCallerUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const userId = auth.userId;
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const user = { id: userId } as { id: string };

    // Pro-only feature
    const { requirePro } = await import("../_shared/entitlements.ts");
    const proGate = await requirePro(user.id, "sandbox");
    if (proGate) return proGate;

    const body = await req.json();
    const { document_id, signer_name, signer_email, message, skip_autofill } = body ?? {};
    if (!document_id || !signer_name || !signer_email) {
      return new Response(JSON.stringify({ error: "Champs manquants" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: doc } = await supabase
      .from("documents").select("id, name, user_id, fields_total, fields_filled")
      .eq("id", document_id).eq("user_id", user.id).single();
    if (!doc) {
      return new Response(JSON.stringify({ error: "Document introuvable" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Best-effort: auto-fill the document before sending so the signer
    // receives a pre-filled PDF rather than an empty form.
    let fillWarning: string | null = null;
    // skip_autofill : document généré pour que le destinataire remplisse lui-même ses champs
    const needsFill = skip_autofill !== true &&
      (doc.fields_total ?? 0) > 0 && (doc.fields_filled ?? 0) < (doc.fields_total ?? 0);
    if (needsFill) {
      try {
        const fillRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/fill-document`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            "apikey": Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
            "x-internal-user-id": user.id,
          },
          body: JSON.stringify({ document_id }),
        });
        if (!fillRes.ok) {
          const txt = await fillRes.text();
          fillWarning = `fill-document ${fillRes.status}: ${txt.slice(0, 200)}`;
          console.warn(`[create-signature-request] ${fillWarning}`);
        }
      } catch (e) {
        fillWarning = e instanceof Error ? e.message : String(e);
        console.warn(`[create-signature-request] fill-document failed: ${fillWarning}`);
      }
    }

    const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

    const { data: req_row, error: insErr } = await supabase
      .from("signature_requests")
      .insert({
        document_id, owner_id: user.id, signer_name, signer_email,
        message: message ?? null, token, status: "pending",
      })
      .select().single();
    if (insErr) throw insErr;

    const APP_URL = appUrl();
    const signUrl = `${APP_URL}/sign/${token}`;

    console.log(`[create-signature-request] Recipient: ${signer_email}`);
    console.log(`[create-signature-request] Sign URL: ${signUrl}`);
    console.log(`[create-signature-request] Document: ${doc.name} (id: ${doc.id})`);

    let emailWarning: string | null = null;
    let emailLogId: string | null = null;
    let resendMessageId: string | null = null;

    try {
      if (!emailConfigured()) throw new Error("RESEND_API_KEY is not configured");

      const brand = await loadBrand(supabase, user.id);
      const companyName = companyOf(brand);
      const prenom = capitalize(signer_name) || "Madame, Monsieur";
      const ar = hasArabic(doc.name) || hasArabic(message);
      const { html, text } = ar ? brandedEmail(brand, {
        lang: "ar",
        preheader: `${companyName} تدعوك لتوقيع «${doc.name}» — دقيقتان تقريبًا.`,
        title: `مرحبًا ${capitalize(signer_name) || ""}،`.replace(/ ،$/, "،"),
        intro: `أرسلت لك <strong>${esc(companyName)}</strong> مستندًا للتوقيع الإلكتروني. تتم العملية كاملة عبر الإنترنت، من الكمبيوتر أو الجوال.`,
        docName: doc.name,
        docSubtitle: `مرسل من ${companyName} · دقيقتان تقريبًا`,
        message: message ?? null,
        steps: [
          "اقرأ المستند",
          "أكمل بياناتك الشخصية",
          "ارسم توقيعك — يُضاف ختم المؤسسة تلقائيًا",
        ],
        buttonLabel: "مراجعة المستند وتوقيعه",
        buttonUrl: signUrl,
        showLinkFallback: true,
        note: "🔒 هذا الرابط شخصي وآمن، يُرجى عدم مشاركته.",
      }) : brandedEmail(brand, {
        preheader: `${companyName} vous invite à signer « ${doc.name} » — environ 2 minutes.`,
        title: `Bonjour ${prenom},`,
        intro: `<strong>${esc(companyName)}</strong> vous a envoyé un document à signer électroniquement. Tout se fait en ligne, depuis votre ordinateur ou votre téléphone.`,
        docName: doc.name,
        docSubtitle: `Envoyé par ${companyName} · environ 2 minutes`,
        message: message ?? null,
        steps: [
          "Lisez le document",
          "Complétez vos informations personnelles",
          "Dessinez votre signature — le cachet de l'entreprise est ajouté automatiquement",
        ],
        buttonLabel: "Consulter et signer",
        buttonUrl: signUrl,
        showLinkFallback: true,
        note: "🔒 Ce lien est personnel et sécurisé. Merci de ne pas le transférer.",
      });
      const subject = ar ? `✍️ ${doc.name} — مستند بانتظار توقيعك` : `✍️ ${doc.name} — document à signer`;

      const resp = await resendFetch("/emails", {
        from: fromAddress(companyName),
        to: [signer_email],
        subject,
        html,
        text,
      });
      const respText = await resp.text();
      if (!resp.ok) {
        console.error(`[create-signature-request] Resend ${resp.status}: ${respText}`);
        throw new Error(`Resend ${resp.status}: ${respText}`);
      }
      let parsed: any = null;
      try { parsed = JSON.parse(respText); } catch { /* ignore */ }
      resendMessageId = parsed?.id ?? null;
      console.log(`[create-signature-request] Resend message id: ${resendMessageId}`);

      // Mirror to email_send_log so existing tracking UI stays consistent.
      const { data: logRow } = await supabase
        .from("email_send_log")
        .insert({
          message_id: resendMessageId ?? crypto.randomUUID(),
          template_name: "signature-request",
          recipient_email: signer_email,
          status: "sent",
        })
        .select("id")
        .maybeSingle();
      if (logRow) emailLogId = logRow.id;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[create-signature-request] Email send failed:", msg);
      emailWarning = msg;
      await supabase.from("email_send_log").insert({
        message_id: crypto.randomUUID(),
        template_name: "signature-request",
        recipient_email: signer_email,
        status: "failed",
        error_message: msg,
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        request: req_row,
        sign_url: signUrl,
        email_log_id: emailLogId,
        resend_message_id: resendMessageId,
        email_warning: emailWarning,
        fill_warning: fillWarning,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
