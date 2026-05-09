// Generate a fillable PDF template from a natural-language prompt using Lovable AI.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const TEMPLATE_TOOL = {
  type: "function",
  function: {
    name: "emit_template",
    description: "Return a structured fillable document template.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" },
        sections: {
          type: "array",
          items: {
            type: "object",
            properties: {
              heading: { type: "string" },
              body: { type: "string" },
            },
            required: ["heading", "body"],
            additionalProperties: false,
          },
        },
        fields: {
          type: "array",
          items: {
            type: "object",
            properties: {
              label: { type: "string" },
              type: { type: "string", enum: ["text", "date", "signature"] },
              placeholder: { type: "string" },
            },
            required: ["label", "type"],
            additionalProperties: false,
          },
        },
      },
      required: ["title", "sections", "fields"],
      additionalProperties: false,
    },
  },
};

async function generateTemplate(templateType: string, prompt: string, details?: Record<string, string>) {
  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) throw new Error("LOVABLE_API_KEY missing");

  const sys = `You design professional, legally-sound business documents. Produce a clear ${templateType} with concise sections and a list of fillable fields the recipient must complete. Do NOT include any signature, "cachet", or stamp fields — those will be appended automatically. Keep field labels short (max 4 words). If the document is an internship/stage contract (convention de stage, contrat de stage, alternance), you MUST include two date fields labeled exactly "Date de début" and "Date de fin".`;
  const userMsg = `Document type: ${templateType}\n\nDescription:\n${prompt}\n\n${
    details ? "Details:\n" + Object.entries(details).map(([k, v]) => `- ${k}: ${v}`).join("\n") : ""
  }`;

  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      messages: [
        { role: "system", content: sys },
        { role: "user", content: userMsg },
      ],
      tools: [TEMPLATE_TOOL],
      tool_choice: { type: "function", function: { name: "emit_template" } },
    }),
  });

  if (res.status === 429) throw new Error("RATE_LIMIT");
  if (res.status === 402) throw new Error("CREDITS_EXHAUSTED");
  if (!res.ok) throw new Error(`AI gateway error ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const call = data.choices?.[0]?.message?.tool_calls?.[0];
  if (!call) throw new Error("AI did not return structured template");
  return JSON.parse(call.function.arguments);
}

interface TemplateData {
  title: string;
  sections: Array<{ heading: string; body: string }>;
  fields: Array<{ label: string; type: "text" | "date" | "signature"; placeholder?: string }>;
}

async function renderPdf(tpl: TemplateData) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();

  const PAGE_W = 612, PAGE_H = 792;
  const MARGIN = 56;
  const MAX_W = PAGE_W - MARGIN * 2;

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const newPageIfNeeded = (need: number) => {
    if (y - need < MARGIN) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
  };

  const wrap = (text: string, fnt: any, size: number, maxW: number) => {
    const lines: string[] = [];
    for (const para of text.split(/\n+/)) {
      const words = para.split(/\s+/);
      let cur = "";
      for (const w of words) {
        const t = cur ? cur + " " + w : w;
        if (fnt.widthOfTextAtSize(t, size) > maxW && cur) {
          lines.push(cur);
          cur = w;
        } else cur = t;
      }
      if (cur) lines.push(cur);
      lines.push("");
    }
    if (lines[lines.length - 1] === "") lines.pop();
    return lines;
  };

  // Title
  newPageIfNeeded(40);
  page.drawText(tpl.title, { x: MARGIN, y, size: 22, font: bold, color: rgb(0, 0, 0) });
  y -= 36;

  // Sections
  for (const s of tpl.sections) {
    newPageIfNeeded(28);
    page.drawText(s.heading, { x: MARGIN, y, size: 13, font: bold, color: rgb(0.1, 0.1, 0.1) });
    y -= 18;
    const lines = wrap(s.body, font, 11, MAX_W);
    for (const line of lines) {
      newPageIfNeeded(16);
      page.drawText(line, { x: MARGIN, y, size: 11, font, color: rgb(0.15, 0.15, 0.15) });
      y -= 15;
    }
    y -= 10;
  }

  // Fields section
  y -= 10;
  newPageIfNeeded(40);
  page.drawText("To be completed", { x: MARGIN, y, size: 14, font: bold, color: rgb(0, 0, 0) });
  y -= 24;

  const fieldMeta: Array<{ name: string; label: string; type: string }> = [];

  tpl.fields.forEach((f, i) => {
    const fieldH = f.type === "signature" ? 50 : 28;
    newPageIfNeeded(fieldH + 22);
    page.drawText(f.label + (f.type === "date" ? " (date)" : f.type === "signature" ? " (signature)" : ""), {
      x: MARGIN, y, size: 10, font: bold, color: rgb(0.3, 0.3, 0.3),
    });
    y -= 14;
    const name = `field_${i}`;
    const tf = form.createTextField(name);
    tf.addToPage(page, {
      x: MARGIN,
      y: y - fieldH + 4,
      width: MAX_W,
      height: fieldH,
      borderWidth: 1,
      borderColor: rgb(0.7, 0.75, 0.85),
      backgroundColor: rgb(0.97, 0.98, 1),
    });
    if (f.placeholder) {
      try { tf.setText(""); } catch (_) {}
    }
    fieldMeta.push({ name, label: f.label, type: f.type });
    y -= fieldH + 12;
  });

  const bytes = await pdf.save();
  return { bytes, fieldMeta };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Non autorisé" }, 401);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: udata, error: uerr } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", ""),
    );
    if (uerr || !udata.user) return json({ error: "Jeton invalide" }, 401);
    const userId = udata.user.id;

    const body = await req.json();
    const { template_type, prompt, details } = body ?? {};
    if (!template_type || !prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
      return json({ error: "template_type et un prompt descriptif sont requis" }, 400);
    }

    // Quota check
    const { data: quota } = await supabase.rpc("check_document_quota", {
      _user_id: userId,
      _env: "sandbox",
    });
    if (quota && (quota as any).allowed === false) {
      return json({ error: "Quota de documents atteint pour ce mois", quota }, 402);
    }

    let tpl: TemplateData;
    try {
      tpl = await generateTemplate(template_type, prompt, details);
    } catch (e) {
      const msg = (e as Error).message;
      if (msg === "RATE_LIMIT") return json({ error: "Limite IA atteinte, réessaie dans un instant." }, 429);
      if (msg === "CREDITS_EXHAUSTED") return json({ error: "Crédits IA épuisés. Ajoute du crédit dans Paramètres → Espace de travail → Utilisation." }, 402);
      throw e;
    }

    // Strip any AI-emitted signature fields and append our two canonical ones
    tpl.fields = (tpl.fields ?? []).filter((f) => f.type !== "signature");

    // Internship/stage contracts must always include start + end date fields
    const isStage = template_type === "contract" &&
      /stage|intern(ship)?|stagiaire|alternance/i.test(`${prompt} ${tpl.title}`);
    if (isStage) {
      const hasStart = tpl.fields.some((f) => /date.*d[ée]but|start.*date/i.test(f.label));
      const hasEnd = tpl.fields.some((f) => /date.*fin|end.*date/i.test(f.label));
      if (!hasStart) tpl.fields.push({ label: "Date de début", type: "date" });
      if (!hasEnd) tpl.fields.push({ label: "Date de fin", type: "date" });
    }

    tpl.fields.push({ label: "Signature Stagiaire", type: "signature" });
    tpl.fields.push({ label: "Cachet Entreprise", type: "signature" });

    const { bytes, fieldMeta } = await renderPdf(tpl);
    console.log("[generate-template] final fields:", fieldMeta.map((f) => `${f.name}=${f.label}(${f.type})`).join(", "));

    const documentId = crypto.randomUUID();
    const filePath = `templates/${userId}/${documentId}.pdf`;
    const { error: upErr } = await supabase.storage
      .from("documents")
      .upload(filePath, bytes, { contentType: "application/pdf", upsert: true });
    if (upErr) return json({ error: "Échec de l\'envoi : " + upErr.message }, 500);

    const { error: docErr } = await supabase.from("documents").insert({
      id: documentId,
      user_id: userId,
      name: tpl.title,
      file_path: filePath,
      mime_type: "application/pdf",
      size_bytes: bytes.byteLength,
      pages: 1,
      status: "ready",
      fields_total: fieldMeta.length,
      fields_filled: 0,
    });
    if (docErr) return json({ error: "Échec de l\'insertion en base : " + docErr.message }, 500);

    if (fieldMeta.length > 0) {
      const rows = fieldMeta.map((f) => ({
        document_id: documentId,
        user_id: userId,
        field_name: f.label,
        acro_field_name: f.name,
        field_type: f.type === "date" ? "date" : f.type === "signature" ? "signature" : "text",
        page_number: 1,
        required: true,
        source: "ai_template",
      }));
      const { error: fErr } = await supabase.from("document_fields").insert(rows);
      if (fErr) console.warn("[generate-template] fields insert warning:", fErr.message);
    }

    await supabase.rpc("increment_document_usage", { _user_id: userId });

    const { data: signed } = await supabase.storage
      .from("documents")
      .createSignedUrl(filePath, 60 * 60);

    return json({
      document_id: documentId,
      file_path: filePath,
      signed_url: signed?.signedUrl ?? null,
      title: tpl.title,
      fields: fieldMeta,
    });
  } catch (err) {
    console.error("[generate-template] error", err);
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
