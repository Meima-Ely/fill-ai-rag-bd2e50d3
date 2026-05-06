import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument } from "https://esm.sh/pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: userData, error: userErr } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Invalid token" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = userData.user.id;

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
      return new Response(JSON.stringify({ error: "document_id required" }), {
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
      return new Response(JSON.stringify({ error: "Document not found" }), {
        status: 404,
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
          const ctor = f.constructor.name;
          let semantic = "text";
          if (ctor === "PDFCheckBox") semantic = "checkbox";
          else if (ctor === "PDFDropdown" || ctor === "PDFOptionList" || ctor === "PDFRadioGroup") semantic = "select";
          else if (ctor === "PDFSignature") semantic = "signature";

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

    // Call Lovable AI gateway with tool calling for structured output
    const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You are analyzing a PDF form. For EACH fillable field you detect:\n\nCRITICAL RULE: The bbox coordinates must point to the INPUT AREA ONLY (the blank space, white box, or underline where the user writes their answer).\nNEVER include the label (like 'Name:', 'Email:', 'Prénom:') in the bbox coordinates.\n\nThe input area is usually:\n- To the RIGHT of the label\n- Below the label\n- A blank white rectangle or underline\n\nThis rule applies to ALL PDF types:\n- Forms with boxes\n- Forms with underlines\n- Scanned documents\n- Any language (French, English, Arabic...)\n\nReturn bbox as exact percentages 0-100:\n  x = left edge of blank input area\n  y = top edge of blank input area\n  w = width of blank input area only\n  h = height of blank input area only\nBe extremely precise - 1% error = visible misalignment.\n\nReturn only fields the user must fill (no static text). Provide a human-readable `field_name` (the label visible near the field). If the user message lists exact AcroForm internal names, return EXACTLY one entry per name and copy it verbatim into `acro_field_name` (do not invent, rename, translate or omit any). Otherwise set `acro_field_name` to null. Estimate confidence between 0 and 1.",
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: acroFields.length > 0
                  ? `Document: ${doc.name}\n\nThis PDF has the following AcroForm fields (internal name → type). Return EXACTLY one entry per name, copy the internal name verbatim into acro_field_name, and locate each field's bbox visually:\n${acroFields.map((a) => `- ${a.name} (${a.type})`).join("\n")}`
                  : `Detect all fillable fields in this document: ${doc.name}. Set acro_field_name to null for every field.`,
              },
              {
                type: "image_url",
                image_url: { url: `data:${doc.mime_type};base64,${base64}` },
              },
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
                  pages: { type: "integer", description: "Total pages in the document" },
                  fields: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        field_name: { type: "string" },
                        acro_field_name: {
                          type: ["string", "null"],
                          description: "Exact internal AcroForm name from the provided list, or null if the PDF has no AcroForm fields.",
                        },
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
        return new Response(JSON.stringify({ error: "Rate limited. Try again shortly." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResp.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Add funds in Settings." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ error: "AI analysis failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const aiJson = await aiResp.json();
    const toolCall = aiJson.choices?.[0]?.message?.tool_calls?.[0];
    const args = toolCall ? JSON.parse(toolCall.function.arguments) : { pages: 1, fields: [] };
    const fields = args.fields ?? [];
    const pages = args.pages ?? 1;

    // Build a set of valid AcroForm names so we never persist hallucinated ones.
    const acroNameSet = new Set(acroFields.map((a) => a.name));

    // Ensure every AcroForm field is present in the output, even if Gemini missed one.
    const seenAcro = new Set<string>();
    const finalFields: any[] = [];
    for (const f of fields) {
      const acro = typeof f.acro_field_name === "string" && acroNameSet.has(f.acro_field_name)
        ? f.acro_field_name
        : null;
      if (acro) seenAcro.add(acro);
      finalFields.push({ ...f, acro_field_name: acro });
    }
    for (const a of acroFields) {
      if (!seenAcro.has(a.name)) {
        finalFields.push({
          field_name: a.name,
          acro_field_name: a.name,
          field_type: a.type,
          page_number: 1,
          confidence: 0.5,
          required: false,
          bbox: null,
        });
      }
    }

    if (finalFields.length > 0) {
      const rows = finalFields.map((f: any) => ({
        document_id,
        user_id: userId,
        field_name: f.field_name,
        acro_field_name: f.acro_field_name ?? null,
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
        fields_total: finalFields.length,
        fields_filled: 0,
      })
      .eq("id", document_id);

    return new Response(JSON.stringify({ success: true, pages, fields_count: finalFields.length }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("analyze-document error:", e);
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
