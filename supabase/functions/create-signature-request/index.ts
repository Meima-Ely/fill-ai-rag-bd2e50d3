import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

async function sendEmail(to: string, subject: string, html: string) {
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!LOVABLE_API_KEY || !RESEND_API_KEY) {
    console.warn("Email skipped: missing Resend credentials");
    return { skipped: true };
  }
  const res = await fetch(`${GATEWAY_URL}/emails`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": RESEND_API_KEY,
    },
    body: JSON.stringify({
      from: "FillAI <onboarding@resend.dev>",
      to: [to],
      subject,
      html,
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Resend failed [${res.status}]: ${txt}`);
  }
  return await res.json();
}

function buildEmail(opts: {
  signerName: string; senderName: string; documentName: string;
  message?: string; signUrl: string;
}) {
  return `
  <div style="font-family:'DM Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0F1A23;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="display:inline-block;background:#0070e8;color:#fff;font-weight:700;padding:8px 16px;border-radius:8px;">FillAI</div>
    </div>
    <h2 style="font-size:20px;margin:0 0 12px;">Hi ${opts.signerName},</h2>
    <p style="font-size:14px;line-height:1.6;color:#475569;">
      ${opts.senderName} has requested your signature on
      <strong>${opts.documentName}</strong>.
    </p>
    ${opts.message ? `<blockquote style="border-left:3px solid #0070e8;padding:8px 12px;margin:16px 0;background:#f1f5f9;font-size:13px;color:#334155;">${opts.message}</blockquote>` : ""}
    <div style="text-align:center;margin:28px 0;">
      <a href="${opts.signUrl}" style="background:#0070e8;color:#fff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;display:inline-block;">Review & sign</a>
    </div>
    <p style="font-size:12px;color:#94a3b8;text-align:center;">
      Or paste this link: <br/>
      <span style="color:#0070e8;">${opts.signUrl}</span>
    </p>
  </div>`;
}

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
    const { document_id, signer_name, signer_email, message, app_url } = body ?? {};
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

    const baseUrl = app_url || req.headers.get("origin") || "";
    const signUrl = `${baseUrl}/sign/${token}`;

    const senderEmail = "FillAI <onboarding@resend.dev>";
    console.log(`[create-signature-request] Sending email FROM: ${senderEmail} TO: ${signer_email} (document: ${doc.name})`);

    let emailWarning: string | null = null;
    try {
      const emailResult = await sendEmail(
        signer_email,
        `Signature requested: ${doc.name}`,
        buildEmail({
          signerName: signer_name,
          senderName: user.email ?? "A FillAI user",
          documentName: doc.name,
          message,
          signUrl,
        }),
      );
      console.log("[create-signature-request] Email result:", JSON.stringify(emailResult));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[create-signature-request] Email send failed:", msg);
      emailWarning = msg;
    }

    return new Response(
      JSON.stringify({ ok: true, request: req_row, sign_url: signUrl, email_warning: emailWarning }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
