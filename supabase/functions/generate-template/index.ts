import { aiFetch } from "../_shared/ai.ts";
// Generate a fillable PDF template from a natural-language prompt using Lovable AI.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-user-id, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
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
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");

  const sys = `You design professional, legally-sound business documents. Produce a clear ${templateType} with concise sections and a list of fillable fields the recipient must complete. Do NOT include any signature, "cachet", or stamp fields — those will be appended automatically. Keep field labels short (max 4 words). Only create fields for information the RECIPIENT must provide about themselves (identity, contact details, role). Never create fields for information already given in the request (dates, durations, amounts, company details): write it directly in the document text. If the document is an internship/stage contract and the request gives no start date, include two date fields labeled exactly "Date de début" and "Date de fin". Do NOT write a parties section ("Entre les soussignés", "Identification des parties"), do NOT write a final signature section ("Fait à…", "Signatures", "Lu et approuvé") and NEVER leave blanks or placeholders (____, ......, [Nom], XX): the parties block with the recipient's identity and the signature block are added automatically. Refer to the recipient only by role (« le Stagiaire », « le Client », « le Prestataire »…). Write in the language of the description.`;
  const userMsg = `Document type: ${templateType}\n\nDescription:\n${prompt}\n\n${
    details ? "Details:\n" + Object.entries(details).map(([k, v]) => `- ${k}: ${v}`).join("\n") : ""
  }`;

  const res = await aiFetch({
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

interface BrandConfig {
  logo_url?: string;
  primary_color?: string;
  company_name?: string;
  address?: string;
  phone?: string;
  website?: string;
  siret?: string;
  legal_mentions?: string;
}

function hexToRgb(hex?: string) {
  const fallback = rgb(0.04, 0.44, 0.91);
  if (!hex) return fallback;
  const m = hex.replace("#", "").match(/^([0-9a-f]{6})$/i);
  if (!m) return fallback;
  const n = parseInt(m[1], 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

async function fetchLogoBytes(
  supabase: ReturnType<typeof createClient>,
  url: string,
): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    // Try Supabase storage first if URL points to brand-assets
    const m = url.match(/\/storage\/v1\/object\/(?:public|sign)\/brand-assets\/([^?#]+)/);
    if (m) {
      const path = decodeURIComponent(m[1]);
      const { data, error } = await supabase.storage.from("brand-assets").download(path);
      if (!error && data) {
        const ab = await data.arrayBuffer();
        const mime = data.type || (path.endsWith(".png") ? "image/png" : "image/jpeg");
        return { bytes: new Uint8Array(ab), mime };
      }
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    const mime = res.headers.get("content-type") || (url.endsWith(".png") ? "image/png" : "image/jpeg");
    const ab = await res.arrayBuffer();
    return { bytes: new Uint8Array(ab), mime };
  } catch (e) {
    console.warn("[generate-template] logo fetch failed:", (e as Error).message);
    return null;
  }
}

async function embedLogo(pdf: PDFDocument, logo: { bytes: Uint8Array; mime: string }): Promise<PDFImage | null> {
  try {
    if (logo.mime.includes("png")) return await pdf.embedPng(logo.bytes);
    return await pdf.embedJpg(logo.bytes);
  } catch (e) {
    console.warn("[generate-template] logo embed failed:", (e as Error).message);
    return null;
  }
}

async function renderPdf(
  tpl: TemplateData,
  brand: BrandConfig,
  supabase: ReturnType<typeof createClient>,
  opts: { role: string; parties: boolean } = { role: "Signataire", parties: false },
) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();

  const PAGE_W = 612, PAGE_H = 792;
  const MARGIN = 56;
  const HEADER_H = 110;
  const FOOTER_H = 56;
  const BODY_TOP = PAGE_H - HEADER_H - 28;
  const BODY_BOTTOM = FOOTER_H + 16;
  const MAX_W = PAGE_W - MARGIN * 2;

  const primary = hexToRgb(brand.primary_color);
  const white = rgb(1, 1, 1);
  const dark = rgb(0.15, 0.15, 0.15);
  const gray = rgb(0.45, 0.45, 0.5);
  const lightGray = rgb(0.65, 0.65, 0.7);

  // Embed logo once (if any)
  let logoImg: PDFImage | null = null;
  let logoDims: { w: number; h: number } | null = null;
  if (brand.logo_url) {
    const logo = await fetchLogoBytes(supabase, brand.logo_url);
    if (logo) {
      logoImg = await embedLogo(pdf, logo);
      if (logoImg) {
        const maxH = 40;
        const scale = maxH / logoImg.height;
        logoDims = { w: logoImg.width * scale, h: maxH };
      }
    }
  }

  const truncate = (text: string, fnt: PDFFont, size: number, maxW: number) => {
    if (fnt.widthOfTextAtSize(text, size) <= maxW) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (fnt.widthOfTextAtSize(text.slice(0, mid) + "…", size) <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo) + "…";
  };

  const drawChrome = (page: PDFPage) => {
    // Header band
    page.drawRectangle({ x: 0, y: PAGE_H - HEADER_H, width: PAGE_W, height: HEADER_H, color: primary });

    const company = brand.company_name || "";
    const addressLine = brand.address || "";
    const topPad = 10;
    let cursorY = PAGE_H - topPad;

    if (logoImg && logoDims) {
      cursorY -= logoDims.h;
      page.drawImage(logoImg, {
        x: (PAGE_W - logoDims.w) / 2,
        y: cursorY,
        width: logoDims.w,
        height: logoDims.h,
      });
      cursorY -= 8;
    }

    if (company) {
      const t = truncate(company, bold, 14, MAX_W);
      const w = bold.widthOfTextAtSize(t, 14);
      cursorY -= 14;
      page.drawText(t, { x: (PAGE_W - w) / 2, y: cursorY, size: 14, font: bold, color: white });
      cursorY -= 4;
    }

    if (addressLine) {
      const t = truncate(addressLine, font, 9, MAX_W);
      const w = font.widthOfTextAtSize(t, 9);
      cursorY -= 11;
      page.drawText(t, { x: (PAGE_W - w) / 2, y: cursorY, size: 9, font, color: white, opacity: 0.85 });
    }

    // Footer
    page.drawRectangle({
      x: MARGIN,
      y: FOOTER_H + 6,
      width: MAX_W,
      height: 0.5,
      color: primary,
    });

    const line1Parts = [brand.company_name, brand.address].filter(Boolean);
    const line2Parts = [
      brand.phone,
      brand.website,
      brand.siret ? `SIRET ${brand.siret}` : null,
    ].filter(Boolean);
    if (line1Parts.length) {
      page.drawText(truncate(line1Parts.join(" • "), font, 9, MAX_W - 80), {
        x: MARGIN, y: FOOTER_H - 8, size: 9, font, color: gray,
      });
    }
    if (line2Parts.length) {
      page.drawText(truncate(line2Parts.join(" • "), font, 9, MAX_W), {
        x: MARGIN, y: FOOTER_H - 21, size: 9, font, color: gray,
      });
    }
    if (brand.legal_mentions) {
      page.drawText(truncate(brand.legal_mentions, font, 8, MAX_W), {
        x: MARGIN, y: FOOTER_H - 33, size: 8, font, color: lightGray,
      });
    }
  };

  let page = pdf.addPage([PAGE_W, PAGE_H]);
  drawChrome(page);
  let y = BODY_TOP;

  const newPageIfNeeded = (need: number) => {
    if (y - need < BODY_BOTTOM) {
      page = pdf.addPage([PAGE_W, PAGE_H]);
      drawChrome(page);
      y = BODY_TOP;
    }
  };

  const wrap = (text: string, fnt: PDFFont, size: number, maxW: number) => {
    const lines: string[] = [];
    for (const para of text.split(/\n+/)) {
      const words = para.split(/[ \t]+/);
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
  for (const line of wrap(tpl.title, bold, 22, MAX_W)) {
    newPageIfNeeded(28);
    page.drawText(line, { x: MARGIN, y, size: 22, font: bold, color: primary });
    y -= 26;
  }
  y += 14;
  page.drawRectangle({ x: MARGIN, y, width: 60, height: 2, color: primary });
  y -= 26;

  const fieldMeta: Array<{ name: string; label: string; type: string }> = [];
  const indexed = tpl.fields.map((f, i) => ({ f, i }));
  const dataFields = indexed.filter((x) => x.f.type !== "signature");
  const sigFields = indexed.filter((x) => x.f.type === "signature");
  const company = brand.company_name?.trim() || "";
  const role = opts.role || "Signataire";
  const faint = rgb(0.78, 0.8, 0.85);

  const paragraph = (text: string, fnt: PDFFont = font, size = 11, color = dark) => {
    for (const line of wrap(text, fnt, size, MAX_W)) {
      newPageIfNeeded(16);
      page.drawText(line, { x: MARGIN, y, size, font: fnt, color });
      y -= 15;
    }
  };

  // Champ « Libellé : ……… » écrit dans la même police que le texte
  const lineField = (label: string, i: number, type: string) => {
    newPageIfNeeded(24);
    const lbl = `${label} :`;
    const x0 = MARGIN + 14;
    page.drawText(lbl, { x: x0, y, size: 11, font: bold, color: dark });
    const fx = x0 + bold.widthOfTextAtSize(lbl, 11) + 6;
    const fw = MARGIN + MAX_W - fx;
    page.drawLine({
      start: { x: fx, y: y - 3 }, end: { x: fx + fw, y: y - 3 },
      thickness: 0.6, color: faint, dashArray: [1.5, 2],
    });
    const name = `field_${i}`;
    const tf = form.createTextField(name);
    tf.addToPage(page, {
      x: fx, y: y - 4, width: fw, height: 16,
      borderWidth: 0, borderColor: undefined, backgroundColor: undefined, textColor: dark,
    });
    try { tf.setFontSize(11); } catch (_) { /* ignore */ }
    fieldMeta.push({ name, label, type });
    y -= 22;
  };

  // Bloc « Entre les soussignés » (ou « Informations du client ») avec les champs à remplir
  if (dataFields.length > 0) {
    newPageIfNeeded(60);
    if (opts.parties) {
      page.drawText("Entre les soussignés", { x: MARGIN, y, size: 13, font: bold, color: primary });
      y -= 20;
      const coord = [brand.address, brand.phone ? `tél. ${brand.phone}` : ""].filter(Boolean).join(", ");
      paragraph(`${company || "L'Entreprise"}${coord ? ", " + coord : ""}, ci-après dénommée «\u00a0l'Entreprise\u00a0»,`);
      y -= 6;
      page.drawText("Et", { x: MARGIN, y, size: 11, font: bold, color: dark });
      y -= 20;
    } else {
      page.drawText(`Informations du ${role.toLowerCase()}`, { x: MARGIN, y, size: 13, font: bold, color: primary });
      y -= 22;
    }
    for (const { f, i } of dataFields) lineField(f.label, i, f.type);
    if (opts.parties) {
      y -= 2;
      paragraph(`ci-après dénommé(e) «\u00a0le\u00a0${role}\u00a0».`);
    }
    y -= 14;
  }

  // Sections
  for (const sct of tpl.sections) {
    newPageIfNeeded(28);
    page.drawText(sct.heading, { x: MARGIN, y, size: 13, font: bold, color: primary });
    y -= 18;
    paragraph(sct.body);
    y -= 10;
  }

  // Bloc signatures : entreprise à gauche (cachet automatique), destinataire à droite
  if (sigFields.length > 0) {
    const BOX_H = 92;
    newPageIfNeeded(40 + 30 + BOX_H + 10);
    y -= 6;
    page.drawText("Signatures", { x: MARGIN, y, size: 13, font: bold, color: primary });
    y -= 16;
    page.drawText("Document signé électroniquement. La date de signature figure dans chaque cadre.", {
      x: MARGIN, y, size: 9, font, color: gray,
    });
    y -= 22;
    const isCompany = (l: string) => /cachet|tampon|stamp|entreprise/i.test(l);
    const ordered = [...sigFields].sort((a, b) => Number(isCompany(b.f.label)) - Number(isCompany(a.f.label)));
    const GAP = 20;
    const colW = (MAX_W - GAP) / 2;
    const top = y;
    ordered.forEach(({ f, i }, k) => {
      const comp = isCompany(f.label);
      const col = ordered.length === 1 ? 1 : k;
      const x = MARGIN + col * (colW + GAP);
      const title = comp ? `Pour ${company || "l'Entreprise"}` : `Le ${role}`;
      const sub = comp ? "Cachet et signature" : "Lu et approuvé";
      page.drawText(truncate(title, bold, 11, colW), { x, y: top, size: 11, font: bold, color: dark });
      page.drawText(sub, { x, y: top - 13, size: 9, font, color: gray });
      const boxY = top - 20 - BOX_H;
      page.drawRectangle({
        x, y: boxY, width: colW, height: BOX_H,
        color: rgb(0.985, 0.988, 0.995), borderColor: faint, borderWidth: 0.8,
      });
      const name = `field_${i}`;
      const tf = form.createTextField(name);
      tf.addToPage(page, {
        x: x + 4, y: boxY + 4, width: colW - 8, height: BOX_H - 8,
        borderWidth: 0, borderColor: undefined, backgroundColor: undefined,
      });
      fieldMeta.push({ name, label: f.label, type: f.type });
    });
    y = top - 20 - BOX_H - 14;
  }

  fieldMeta.sort((a, b) => Number(a.name.slice(6)) - Number(b.name.slice(6)));

  // Page numbers (after all pages exist)
  const pages = pdf.getPages();
  const total = pages.length;
  pages.forEach((p, idx) => {
    const label = `Page ${idx + 1} / ${total}`;
    const w = font.widthOfTextAtSize(label, 9);
    p.drawText(label, {
      x: PAGE_W - MARGIN - w,
      y: FOOTER_H - 8,
      size: 9,
      font,
      color: gray,
    });
  });

  const bytes = await pdf.save();
  return { bytes, fieldMeta };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { resolveCallerUser } = await import("../_shared/auth.ts");
    const auth = await resolveCallerUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const userId = auth.userId;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const body = await req.json();
    const { template_type, prompt, details } = body ?? {};
    if (!template_type || !prompt || typeof prompt !== "string" || prompt.trim().length < 5) {
      return json({ error: "template_type et un prompt descriptif sont requis" }, 400);
    }

    // Idempotency: derive a stable key from inputs (or accept one explicitly).
    // Prevents duplicate documents when the caller (e.g. an n8n agent) retries.
    const sha256Hex = async (s: string) => {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
    };
    const explicitKey: string | undefined =
      (typeof body?.idempotency_key === "string" && body.idempotency_key) ||
      req.headers.get("Idempotency-Key") ||
      undefined;
    const idempotencyKey = explicitKey ?? await sha256Hex(
      `${userId}|${String(template_type).toLowerCase()}|${String(prompt).trim().toLowerCase()}|${
        details ? JSON.stringify(details) : ""
      }`,
    );

    // Short-circuit if a recent (≤10 min) document with this key already exists.
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data: existing } = await supabase
      .from("documents")
      .select("id, name, file_path")
      .eq("user_id", userId)
      .eq("idempotency_key", idempotencyKey)
      .gte("created_at", tenMinAgo)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existing) {
      const { data: signedExisting } = await supabase.storage
        .from("documents")
        .createSignedUrl(existing.file_path, 60 * 60);
      console.log(`[generate-template] idempotent hit -> reusing document ${existing.id}`);
      return json({
        document_id: existing.id,
        file_path: existing.file_path,
        signed_url: signedExisting?.signedUrl ?? null,
        title: existing.name,
        idempotent: true,
      });
    }

    // Quota check
    const { data: quota } = await supabase.rpc("check_document_quota", {
      _user_id: userId,
      _env: "sandbox",
    });
    if (quota && (quota as any).allowed === false) {
      return json({ error: "Quota de documents atteint pour ce mois", quota }, 402);
    }

    // Load brand config (best-effort)
    const { data: ws } = await supabase
      .from("workspaces")
      .select("brand_config")
      .eq("user_id", userId)
      .maybeSingle();
    const brand = ((ws?.brand_config as BrandConfig) ?? {}) as BrandConfig;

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

    // Formulaire standard par type de document : seulement les champs essentiels
    // que le destinataire remplit lui-même avant de signer.
    {
      const t = String(template_type).toLowerCase();
      const stage = t === "contract" &&
        /stage|intern(ship)?|stagiaire|alternance/i.test(`${prompt} ${tpl.title}`);
      type F = { label: string; type: "text" | "date" };
      const FORMULAIRES: Record<string, F[]> = {
        stage: [
          { label: "Nom complet", type: "text" },
          { label: "Date de naissance", type: "date" },
          { label: "Adresse", type: "text" },
          { label: "Téléphone", type: "text" },
          { label: "École / Université", type: "text" },
        ],
        contract: [
          { label: "Nom complet", type: "text" },
          { label: "Adresse", type: "text" },
          { label: "Téléphone", type: "text" },
          { label: "N° pièce d'identité", type: "text" },
        ],
        nda: [
          { label: "Nom complet", type: "text" },
          { label: "Fonction", type: "text" },
          { label: "Entreprise", type: "text" },
        ],
        accord: [
          { label: "Nom du signataire", type: "text" },
          { label: "Fonction", type: "text" },
          { label: "Date", type: "date" },
        ],
      };
      const cle = stage ? "stage"
        : (t === "invoice" || t === "quote" || t === "devis" || t === "facture") ? "accord"
        : (t === "nda") ? "nda"
        : (t === "contract") ? "contract"
        : null;
      if (cle) tpl.fields = [...FORMULAIRES[cle]];
    }

    // Internship/stage contracts must always include start + end date fields
    const isStage = template_type === "contract" &&
      /stage|intern(ship)?|stagiaire|alternance/i.test(`${prompt} ${tpl.title}`);
    // Dates déjà données dans la demande (ex. « à compter de la signature ») : pas de champ à remplir
    const datesInPrompt =
      /(à compter|a compter|à partir|a partir|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)/i
        .test(String(prompt));
    if (isStage && !datesInPrompt) {
      const hasStart = tpl.fields.some((f) => /date.*d[ée]but|start.*date/i.test(f.label));
      const hasEnd = tpl.fields.some((f) => /date.*fin|end.*date/i.test(f.label));
      if (!hasStart) tpl.fields.push({ label: "Date de début", type: "date" });
      if (!hasEnd) tpl.fields.push({ label: "Date de fin", type: "date" });
    }

    // Append context-appropriate signature fields based on template_type
    const signatureLabels: string[] = (() => {
      const t = String(template_type).toLowerCase();
      if (t === "contract" && isStage) return ["Signature Stagiaire", "Cachet Entreprise"];
      // Le destinataire signe ; le cachet de l'entreprise est apposé automatiquement
      if (t === "contract") return ["Signature Client", "Cachet Entreprise"];
      if (t === "nda") return ["Signature Client", "Cachet Entreprise"];
      if (t === "invoice" || t === "quote" || t === "devis" || t === "facture") {
        return ["Signature Client", "Cachet Entreprise"];
      }
      if (t === "letter" || t === "lettre") return ["Signature"];
      return ["Signature", "Cachet"];
    })();
    for (const label of signatureLabels) {
      tpl.fields.push({ label, type: "signature" });
    }

    // Retire les sections « parties » / « signatures » écrites par l'IA (on les ajoute nous-mêmes)
    // et les blancs du type ______ ou ……
    tpl.sections = (tpl.sections ?? [])
      .filter((sct) => !/^\s*(signatures?|entre les soussign|identification des parties|les parties|fait [àa])/i.test(sct.heading ?? ""))
      .map((sct) => ({
        ...sct,
        body: String(sct.body ?? "").replace(/_{3,}|\.{4,}|…{2,}/g, "").replace(/[ \t]{2,}/g, " "),
      }));

    const signerLabel = signatureLabels.find((l) => !/cachet|tampon|stamp/i.test(l)) ?? "Signature";
    const role = signerLabel.replace(/^signature\s*/i, "").trim() || "Signataire";
    const t0 = String(template_type).toLowerCase();
    const parties = t0 === "contract" || t0 === "nda";
    const { bytes, fieldMeta } = await renderPdf(tpl, brand, supabase, { role, parties });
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
      idempotency_key: idempotencyKey,
    });
    if (docErr) {
      // Race: another concurrent request inserted the same idempotency_key first.
      if ((docErr as any).code === "23505") {
        const { data: winner } = await supabase
          .from("documents")
          .select("id, name, file_path")
          .eq("user_id", userId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();
        if (winner) {
          const { data: signedWin } = await supabase.storage
            .from("documents")
            .createSignedUrl(winner.file_path, 60 * 60);
          return json({
            document_id: winner.id,
            file_path: winner.file_path,
            signed_url: signedWin?.signedUrl ?? null,
            title: winner.name,
            idempotent: true,
          });
        }
      }
      return json({ error: "Échec de l\'insertion en base : " + docErr.message }, 500);
    }

    if (fieldMeta.length > 0) {
      const rows = fieldMeta.map((f) => ({
        document_id: documentId,
        user_id: userId,
        field_name: f.label,
        acro_field_name: f.name,
        field_type: f.type === "date" ? "date" : f.type === "signature" ? "signature" : "text",
        page_number: 1,
        required: f.type !== "signature" || /^signature/i.test(f.label),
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
