// Public endpoint — fetch signature request by token (and create signed PDF URL)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = new URL(req.url);
    const token = url.searchParams.get("token");
    if (!token) {
      return new Response(JSON.stringify({ error: "Jeton manquant" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: r } = await supabase
      .from("signature_requests")
      .select("id, document_id, signer_name, signer_email, status, message, expires_at, signed_at, signature_data, signed_pdf_path")
      .eq("token", token).maybeSingle();
    if (!r) {
      return new Response(JSON.stringify({ error: "Introuvable" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const expired = new Date(r.expires_at).getTime() < Date.now();
    if (expired && r.status !== "signed") {
      await supabase.from("signature_requests").update({ status: "expired" }).eq("id", r.id);
      r.status = "expired";
    }
    // Mark as viewed if pending
    if (r.status === "pending") {
      await supabase.from("signature_requests").update({ status: "viewed" }).eq("id", r.id);
      r.status = "viewed";
    }

    const { data: doc } = await supabase
      .from("documents").select("name, file_path, mime_type").eq("id", r.document_id).single();

    const { data: fields } = await supabase
      .from("document_fields")
      .select("id, field_name, field_type, required, value, page_number, acro_field_name")
      .eq("document_id", r.document_id)
      .order("page_number", { ascending: true })
      .order("created_at", { ascending: true });

    let signedUrl: string | null = null;
    if (doc?.file_path) {
      const { data: signed } = await supabase.storage
        .from("documents").createSignedUrl(doc.file_path, 86400);
      signedUrl = signed?.signedUrl ?? null;
    }

    let signedPdfUrl: string | null = null;
    if (r.status === "signed" && (r as any).signed_pdf_path) {
      const { data: s } = await supabase.storage
        .from("documents").createSignedUrl((r as any).signed_pdf_path, 86400);
      signedPdfUrl = s?.signedUrl ?? null;
    }

    return new Response(JSON.stringify({
      request: { ...r, signed_pdf_url: signedPdfUrl },
      document: { name: doc?.name, mime_type: doc?.mime_type, signed_url: signedUrl },
      fields: fields ?? [],
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
