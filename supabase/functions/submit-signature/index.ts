// Public endpoint — submit signature
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument } from "https://esm.sh/pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

async function sendConfirmation(to: string, name: string, docName: string) {
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!LOVABLE_API_KEY || !RESEND_API_KEY) return;
  const html = `
  <div style="font-family:'DM Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0F1A23;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="display:inline-block;background:#0070e8;color:#fff;font-weight:700;padding:8px 16px;border-radius:8px;">FillAI</div>
    </div>
    <h2>Thanks, ${name}!</h2>
    <p style="font-size:14px;line-height:1.6;color:#475569;">
      Your signature on <strong>${docName}</strong> has been recorded.
    </p>
  </div>`;
  await fetch(`${GATEWAY_URL}/emails`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": RESEND_API_KEY,
    },
    body: JSON.stringify({
      from: "FillAI <noreply@startupforge.fr>",
      to: [to], subject: `Signature confirmed: ${docName}`, html,
    }),
  });
}

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const m = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) throw new Error("Invalid data URL");
  const mime = m[1];
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

async function embedSignatureIntoPdf(
  supabase: any,
  filePath: string,
  signatureDataUrl: string,
  outputPath: string,
): Promise<string | null> {
  const { data: blob, error: dlErr } = await supabase.storage
    .from("documents").download(filePath);
  if (dlErr || !blob) throw dlErr ?? new Error("Failed to download original PDF");
  const pdfBytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = await PDFDocument.load(pdfBytes);

  const { bytes: imgBytes, mime } = dataUrlToBytes(signatureDataUrl);
  const image = mime.includes("jpeg") || mime.includes("jpg")
    ? await pdf.embedJpg(imgBytes)
    : await pdf.embedPng(imgBytes);

  const pages = pdf.getPages();
  const page = pages[pages.length - 1];
  const { width, height } = page.getSize();
  const sigW = 180;
  const sigH = 60;
  page.drawImage(image, {
    x: width - sigW - 40,
    y: 40,
    width: sigW,
    height: sigH,
  });

  const out = await pdf.save();
  const { error: upErr } = await supabase.storage
    .from("documents")
    .upload(outputPath, out, { contentType: "application/pdf", upsert: true });
  if (upErr) throw upErr;

  const { data: signed } = await supabase.storage
    .from("documents").createSignedUrl(outputPath, 86400);
  return signed?.signedUrl ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { token, signature_data } = await req.json();
    if (!token || !signature_data) {
      return new Response(JSON.stringify({ error: "Missing fields" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!signature_data.startsWith("data:image/")) {
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: r } = await supabase
      .from("signature_requests").select("*").eq("token", token).maybeSingle();
    if (!r) {
      return new Response(JSON.stringify({ error: "Not found" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (r.status === "signed") {
      return new Response(JSON.stringify({ error: "Already signed" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (new Date(r.expires_at).getTime() < Date.now()) {
      return new Response(JSON.stringify({ error: "Request expired" }), {
        status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

    const { error: upErr } = await supabase
      .from("signature_requests")
      .update({
        signature_data, status: "signed",
        signed_at: new Date().toISOString(), ip_address: ip,
      })
      .eq("id", r.id);
    if (upErr) throw upErr;

    const { data: doc } = await supabase
      .from("documents").select("name, file_path, mime_type, user_id")
      .eq("id", r.document_id).single();

    let signedPdfUrl: string | null = null;
    if (doc?.file_path && doc.mime_type?.includes("pdf")) {
      try {
        const outPath = `${doc.user_id}/signed/${r.id}.pdf`;
        signedPdfUrl = await embedSignatureIntoPdf(
          supabase, doc.file_path, signature_data, outPath,
        );
        await supabase.from("signature_requests")
          .update({ signed_pdf_path: outPath }).eq("id", r.id);
      } catch (e) {
        console.error("[submit-signature] PDF embed failed:", e);
      }
    }

    try {
      await sendConfirmation(r.signer_email, r.signer_name, doc?.name ?? "your document");
    } catch (e) { console.error("Confirmation email failed", e); }

    return new Response(JSON.stringify({ ok: true, signed_pdf_url: signedPdfUrl }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
