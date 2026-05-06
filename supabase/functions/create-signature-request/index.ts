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
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: udata } = await userClient.auth.getUser();
    const user = udata.user;
    if (!user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Pro-only feature
    const { requirePro } = await import("../_shared/entitlements.ts");
    const proGate = await requirePro(user.id, "sandbox");
    if (proGate) return proGate;

    const body = await req.json();
    const { document_id, signer_name, signer_email, message } = body ?? {};
    if (!document_id || !signer_name || !signer_email) {
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: doc } = await supabase
      .from("documents").select("id, name, user_id")
      .eq("id", document_id).eq("user_id", user.id).single();
    if (!doc) {
      return new Response(JSON.stringify({ error: "Document not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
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

    console.log(`[create-signature-request] Recipient email: ${signer_email}`);
    console.log(`[create-signature-request] Sign URL: ${signUrl}`);
    console.log(`[create-signature-request] Document: ${doc.name} (id: ${doc.id})`);

    let emailWarning: string | null = null;
    let emailLogId: string | null = null;
    try {
      // Call send-transactional-email directly via fetch so we can read the
      // actual response body (functions.invoke swallows it on non-2xx).
      const sendUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-transactional-email`;
      const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
      const resp = await fetch(sendUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
        body: JSON.stringify({
          templateName: "signature-request",
          recipientEmail: signer_email,
          idempotencyKey: `sig-request-${req_row.id}`,
          templateData: {
            signerName: signer_name,
            senderName: user.email ?? "A FillAI user",
            documentName: doc.name,
            message: message ?? null,
            signUrl,
          },
        }),
      });
      const respText = await resp.text();
      if (!resp.ok) {
        console.error(`[create-signature-request] send-transactional-email ${resp.status}: ${respText}`);
        throw new Error(`send-transactional-email ${resp.status}: ${respText}`);
      }
      console.log("[create-signature-request] Email enqueued:", respText);

      // Look up the email_send_log row by recipient + template (latest)
      const { data: logRow } = await supabase
        .from("email_send_log")
        .select("id, message_id, status")
        .eq("recipient_email", signer_email)
        .eq("template_name", "signature-request")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (logRow) {
        emailLogId = logRow.id;
        console.log(`[create-signature-request] email_send_log id: ${logRow.id} status: ${logRow.status} message_id: ${logRow.message_id}`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[create-signature-request] Email send failed:", msg);
      emailWarning = msg;
    }

    return new Response(
      JSON.stringify({ ok: true, request: req_row, sign_url: signUrl, email_log_id: emailLogId, email_warning: emailWarning }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
