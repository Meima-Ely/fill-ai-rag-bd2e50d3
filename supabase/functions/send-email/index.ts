import { appUrl, emailConfigured, fromAddress, resendFetch } from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-user-id",
};


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const { resolveCallerUser } = await import("../_shared/auth.ts");
    const auth = await resolveCallerUser(req, corsHeaders);
    if (!auth.ok) return auth.response;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { to, subject, html, text, provider = "resend", from_name, attachment } = await req.json();
    if (!to || !subject || !html) {
      return new Response(JSON.stringify({ error: "Champs obligatoires manquants" }), { status: 400, headers: corsHeaders });
    }

    const recipients = Array.isArray(to) ? to : [to];

    let attachmentBytes: Uint8Array | null = null;
    let attachmentName = attachment?.name || "document.pdf";
    if (attachment?.path) {
      const { data } = await supabase.storage.from("documents").download(attachment.path);
      if (data) attachmentBytes = new Uint8Array(await data.arrayBuffer());
    }

    if (provider === "gmail") {
      // Gmail passait par la passerelle Lovable : désactivé dans la version autonome.
      return new Response(JSON.stringify({ error: "Gmail n'est pas disponible dans cette version : utilise Resend" }), { status: 400, headers: corsHeaders });
    }

    // Resend
    if (!emailConfigured()) return new Response(JSON.stringify({ error: "Resend n'est pas configuré" }), { status: 400, headers: corsHeaders });
    const payload: any = {
      from: fromAddress(from_name || "FillAI"),
      to: recipients,
      subject,
      html,
      text: text || undefined,
    };
    if (attachmentBytes) {
      payload.attachments = [{ filename: attachmentName, content: base64Encode(attachmentBytes) }];
    }
    const r = await resendFetch("/emails", payload);
    const data = await r.json();
    if (!r.ok) {
      const raw = String(data?.message ?? data?.error ?? JSON.stringify(data));
      const msg = /own email address|testing emails|verify a domain/i.test(raw)
        ? "Sans domaine vérifié, Resend n'envoie qu'à l'adresse e-mail de ton compte Resend. Mets ton propre e-mail comme destinataire, ou vérifie ton domaine sur resend.com/domains."
        : /daily|quota|rate limit/i.test(raw)
        ? "Limite d'envoi Resend atteinte (100 e-mails par jour sur le plan gratuit). Réessaie demain."
        : `Resend a refusé l'envoi : ${raw}`;
      return new Response(JSON.stringify({ error: msg }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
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
