import { aiFetch } from "../_shared/ai.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFSignature } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-user-id, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY not configured");

    const { resolveCallerUser } = await import("../_shared/auth.ts");
    const auth = await resolveCallerUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const userId = auth.userId;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Rate limit: 100 req/min general + 10 fills/hour
    const { rateLimit, rateLimitResponse, logAudit } = await import("../_shared/security.ts");
    const apiRl = await rateLimit({ userId, bucket: "api", limit: 100, windowSeconds: 60 });
    if (!apiRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "api", success: false });
      return rateLimitResponse(apiRl.limit);
    }
    const fillRl = await rateLimit({ userId, bucket: "fill", limit: 100, windowSeconds: 3600 });
    if (!fillRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "fill", success: false });
      return rateLimitResponse(fillRl.limit);
    }

    // Quota check (Free=5, Pro=200 documents/month)
    const { checkDocumentQuota, incrementDocumentUsage } = await import("../_shared/entitlements.ts");
    const quota = await checkDocumentQuota(userId, "sandbox");
    if (!quota.allowed) {
      return new Response(JSON.stringify({
        error: "quota_exceeded",
        message: `Monthly limit reached (${quota.used}/${quota.quota}). Upgrade to Pro for 200 documents/month.`,
        plan: quota.plan, used: quota.used, quota: quota.quota,
      }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    await incrementDocumentUsage(userId);

    const { document_id } = await req.json();
    if (!document_id || typeof document_id !== "string") {
      return new Response(JSON.stringify({ error: "document_id requis" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Load document & verify ownership
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .select("*")
      .eq("id", document_id)
      .eq("user_id", userId)
      .single();
    if (docErr || !doc) {
      return new Response(JSON.stringify({ error: "Document introuvable" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Only PDF and images are supported by the analyzer.
    const SUPPORTED = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (!SUPPORTED.includes(doc.mime_type)) {
      const msg = `Unsupported file type: ${doc.mime_type}. Please upload a PDF or image (PNG/JPEG/WebP). Word documents (.docx) are not supported — export as PDF first.`;
      await supabase
        .from("documents")
        .update({ status: "error", error_message: msg })
        .eq("id", document_id);
      return new Response(JSON.stringify({ error: msg }), {
        status: 415,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await supabase.from("documents").update({ status: "analyzing" }).eq("id", document_id);

    // Download file
    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from("documents")
      .download(doc.file_path);
    if (dlErr || !fileBlob) throw new Error("Could not download file: " + dlErr?.message);

    const arrayBuf = await fileBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    let binary = "";
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CHUNK)));
    }
    const base64 = btoa(binary);

    // ----- Read authoritative AcroForm field names AND widget rectangles from the PDF -----
    // Widget rectangles are exact PDF user-space coordinates — far more reliable than
    // any vision-based bbox from Gemini.
    type AcroInfo = {
      name: string;
      type: string;
      page_number: number;
      bbox: { x: number; y: number; w: number; h: number } | null; // percentages 0-100
    };
    const acroFields: AcroInfo[] = [];
    let pdfPageCount = 1;
    if (doc.mime_type === "application/pdf") {
      try {
        const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const pages = pdfDoc.getPages();
        pdfPageCount = pages.length;
        const form = pdfDoc.getForm();
        for (const f of form.getFields()) {
          let semantic = "text";
          if (f instanceof PDFCheckBox) semantic = "checkbox";
          else if (f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup) semantic = "select";
          else if (f instanceof PDFSignature) semantic = "signature";

          // Each field can have multiple widget annotations (one per page placement).
          // We emit one entry per widget so each visible box is filled.
          let widgets: any[] = [];
          try { widgets = (f as any).acroField.getWidgets() ?? []; } catch (_) {}
          if (widgets.length === 0) {
            acroFields.push({ name: f.getName(), type: semantic, page_number: 1, bbox: null });
            continue;
          }
          for (const w of widgets) {
            // Find which page this widget is on.
            let pageIndex = 0;
            try {
              const pageRef = w.P() ?? w.dict?.get?.("P");
              if (pageRef) {
                const idx = pages.findIndex((p) => p.ref === pageRef);
                if (idx >= 0) pageIndex = idx;
              }
            } catch (_) {}
            const page = pages[pageIndex];
            const { width: pw, height: ph } = page.getSize();
            let rect: { x: number; y: number; width: number; height: number } | null = null;
            try { rect = w.getRectangle(); } catch (_) {}
            let bbox: AcroInfo["bbox"] = null;
            if (rect) {
              // pdf-lib origin is bottom-left; our schema stores top-left percentages.
              const xPct = (rect.x / pw) * 100;
              const yTopPct = ((ph - rect.y - rect.height) / ph) * 100;
              const wPct = (rect.width / pw) * 100;
              const hPct = (rect.height / ph) * 100;
              bbox = { x: xPct, y: yTopPct, w: wPct, h: hPct };
            }
            acroFields.push({
              name: f.getName(),
              type: semantic,
              page_number: pageIndex + 1,
              bbox,
            });
          }
        }
      } catch (e) {
        console.warn("[analyze-document] pdf-lib could not read AcroForm:", (e as Error).message);
      }
    }
    console.log("[analyze-document] acro fields with rects:", acroFields);

    // Idempotency: if document_fields already exist (e.g. created by
    // generate-template), don't insert duplicate rows with generic names.
    const { count: existingCount } = await supabase
      .from("document_fields")
      .select("id", { count: "exact", head: true })
      .eq("document_id", document_id);

    if ((existingCount ?? 0) > 0) {
      await supabase
        .from("documents")
        .update({ status: "ready", pages: pdfPageCount })
        .eq("id", document_id);
      return new Response(
        JSON.stringify({
          success: true,
          pages: pdfPageCount,
          fields_count: existingCount,
          source: "existing",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // -----------------------------------------------------------------------------
    // FAST PATH: PDF has AcroForm widgets → skip Gemini entirely.
    // Widget rectangles ARE the ground truth. We just persist them.
    // -----------------------------------------------------------------------------
    if (acroFields.length > 0) {
      const rows = acroFields.map((a) => ({
        document_id,
        user_id: userId,
        field_name: a.name,
        acro_field_name: a.name,
        field_type: a.type,
        page_number: a.page_number,
        confidence: 1,
        required: false,
        bbox: a.bbox,
      }));
      await supabase.from("document_fields").insert(rows);
      await supabase
        .from("documents")
        .update({
          status: "ready",
          pages: pdfPageCount,
          fields_total: rows.length,
          fields_filled: 0,
        })
        .eq("id", document_id);
      return new Response(
        JSON.stringify({ success: true, pages: pdfPageCount, fields_count: rows.length, source: "acroform" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // -----------------------------------------------------------------------------
    // FALLBACK: flat PDF (no widgets) → Gemini vision detection.
    // bbox here is informational only; fill-document will route these to a summary page.
    // -----------------------------------------------------------------------------
    const aiResp = await aiFetch({
      method: "POST",
      headers: {
        Authorization: `Bearer ${GEMINI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You are analyzing a flat (non-interactive) PDF form. Detect every fillable field a user would complete. For each field provide a human-readable label and a rough bbox (percentages 0-100). Return only fields the user must fill — no static text. Set acro_field_name to null for every field.",
          },
          {
            role: "user",
            content: [
              { type: "text", text: `Detect all fillable fields in this document: ${doc.name}.` },
              { type: "image_url", image_url: { url: `data:${doc.mime_type};base64,${base64}` } },
            ],
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "report_fields",
              description: "Report all detected fillable fields in the document.",
              parameters: {
                type: "object",
                properties: {
                  pages: { type: "integer" },
                  fields: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        field_name: { type: "string" },
                        acro_field_name: { type: ["string", "null"] },
                        field_type: {
                          type: "string",
                          enum: ["text","email","phone","date","number","currency","checkbox","signature","select"],
                        },
                        page_number: { type: "integer" },
                        confidence: { type: "number", minimum: 0, maximum: 1 },
                        required: { type: "boolean" },
                        bbox: {
                          type: "object",
                          properties: {
                            x: { type: "number", minimum: 0, maximum: 100 },
                            y: { type: "number", minimum: 0, maximum: 100 },
                            w: { type: "number", minimum: 0, maximum: 100 },
                            h: { type: "number", minimum: 0, maximum: 100 },
                          },
                          required: ["x", "y", "w", "h"],
                          additionalProperties: false,
                        },
                      },
                      required: ["field_name","acro_field_name","field_type","page_number","confidence","required","bbox"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["pages", "fields"],
                additionalProperties: false,
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "report_fields" } },
      }),
    });

    if (!aiResp.ok) {
      const errText = await aiResp.text();
      console.error("AI gateway error", aiResp.status, errText);
      await supabase
        .from("documents")
        .update({ status: "error", error_message: `AI error ${aiResp.status}` })
        .eq("id", document_id);

      if (aiResp.status === 429) {
        return new Response(JSON.stringify({ error: "Trop de requêtes. Réessaie dans un instant." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResp.status === 402) {
        return new Response(
          JSON.stringify({ error: "Crédits IA épuisés. Ajoute du crédit dans les Paramètres." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ error: "Échec de l'analyse IA" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiJson = await aiResp.json();
    const toolCall = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    const args = toolCall ? JSON.parse(toolCall.function.arguments) : { pages: 1, fields: [] };
    const fields = args.fields ?? [];
    const pages = args.pages ?? pdfPageCount;

    if (fields.length > 0) {
      const rows = fields.map((f: any) => ({
        document_id,
        user_id: userId,
        field_name: f.field_name,
        acro_field_name: null,
        field_type: f.field_type,
        page_number: f.page_number ?? 1,
        confidence: f.confidence ?? null,
        required: !!f.required,
        bbox: f.bbox && typeof f.bbox === "object"
          ? { x: Number(f.bbox.x), y: Number(f.bbox.y), w: Number(f.bbox.w), h: Number(f.bbox.h) }
          : null,
      }));
      await supabase.from("document_fields").insert(rows);
    }

    await supabase
      .from("documents")
      .update({
        status: "ready",
        pages,
        fields_total: fields.length,
        fields_filled: 0,
      })
      .eq("id", document_id);

    return new Response(
      JSON.stringify({ success: true, pages, fields_count: fields.length, source: "vision" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("analyze-document error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
