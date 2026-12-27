import { aiFetch } from "../_shared/ai.ts";
import { findReferences, type Reference } from "../_shared/rag.ts";
// Generate a fillable PDF template from a natural-language prompt using Lovable AI.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "npm:pdf-lib@1.17.1";
import { drawRtl, embedArabicFonts, hasArabic, rtlWidth, saudiDates, wrapRtl } from "../_shared/arabic.ts";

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

// Contrat de construction en arabe (عقد مقاولة, ترميم, بناء…)
function isConstructionAr(templateType: string, text: string): boolean {
  return String(templateType).toLowerCase() === "contract" && hasArabic(text) &&
    /مقاول|ترميم|بناء|تشييد|إنشاء|انشاء|تشطيب|أعمال مدنية/.test(text);
}

const CONSTRUCTION_AR = `This is a Saudi construction contract (عقد مقاولة). Follow the structure of the Saudi Ministry of Finance model contracts: the RECIPIENT is «الطرف الأول» («صاحب العمل»), the COMPANY is «الطرف الثاني» («المقاول») — use these roles consistently in every clause. Sections, in this order and with these headings: «تمهيد» (start with «ولما كان الطرف الأول يرغب في…» and «ولما كان عرض المقاول قد اقترن بقبول صاحب العمل»، end with «فقد اتفق الطرفان وهما بكامل الأهلية المعتبرة شرعًا ونظامًا على ما يلي:»), «البند الأول: الغرض من العقد ونطاق الأعمال» (location and a precise list of the works requested), «البند الثاني: وثائق العقد» (this contract, the bill of quantities and specifications, any approved drawings), «البند الثالث: مدة التنفيذ» (in days, in figures and words, from the date of signature and site handover), «البند الرابع: قيمة العقد وطريقة الدفع» (in figures and words, state whether VAT is included; if no schedule is given: three instalments 30% at signature, 40% at 50% completion, 30% at final handover), «البند الخامس: التزامات المقاول» (execution per specifications and the Saudi Building Code, qualified workers, safety, site cleaning, no subcontracting without written consent), «البند السادس: التزامات صاحب العمل» (site handover, permits, payments on time), «البند السابع: غرامة التأخير» (if not given: 0.1% of the contract value per day of delay, capped at 10%), «البند الثامن: الضمان» (if not given: 12 months from final handover, without prejudice to the warranties required by the applicable regulations), «البند التاسع: فسخ العقد» (written notice, breach not remedied within 15 days), «البند العاشر: النظام الواجب التطبيق وتسوية النزاعات» (Saudi regulations, amicable settlement within 30 days, then the competent judicial authority in the Kingdom). Never cite article numbers of laws.`;

