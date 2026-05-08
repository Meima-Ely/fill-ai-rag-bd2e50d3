import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const RESEND_GATEWAY = "https://connector-gateway.lovable.dev/resend";
const GMAIL_GATEWAY = "https://connector-gateway.lovable.dev/google_mail/gmail/v1";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return new Response(JSON.stringify({ error: "Non autorisé" }), { status: 401, headers: corsHeaders });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace("Bearer ", "");
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) return new Response(JSON.stringify({ error: "Non autorisé" }), { status: 401, headers: corsHeaders });

    const { to, subject, html, text, provider = "resend", from_name, attachment } = await req.json();
    if (!to || !subject || !html) {
      return new Response(JSON.stringify({ error: "Champs obligatoires manquants" }), { status: 400, headers: corsHeaders });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;
    const recipients = Array.isArray(to) ? to : [to];

    let attachmentBytes: Uint8Array | null = null;
    let attachmentName = attachment?.name || "document.pdf";
    if (attachment?.path) {
      const { data } = await supabase.storage.from("documents").download(attachment.path);
      if (data) attachmentBytes = new Uint8Array(await data.arrayBuffer());
    }

    if (provider === "gmail") {
      const GMAIL_KEY = Deno.env.get("GOOGLE_MAIL_API_KEY");
      if (!GMAIL_KEY) {
        return new Response(JSON.stringify({ error: "Gmail n'est pas connecté" }), { status: 400, headers: corsHeaders });
      }
      const raw = buildMimeMessage({ to: recipients, subject, html, attachmentBytes, attachmentName });
      const r = await fetch(`${GMAIL_GATEWAY}/users/me/messages/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "X-Connection-Api-Key": GMAIL_KEY,
        },
        body: JSON.stringify({ raw }),
      });
      const data = await r.json();
      if (!r.ok) return new Response(JSON.stringify({ error: data }), { status: r.status, headers: corsHeaders });
      return new Response(JSON.stringify({ ok: true, provider: "gmail", id: data.id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Resend
    const RESEND_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_KEY) return new Response(JSON.stringify({ error: "Resend n'est pas configuré" }), { status: 400, headers: corsHeaders });
    const payload: any = {
      from: `${from_name || "FillAI"} <onboarding@resend.dev>`,
      to: recipients,
      subject,
      html,
      text: text || undefined,
    };
    if (attachmentBytes) {
      payload.attachments = [{ filename: attachmentName, content: base64Encode(attachmentBytes) }];
    }
    const r = await fetch(`${RESEND_GATEWAY}/emails`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": RESEND_KEY,
      },
      body: JSON.stringify(payload),
    });
    const data = await r.json();
    if (!r.ok) return new Response(JSON.stringify({ error: data }), { status: r.status, headers: corsHeaders });
    return new Response(JSON.stringify({ ok: true, provider: "resend", id: data.id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || String(e) }), { status: 500, headers: corsHeaders });
  }
});

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function buildMimeMessage(opts: { to: string[]; subject: string; html: string; attachmentBytes: Uint8Array | null; attachmentName: string }) {
  const boundary = "==FILLAI_BOUNDARY==";
  const headers = [
    `To: ${opts.to.join(", ")}`,
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  ];
  const parts: string[] = [];
  parts.push(`--${boundary}\r\nContent-Type: text/html; charset="UTF-8"\r\n\r\n${opts.html}`);
  if (opts.attachmentBytes) {
    const b64 = base64Encode(opts.attachmentBytes).replace(/(.{76})/g, "$1\r\n");
    parts.push(
      `--${boundary}\r\nContent-Type: application/pdf; name="${opts.attachmentName}"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename="${opts.attachmentName}"\r\n\r\n${b64}`
    );
  }
  const message = headers.join("\r\n") + "\r\n\r\n" + parts.join("\r\n") + `\r\n--${boundary}--`;
  return btoa(unescape(encodeURIComponent(message))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
