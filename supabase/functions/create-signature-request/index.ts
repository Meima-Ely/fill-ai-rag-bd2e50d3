import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import * as React from "npm:react@18.3.1";
import { renderAsync } from "npm:@react-email/components@0.0.22";
import { template as signatureRequestTemplate } from "../_shared/transactional-email-templates/signature-request.tsx";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-user-id",
};

// Sender for Resend. To send from your own domain, verify it in Resend
// (do NOT use notify.startupforge.fr — that subdomain is delegated to Lovable's
// nameservers and Resend cannot verify DNS there). Use a different host such as
// send.startupforge.fr or the root startupforge.fr. Until your domain is verified
// in Resend, the default `onboarding@resend.dev` address works for testing.
const RESEND_FROM = "BraindCode <noreply@startupforge.fr>";
const RESEND_GATEWAY = "https://connector-gateway.lovable.dev/resend";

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
    const { document_id, signer_name, signer_email, message } = body ?? {};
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
    const needsFill =
      (doc.fields_total ?? 0) > 0 && (doc.fields_filled ?? 0) < (doc.fields_total ?? 0);
    if (needsFill) {
      try {
        const fillRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/fill-document`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            "apikey": Deno.env.get("SUPABASE_ANON_KEY")!,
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

    const APP_URL = "https://preview--fill-ai-rag.lovable.app";
    const signUrl = `${APP_URL}/sign/${token}`;

    console.log(`[create-signature-request] Recipient: ${signer_email}`);
    console.log(`[create-signature-request] Sign URL: ${signUrl}`);
    console.log(`[create-signature-request] Document: ${doc.name} (id: ${doc.id})`);

    let emailWarning: string | null = null;
    let emailLogId: string | null = null;
    let resendMessageId: string | null = null;

    try {
      const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
      const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
      if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");
      if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not configured");

      const { data: ws } = await supabase
        .from("workspaces")
        .select("brand_config")
        .eq("user_id", user.id)
        .maybeSingle();
      const companyName =
        (ws?.brand_config as any)?.company_name?.trim() || "BraindCode";

      const templateData = {
        signerName: signer_name,
        senderName: companyName,
        documentName: doc.name,
        message: message ?? null,
        signUrl,
      };
      const html = await renderAsync(
        React.createElement(signatureRequestTemplate.component, templateData),
      );
      const text = await renderAsync(
        React.createElement(signatureRequestTemplate.component, templateData),
        { plainText: true },
      );
      const subject = typeof signatureRequestTemplate.subject === "function"
        ? signatureRequestTemplate.subject(templateData)
        : signatureRequestTemplate.subject;

      const resp = await fetch(`${RESEND_GATEWAY}/emails`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "X-Connection-Api-Key": RESEND_API_KEY,
        },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: [signer_email],
          subject,
          html,
          text,
        }),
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