async function generateTemplate(
  templateType: string,
  prompt: string,
  details?: Record<string, string>,
  refs: Reference[] = [],
) {
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) throw new Error("GEMINI_API_KEY missing");

  const sys = `You design professional, legally-sound business documents. Produce a clear ${templateType} with concise sections and a list of fillable fields the recipient must complete. Do NOT include any signature, "cachet", or stamp fields — those will be appended automatically. Keep field labels short (max 4 words). Only create fields for information the RECIPIENT must provide about themselves (identity, contact details, role). Never create fields for information already given in the request (dates, durations, amounts, company details): write it directly in the document text. If the document is an internship/stage contract and the request gives no start date, include two date fields labeled exactly "Date de début" and "Date de fin". Do NOT write a parties section ("Entre les soussignés", "Identification des parties"), do NOT write a final signature section ("Fait à…", "Signatures", "Lu et approuvé") and NEVER leave blanks or placeholders (____, ......, [Nom], XX): the parties block with the recipient's identity and the signature block are added automatically. Refer to the recipient only by role (« le Stagiaire », « le Client », « le Prestataire »…). Write in the language of the description. If the description is in Arabic, write EVERYTHING (title, headings, bodies, field labels) in formal Modern Standard Arabic as used in Saudi contracts, with amounts in Saudi riyals (ريال سعودي), refer to the company as « الطرف الأول » and to the recipient as « الطرف الثاني », and number the clauses (البند الأول، البند الثاني…). The FIRST section must have the heading exactly «تمهيد» (a preamble made of «حيث إن…» statements, ending with «فقد اتفق الطرفان وهما بكامل الأهلية المعتبرة شرعًا ونظامًا على ما يلي:»). Do NOT write «بسم الله», the opening «إنه في يوم…», the parties, nor a clause about the number of copies of the contract: they are added automatically.`;
  const sysBase = isConstructionAr(templateType, prompt)
    ? `${sys.replace("refer to the company as « الطرف الأول » and to the recipient as « الطرف الثاني »", "refer to the recipient as « الطرف الأول » (صاحب العمل) and to the company as « الطرف الثاني » (المقاول)")} ${CONSTRUCTION_AR}`
    : sys;
  // Base de connaissances : les modèles et clauses de l'entreprise passent avant tout le reste
  const sysFull = refs.length
    ? `${sysBase} REFERENCE DOCUMENTS from the company's knowledge base are provided below (for example the contract template approved by the company's lawyer). They are the PRIMARY basis: reuse their structure, clause order, clause headings and wording as closely as possible, adapting only the variable data from the description (names, amounts, durations, dates, list of works). Do not add clauses that contradict them and do not drop their clauses. If they differ from the default structure above, follow the reference documents.`
    : sysBase;
  const refBlock = refs.length
    ? "\n\nREFERENCE DOCUMENTS (company knowledge base):\n" +
      refs.map((r, i) => `--- Document ${i + 1}: ${r.name} ---\n${r.text}`).join("\n\n")
    : "";
  const userMsg = `Document type: ${templateType}\n\nDescription:\n${prompt}\n\n${
    details ? "Details:\n" + Object.entries(details).map(([k, v]) => `- ${k}: ${v}`).join("\n") : ""
  }${refBlock}`;

  const res = await aiFetch({
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      messages: [
        { role: "system", content: sysFull },
        { role: "user", content: userMsg },
      ],
      tools: [TEMPLATE_TOOL],
      tool_choice: { type: "function", function: { name: "emit_template" } },
      temperature: 0.2, // même demande -> contrat très proche à chaque fois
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
  opts: { role: string; parties: boolean; rtl?: boolean; construction?: boolean } = { role: "Signataire", parties: false },
) {
  const pdf = await PDFDocument.create();
  const rtl = !!opts.rtl;
  let font: PDFFont;
  let bold: PDFFont;
  if (rtl) {
    const ar = await embedArabicFonts(pdf);
    font = ar.regular;
    bold = ar.bold;
  } else {
    font = await pdf.embedFont(StandardFonts.Helvetica);
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  }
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

  // Textes fixes du document (français / arabe)
  const company = brand.company_name?.trim() || "";
  const role = opts.role || "Signataire";
  const L = rtl
    ? {
      parties: (() => {
        const d = saudiDates();
        const city = (brand.address ?? "").split(/[،,]/)[0].trim();
        const inCity = city && city.split(/\s+/).length <= 3 ? ` بمدينة ${city}` : "";
        return `بعون الله وتوفيقه، إنه في يوم ${d.weekday}${d.hijri ? " " + d.hijri : ""}، الموافق ${d.gregorian}، حُرر هذا العقد${inCity} بين كل من:`;
      })(),
      first: (c: string, coord: string) =>
        `الطرف الأول: ${c || "المؤسسة"}${brand.siret ? "، سجل تجاري رقم " + brand.siret : ""}${coord ? "، " + coord : ""}، ويُشار إليه فيما بعد بـ «الطرف الأول».`,
      second: "الطرف الثاني:",
      secondEnd: "ويُشار إليه فيما بعد بـ «الطرف الثاني».",
      info: "بيانات العميل",
      phone: "هاتف",
      signatures: "التوقيعات",
      signNote: "تم توقيع هذا المستند إلكترونيًا، ويظهر تاريخ التوقيع داخل كل إطار.",
      companyTitle: (c: string) => opts.construction ? `الطرف الثاني (المقاول): ${c || "المؤسسة"}` : `الطرف الأول: ${c || "المؤسسة"}`,
      companySub: "الختم والتوقيع",
      signerTitle: opts.construction ? "الطرف الأول (صاحب العمل)" : "الطرف الثاني",
      ownerFirst: "الطرف الأول (صاحب العمل):",
      ownerEnd: "ويُشار إليه فيما بعد بـ «الطرف الأول» أو «صاحب العمل».",
      contractor: (c: string, coord: string) =>
        `الطرف الثاني (المقاول): ${c || "المؤسسة"}${brand.siret ? "، سجل تجاري رقم " + brand.siret : ""}${coord ? "، " + coord : ""}، ويُشار إليه فيما بعد بـ «الطرف الثاني» أو «المقاول».`,
      signerSub: "قرأت ووافقت",
      page: (i: number, n: number) => `صفحة ${i} من ${n}`,
    }
    : {
      parties: "Entre les soussignés",
      first: (c: string, coord: string) =>
        `${c || "L'Entreprise"}${coord ? ", " + coord : ""}, ci-après dénommée «\u00a0l'Entreprise\u00a0»,`,
      second: "Et",
      secondEnd: `ci-après dénommé(e) «\u00a0le\u00a0${role}\u00a0».`,
      info: `Informations du ${role.toLowerCase()}`,
      phone: "tél.",
      signatures: "Signatures",
      signNote: "Document signé électroniquement. La date de signature figure dans chaque cadre.",
      ownerFirst: "", ownerEnd: "", contractor: (_c: string, _coord: string) => "",
      companyTitle: (c: string) => `Pour ${c || "l'Entreprise"}`,
      companySub: "Cachet et signature",
      signerTitle: `Le ${role}`,
      signerSub: "Lu et approuvé",
      page: (i: number, n: number) => `Page ${i} / ${n}`,
    };

  // Outils de dessin valables dans les deux sens d'écriture
  const W = (t: string, f: PDFFont, size: number) => (rtl ? rtlWidth(t, f, size) : f.widthOfTextAtSize(t, size));
  /** x = bord gauche réel du texte */
  const drawAt = (p: PDFPage, t: string, x: number, yy: number, size: number, f: PDFFont, color = dark, opacity?: number) => {
    if (!t) return;
    if (rtl) drawRtl(p, t, { xRight: x + W(t, f, size), y: yy, size, font: f, color, opacity });
    else p.drawText(t, { x, y: yy, size, font: f, color, opacity });
  };
  /** x = distance depuis la marge de début (gauche en français, droite en arabe) */
  const drawStart = (p: PDFPage, t: string, x: number, yy: number, size: number, f: PDFFont, color = dark, opacity?: number) => {
    if (!t) return;
    if (rtl) drawRtl(p, t, { xRight: PAGE_W - x, y: yy, size, font: f, color, opacity });
    else p.drawText(t, { x, y: yy, size, font: f, color, opacity });
  };
  /** position réelle d'une boîte (x logique, largeur w) */
  const mx = (x: number, w: number) => (rtl ? PAGE_W - x - w : x);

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
    if (W(text, fnt, size) <= maxW) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (W(text.slice(0, mid) + "…", fnt, size) <= maxW) lo = mid;
      else hi = mid - 1;
    }
    return text.slice(0, lo) + "…";
  };

  const drawChrome = (page: PDFPage) => {
    // Header band
    page.drawRectangle({ x: 0, y: PAGE_H - HEADER_H, width: PAGE_W, height: HEADER_H, color: primary });

    const addressLine = brand.address || "";
    let cursorY = PAGE_H - 10;

    if (logoImg && logoDims) {
      cursorY -= logoDims.h;
      page.drawImage(logoImg, { x: (PAGE_W - logoDims.w) / 2, y: cursorY, width: logoDims.w, height: logoDims.h });
      cursorY -= 8;
    }
    if (company) {
      const t = truncate(company, bold, 14, MAX_W);
      cursorY -= 14;
      drawAt(page, t, (PAGE_W - W(t, bold, 14)) / 2, cursorY, 14, bold, white);
      cursorY -= 4;
    }
    if (addressLine) {
      const t = truncate(addressLine, font, 9, MAX_W);
      cursorY -= 11;
      drawAt(page, t, (PAGE_W - W(t, font, 9)) / 2, cursorY, 9, font, white, 0.85);
    }

    // Footer
    page.drawRectangle({ x: MARGIN, y: FOOTER_H + 6, width: MAX_W, height: 0.5, color: primary });
    const line1Parts = [brand.company_name, brand.address].filter(Boolean);
    const line2Parts = [brand.phone, brand.website, brand.siret ? (rtl ? `س.ت ${brand.siret}` : `SIRET ${brand.siret}`) : null].filter(Boolean);
    if (line1Parts.length) drawStart(page, truncate(line1Parts.join(" • "), font, 9, MAX_W - 80), MARGIN, FOOTER_H - 8, 9, font, gray);
    if (line2Parts.length) drawStart(page, truncate(line2Parts.join(" • "), font, 9, MAX_W), MARGIN, FOOTER_H - 21, 9, font, gray);
    if (brand.legal_mentions) drawStart(page, truncate(brand.legal_mentions, font, 8, MAX_W), MARGIN, FOOTER_H - 33, 8, font, lightGray);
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
    if (rtl) return wrapRtl(text, fnt, size, maxW);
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

  // بسم الله الرحمن الرحيم (contrats en arabe)
  if (rtl) {
    const basmala = "بسم الله الرحمن الرحيم";
    drawAt(page, basmala, (PAGE_W - W(basmala, bold, 16)) / 2, y + 4, 16, bold, dark);
    y -= 34;
  }

  // Title
  newPageIfNeeded(40);
  const TITLE = rtl ? 24 : 22;
  for (const line of wrap(tpl.title, bold, TITLE, MAX_W)) {
    newPageIfNeeded(34);
    drawStart(page, line, MARGIN, y, TITLE, bold, primary);
    y -= rtl ? 36 : 26;
  }
  y += 14;
  page.drawRectangle({ x: mx(MARGIN, 60), y, width: 60, height: 2, color: primary });
  y -= 26;

  const fieldMeta: Array<{ name: string; label: string; type: string }> = [];
  const indexed = tpl.fields.map((f, i) => ({ f, i }));
  const dataFields = indexed.filter((x) => x.f.type !== "signature");
  const sigFields = indexed.filter((x) => x.f.type === "signature");
  const faint = rgb(0.78, 0.8, 0.85);
  const LINE_H = rtl ? 23 : 15;
  const BODY = rtl ? 12.5 : 11;
  const H2 = rtl ? 14.5 : 13;

  const paragraph = (text: string, fnt: PDFFont = font, size = BODY, color = dark) => {
    for (const line of wrap(text, fnt, size, MAX_W)) {
      newPageIfNeeded(LINE_H + 1);
      drawStart(page, line, MARGIN, y, size, fnt, color);
      y -= LINE_H;
    }
  };

  // Champ « Libellé : ……… » écrit dans la même police que le texte
  const lineField = (label: string, i: number, type: string) => {
    newPageIfNeeded(30);
    const lbl = `${label} :`.replace(/ :$/, rtl ? ":" : " :");
    const x0 = MARGIN + 14;
    drawStart(page, lbl, x0, y, rtl ? BODY : 11, bold, dark);
    const fxLogical = x0 + W(lbl, bold, rtl ? BODY : 11) + 6;
    const fw = MARGIN + MAX_W - fxLogical;
    const fx = mx(fxLogical, fw);
    page.drawLine({ start: { x: fx, y: y - 3 }, end: { x: fx + fw, y: y - 3 }, thickness: 0.6, color: faint, dashArray: [1.5, 2] });
    const name = `field_${i}`;
    const tf = form.createTextField(name);
    tf.addToPage(page, {
      x: fx, y: y - 4, width: fw, height: 16,
      borderWidth: 0, borderColor: undefined, backgroundColor: undefined, textColor: dark,
    });
    try { tf.setFontSize(11); } catch (_) { /* ignore */ }
    fieldMeta.push({ name, label, type });
    y -= rtl ? 28 : 22;
  };

  // Bloc « Entre les soussignés » / « تم الاتفاق بين » avec les champs à remplir
  if (dataFields.length > 0) {
    newPageIfNeeded(60);
    if (opts.parties) {
      if (rtl) {
        paragraph(L.parties, bold, BODY, dark);
        y -= 4;
      } else {
        drawStart(page, L.parties, MARGIN, y, 13, bold, primary);
        y -= 22;
      }
      const coord = [brand.address, brand.phone ? `${L.phone} ${brand.phone}` : ""].filter(Boolean).join(rtl ? "، " : ", ");
      if (opts.construction) {
        drawStart(page, L.ownerFirst, MARGIN, y, BODY, bold, dark);
        y -= 26;
      } else {
        paragraph(L.first(company, coord));
        y -= 6;
        drawStart(page, L.second, MARGIN, y, rtl ? BODY : 11, bold, dark);
        y -= rtl ? 26 : 22;
      }
    } else {
      drawStart(page, L.info, MARGIN, y, H2, bold, primary);
      y -= 24;
    }
    for (const { f, i } of dataFields) lineField(f.label, i, f.type);
    if (opts.parties && opts.construction) {
      y -= 2;
      paragraph(L.ownerEnd);
      y -= 8;
      const coord = [brand.address, brand.phone ? `${L.phone} ${brand.phone}` : ""].filter(Boolean).join("، ");
      paragraph(L.contractor(company, coord));
    } else if (opts.parties) {
      y -= 2;
      paragraph(L.secondEnd);
    }
    y -= 14;
  }

  // Sections
  for (const sct of tpl.sections) {
    newPageIfNeeded(rtl ? 50 : 30);
    drawStart(page, sct.heading, MARGIN, y, H2, bold, primary);
    y -= rtl ? 26 : 18;
    paragraph(sct.body);
    y -= 10;
  }

  // Bloc signatures : entreprise au début (cachet automatique), destinataire à la fin
  if (sigFields.length > 0) {
    const BOX_H = 92;
    newPageIfNeeded(40 + 30 + BOX_H + 10);
    y -= 6;
    drawStart(page, L.signatures, MARGIN, y, H2, bold, primary);
    y -= 16;
    drawStart(page, L.signNote, MARGIN, y, 9, font, gray);
    y -= 22;
    const isCompany = (l: string) => /cachet|tampon|stamp|entreprise|ختم/i.test(l);
    const ordered = [...sigFields].sort((a, b) =>
      opts.construction
        ? Number(isCompany(a.f.label)) - Number(isCompany(b.f.label))
        : Number(isCompany(b.f.label)) - Number(isCompany(a.f.label)));
    const GAP = 20;
    const colW = (MAX_W - GAP) / 2;
    const top = y;
    ordered.forEach(({ f, i }, k) => {
      const comp = isCompany(f.label);
      const col = ordered.length === 1 ? 1 : k;
      const x = mx(MARGIN + col * (colW + GAP), colW);
      const title = truncate(comp ? L.companyTitle(company) : L.signerTitle, bold, 11, colW);
      const sub = comp ? L.companySub : L.signerSub;
      if (rtl) {
        drawRtl(page, title, { xRight: x + colW, y: top, size: 12, font: bold, color: dark });
        drawRtl(page, sub, { xRight: x + colW, y: top - 15, size: 10, font, color: gray });
      } else {
        page.drawText(title, { x, y: top, size: 11, font: bold, color: dark });
        page.drawText(sub, { x, y: top - 13, size: 9, font, color: gray });
      }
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
    const label = L.page(idx + 1, total);
    const w = W(label, font, 9);
    drawAt(p, label, rtl ? MARGIN : PAGE_W - MARGIN - w, FOOTER_H - 8, 9, font, gray);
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

    // Documents de référence de la base de connaissances (modèle de contrat de l'entreprise…)
    let refs: Reference[] = [];
    try {
      refs = await findReferences(supabase, userId, `${template_type} ${prompt} ${Object.values(details ?? {}).join(" ")}`);
      console.log("[generate-template] references:", refs.map((r) => `${r.name} (${r.text.length} car.)`).join(", ") || "aucune");
    } catch (e) {
      console.warn("[generate-template] RAG indisponible:", (e as Error).message);
    }

    let tpl: TemplateData;
    try {
      tpl = await generateTemplate(template_type, prompt, details, refs);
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
    const rtl = hasArabic(String(prompt)) || hasArabic(tpl.title);
    {
      const t = String(template_type).toLowerCase();
      const stage = t === "contract" &&
        /stage|intern(ship)?|stagiaire|alternance|تدريب|متدرب/i.test(`${prompt} ${tpl.title}`);
      type F = { label: string; type: "text" | "date" };
      const FORMULAIRES_AR: Record<string, F[]> = {
        construction: [
          { label: "الاسم الكامل", type: "text" },
          { label: "رقم الهوية الوطنية أو الإقامة أو السجل التجاري", type: "text" },
          { label: "رقم الجوال", type: "text" },
          { label: "العنوان الوطني", type: "text" },
        ],
        stage: [
          { label: "الاسم الكامل", type: "text" },
          { label: "تاريخ الميلاد", type: "date" },
          { label: "العنوان", type: "text" },
          { label: "رقم الجوال", type: "text" },
          { label: "الجامعة / المعهد", type: "text" },
        ],
        contract: [
          { label: "الاسم الكامل", type: "text" },
          { label: "رقم الهوية أو السجل التجاري", type: "text" },
          { label: "رقم الجوال", type: "text" },
          { label: "العنوان (المدينة والحي)", type: "text" },
        ],
        nda: [
          { label: "الاسم الكامل", type: "text" },
          { label: "المنصب", type: "text" },
          { label: "الجهة", type: "text" },
        ],
        accord: [
          { label: "اسم المفوّض بالتوقيع", type: "text" },
          { label: "المنصب", type: "text" },
          { label: "التاريخ", type: "date" },
        ],
      };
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
      const cleAr = cle === "contract" && isConstructionAr(String(template_type), `${prompt} ${tpl.title}`) ? "construction" : cle;
      if (cle) tpl.fields = [...(rtl ? FORMULAIRES_AR[cleAr!] : FORMULAIRES[cle])];
    }

    // Internship/stage contracts must always include start + end date fields
    const isStage = template_type === "contract" &&
      /stage|intern(ship)?|stagiaire|alternance|تدريب|متدرب/i.test(`${prompt} ${tpl.title}`);
    // Dates déjà données dans la demande (ex. « à compter de la signature ») : pas de champ à remplir
    const datesInPrompt =
      /(à compter|a compter|à partir|a partir|اعتبار|ابتداء|من تاريخ|تاريخ التوقيع|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)/i
        .test(String(prompt));
    if (isStage && !datesInPrompt) {
      const hasStart = tpl.fields.some((f) => /date.*d[ée]but|start.*date|تاريخ البداية/i.test(f.label));
      const hasEnd = tpl.fields.some((f) => /date.*fin|end.*date|تاريخ النهاية/i.test(f.label));
      if (!hasStart) tpl.fields.push({ label: rtl ? "تاريخ البداية" : "Date de début", type: "date" });
      if (!hasEnd) tpl.fields.push({ label: rtl ? "تاريخ النهاية" : "Date de fin", type: "date" });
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
      .filter((sct) => !/^\s*(signatures?|entre les soussign|identification des parties|les parties|fait [àa]|التوقيع|أطراف العقد|الأطراف|الطرفان|تم الاتفاق بين|بسم الله|إنه في يوم)/i.test(sct.heading ?? ""))
      .filter((sct) => !/نسخ(ة|تين)? العقد|نسختين/.test(sct.heading ?? ""))
      .map((sct) => ({
        ...sct,
        body: String(sct.body ?? "").replace(/_{3,}|\.{4,}|…{2,}/g, "").replace(/[ \t]{2,}/g, " "),
      }));

    // Contrat saoudien : préambule (تمهيد) en premier et clause finale sur les exemplaires
    if (rtl && (String(template_type).toLowerCase() === "contract" || String(template_type).toLowerCase() === "nda")) {
      tpl.sections = tpl.sections.map((sct) => ({ ...sct, body: sct.body.replace(/^\s*بسم الله الرحمن الرحيم\s*/, "") }));
      const iPre = tpl.sections.findIndex((sct) => /تمهيد/.test(sct.heading ?? ""));
      if (iPre > 0) tpl.sections.unshift(...tpl.sections.splice(iPre, 1));
      if (iPre < 0) {
        tpl.sections.unshift({
          heading: "تمهيد",
          body: isConstructionAr(String(template_type), `${prompt} ${tpl.title}`)
            ? "ولما كان الطرف الأول يرغب في تنفيذ الأعمال المبينة في هذا العقد، ولما كان عرض المقاول قد اقترن بقبول صاحب العمل، فقد اتفق الطرفان وهما بكامل الأهلية المعتبرة شرعًا ونظامًا على ما يلي، ويُعد هذا التمهيد جزءًا لا يتجزأ من العقد."
            : "حيث إن الطرف الأول يمارس نشاطه وفق الأنظمة المعمول بها في المملكة العربية السعودية، وحيث إن الطرف الثاني يرغب في التعاقد معه وفق الشروط الواردة في هذا العقد، فقد اتفق الطرفان وهما بكامل الأهلية المعتبرة شرعًا ونظامًا على ما يلي، ويُعد هذا التمهيد جزءًا لا يتجزأ من العقد.",
        });
      }
      if (!tpl.sections.some((sct) => /النزاع|النظام الواجب/.test(sct.heading ?? ""))) {
        tpl.sections.push({
          heading: "النظام الواجب التطبيق وتسوية النزاعات",
          body: "يخضع هذا العقد ويُفسَّر وفقًا للأنظمة المعمول بها في المملكة العربية السعودية، وفي حال نشوء أي خلاف بين الطرفين حول تفسيره أو تنفيذه يُسعى إلى حله وديًا، فإن تعذّر ذلك خلال ثلاثين يومًا يُحال النزاع إلى الجهة القضائية المختصة في المملكة.",
        });
      }
      tpl.sections.push({
        heading: "البند الختامي: نسخ العقد",
        body: "حُرر هذا العقد من نسختين أصليتين، بيد كل طرف نسخة للعمل بموجبها، وقد وقّع عليه الطرفان إلكترونيًا بعد الاطلاع والموافقة على جميع ما ورد فيه.",
      });
    }

    const signerLabel = signatureLabels.find((l) => !/cachet|tampon|stamp/i.test(l)) ?? "Signature";
    const role = signerLabel.replace(/^signature\s*/i, "").trim() || "Signataire";
    const t0 = String(template_type).toLowerCase();
    const parties = t0 === "contract" || t0 === "nda";
    const construction = rtl && isConstructionAr(String(template_type), `${prompt} ${tpl.title}`);
    const { bytes, fieldMeta } = await renderPdf(tpl, brand, supabase, { role, parties, rtl, construction });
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
      references: refs.map((r) => r.name),
    });
  } catch (err) {
    console.error("[generate-template] error", err);
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
