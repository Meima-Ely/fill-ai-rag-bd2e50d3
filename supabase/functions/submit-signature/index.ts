// Public endpoint — submit signature (with optional field values)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, StandardFonts, rgb, PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup } from "npm:pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";

async function sendConfirmation(to: string, name: string, docName: string, signedUrl: string | null) {
  const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!LOVABLE_API_KEY || !RESEND_API_KEY) return;
  const downloadBtn = signedUrl ? `
    <div style="text-align:center;margin:24px 0;">
      <a href="${signedUrl}" style="display:inline-block;background:#0070e8;color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;font-size:14px;">
        Télécharger le document signé
      </a>
    </div>
    <p style="font-size:12px;color:#94a3b8;text-align:center;">Lien valide 7 jours.</p>
  ` : `<p style="font-size:13px;color:#475569;">Tu recevras une copie signée sous peu.</p>`;
  const html = `
  <div style="font-family:'DM Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0F1A23;">
    <div style="text-align:center;margin-bottom:24px;">
      <div style="display:inline-block;background:#0070e8;color:#fff;font-weight:700;padding:8px 16px;border-radius:8px;">FillAI</div>
    </div>
    <h2>Merci, ${name} !</h2>
    <p style="font-size:14px;line-height:1.6;color:#475569;">
      Ta signature sur <strong>${docName}</strong> a bien été enregistrée.
    </p>
    ${downloadBtn}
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
      to: [to], subject: `Signature confirmée : ${docName}`, html,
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

async function fillFields(
  pdf: PDFDocument,
  fieldDefs: Array<any>,
  fieldValues: Record<string, string>,
  helv: any,
): Promise<number> {
  const pages = pdf.getPages();
  let acroFilled = 0;
  let acroNameSet = new Set<string>();
  let formFields: any[] = [];
  let form: any = null;
  try {
    form = pdf.getForm();
    formFields = form.getFields();
    acroNameSet = new Set(formFields.map((f) => f.getName()));
  } catch (_) { /* no form */ }

  console.log("[submit-signature] received field_values:", JSON.stringify(fieldValues));
  console.log("[submit-signature] fieldDefs:", JSON.stringify(fieldDefs.map((f: any) => ({
    id: f.id, field_name: f.field_name, acro_field_name: f.acro_field_name, type: f.field_type,
  }))));
  console.log("[submit-signature] AcroForm field names in PDF:", JSON.stringify([...acroNameSet]));

  // Build value-by-acro map (skip signature-typed defs - those are rendered as image overlay)
  const valueByAcro = new Map<string, { value: string; def: any }>();
  for (const f of fieldDefs) {
    if ((f.field_type ?? "").toLowerCase() === "signature") continue;
    const v = fieldValues[f.id] ?? fieldValues[f.acro_field_name ?? ""] ?? fieldValues[f.field_name];
    if (v == null || v === "") continue;
    if (f.acro_field_name && acroNameSet.has(f.acro_field_name)) {
      valueByAcro.set(f.acro_field_name, { value: String(v), def: f });
    }
  }
  // Also accept field_values keyed directly by AcroForm name
  for (const [k, v] of Object.entries(fieldValues)) {
    if (v == null || v === "") continue;
    if (acroNameSet.has(k) && !valueByAcro.has(k)) {
      valueByAcro.set(k, { value: String(v), def: null });
    }
  }
  console.log("[submit-signature] mapped acro fields:", JSON.stringify([...valueByAcro.keys()]));

  if (form && valueByAcro.size > 0) {
    for (const [name, { value }] of valueByAcro.entries()) {
      try {
        const f = form.getField(name);
        const ctor = f.constructor.name;
        // Use instanceof first (reliable), fallback to constructor name
        if (f instanceof PDFTextField || ctor === "PDFTextField" || ctor.includes("Text")) {
          const tf = form.getTextField(name);
          tf.setText(value);
          try { tf.setFontSize(10); } catch (_) {}
          acroFilled++;
        } else if (f instanceof PDFCheckBox || ctor === "PDFCheckBox" || ctor.includes("Check")) {
          const cb = form.getCheckBox(name);
          const v = value.toLowerCase();
          if (v === "true" || v === "1" || v === "yes" || v === "on") cb.check();
          else cb.uncheck();
          acroFilled++;
        } else if (f instanceof PDFDropdown || f instanceof PDFOptionList || ctor.includes("Dropdown") || ctor.includes("OptionList")) {
          try { form.getDropdown(name).select(value); acroFilled++; } catch (_) {}
        } else if (f instanceof PDFRadioGroup || ctor.includes("Radio")) {
          try { form.getRadioGroup(name).select(value); acroFilled++; } catch (_) {}
        } else {
          // Unknown field type - try as text field as a last resort
          try {
            const tf = form.getTextField(name);
            tf.setText(value);
            try { tf.setFontSize(10); } catch (_) {}
            acroFilled++;
          } catch (_) {
            console.warn("[submit-signature] unknown field type for", name, "ctor:", ctor);
          }
        }
      } catch (e) {
        console.warn("[submit-signature] could not set field", name, (e as Error).message);
      }
    }
    console.log(`[submit-signature] acroFilled=${acroFilled} of ${valueByAcro.size}`);
    if (acroFilled > 0) {
      try { form.updateFieldAppearances(helv); console.log("[submit-signature] updated field appearances"); } catch (e) {
        console.warn("[submit-signature] updateFieldAppearances failed:", (e as Error).message);
      }
      try { form.flatten(); console.log("[submit-signature] flattened form"); } catch (e) {
        console.warn("[submit-signature] flatten failed:", (e as Error).message);
      }
      return acroFilled;
    }
  }

  // Widget overlay fallback
  if (form && formFields.length > 0) {
    let widgetDrawn = 0;
    try {
      for (const ff of formFields) {
        const name = ff.getName();
        const def = fieldDefs.find((x: any) => x.acro_field_name === name) ??
                    fieldDefs.find((x: any) => x.field_name === name);
        if (def && (def.field_type ?? "").toLowerCase() === "signature") continue;
        const value = fieldValues[def?.id] ?? fieldValues[name] ?? fieldValues[def?.field_name];
        if (value == null || value === "") continue;
        const widgets = (ff as any).acroField.getWidgets() ?? [];
        for (const w of widgets) {
          let rect: any = null;
          try { rect = w.getRectangle(); } catch (_) {}
          if (!rect) continue;
          let pageIndex = 0;
          try {
            const pageRef = w.P() ?? w.dict?.get?.("P");
            if (pageRef) {
              const idx = pages.findIndex((p) => p.ref === pageRef);
              if (idx >= 0) pageIndex = idx;
            }
          } catch (_) {}
          const page = pages[pageIndex];
          if (!page) continue;
          const fontSize = Math.max(9, Math.min(11, rect.height * 0.55));
          const x = rect.x + 2;
          const y = rect.y + (rect.height - fontSize) / 2 + fontSize * 0.15;
          let drawValue = String(value);
          const maxWidth = Math.max(0, rect.width - 4);
          if (helv.widthOfTextAtSize(drawValue, fontSize) > maxWidth && maxWidth > 0) {
            while (drawValue.length > 1 && helv.widthOfTextAtSize(drawValue + "…", fontSize) > maxWidth) {
              drawValue = drawValue.slice(0, -1);
            }
            drawValue += "…";
          }
          page.drawText(drawValue, { x, y, size: fontSize, font: helv, color: rgb(0, 0, 0) });
          widgetDrawn++;
        }
      }
    } catch (_) {}
    console.log(`[submit-signature] widget overlay fallback drew ${widgetDrawn} fields`);
    return widgetDrawn;
  }

  return 0;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(v, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

async function fetchImageBytes(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
}

async function drawStamp(
  pdf: PDFDocument,
  page: any,
  rect: { x: number; y: number; width: number; height: number },
  brand: any,
  helv: any,
  helvBold: any,
) {
  const stamp = brand?.stamp || {};
  const color = hexToRgb(stamp.color || brand?.primary_color || "#0070e8");
  const text = (stamp.text || brand?.company_name || "COMPANY").toUpperCase();
  const round = (stamp.shape || "round") === "round";

  // Custom uploaded image takes precedence
  if (stamp.image_url) {
    const bytes = await fetchImageBytes(stamp.image_url);
    if (bytes) {
      try {
        const img = stamp.image_url.toLowerCase().endsWith(".jpg") || stamp.image_url.toLowerCase().endsWith(".jpeg")
          ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
        const scale = Math.min(rect.width / img.width, rect.height / img.height);
        const w = img.width * scale, h = img.height * scale;
        page.drawImage(img, { x: rect.x + (rect.width - w) / 2, y: rect.y + (rect.height - h) / 2, width: w, height: h });
        return;
      } catch (_) { /* fall through */ }
    }
  }

  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  const stroke = rgb(color.r, color.g, color.b);

  if (round) {
    const r = Math.min(rect.width, rect.height) / 2 - 2;
    page.drawCircle({ x: cx, y: cy, size: r, borderColor: stroke, borderWidth: 2 });
  } else {
    page.drawRectangle({ x: rect.x + 2, y: rect.y + 2, width: rect.width - 4, height: rect.height - 4, borderColor: stroke, borderWidth: 2 });
  }

  let cursorY = cy;
  const showLogo = (stamp.show_logo ?? true) && brand?.logo_url;
  const showName = stamp.show_company_name ?? true;

  if (showLogo) {
    const bytes = await fetchImageBytes(brand.logo_url);
    if (bytes) {
      try {
        const img = brand.logo_url.toLowerCase().endsWith(".jpg") || brand.logo_url.toLowerCase().endsWith(".jpeg")
          ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
        const maxH = rect.height * 0.35;
        const scale = Math.min((rect.width * 0.6) / img.width, maxH / img.height);
        const w = img.width * scale, h = img.height * scale;
        page.drawImage(img, { x: cx - w / 2, y: cy + (showName ? 2 : -h / 2), width: w, height: h });
        if (showName) cursorY = cy - 2;
      } catch (_) {}
    }
  }

  if (showName) {
    const fontSize = Math.max(6, Math.min(11, rect.width / Math.max(text.length * 0.55, 8)));
    const tw = helvBold.widthOfTextAtSize(text, fontSize);
    page.drawText(text, {
      x: cx - tw / 2, y: showLogo ? cursorY - fontSize - 2 : cy - fontSize / 2,
      size: fontSize, font: helvBold, color: stroke,
    });
  }
}

function classifySignatureField(label: string): "company" | "signer" {
  const n = (label || "").toLowerCase();
  const isCompany =
    /(cachet|tampon|stamp)/.test(n) ||
    (/(signature|sign)/.test(n) && /(entreprise|company|société|societe|prestataire|fournisseur|braindcode)/.test(n));
  return isCompany ? "company" : "signer";
}

async function drawSignerSignature(
  pdf: PDFDocument,
  page: any,
  rect: { x: number; y: number; width: number; height: number },
  signatureDataUrl: string,
) {
  const { bytes, mime } = dataUrlToBytes(signatureDataUrl);
  const img = mime.includes("jpeg") || mime.includes("jpg")
    ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes);
  const pad = 4;
  const maxW = Math.max(1, rect.width - pad * 2);
  const maxH = Math.max(1, rect.height - pad * 2);
  const scale = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * scale, h = img.height * scale;
  page.drawImage(img, {
    x: rect.x + (rect.width - w) / 2,
    y: rect.y + (rect.height - h) / 2,
    width: w, height: h,
  });
}

interface SigPlacement {
  defId: string | null;
  label: string;
  acroName: string;
  pageIndex: number;
  rect: { x: number; y: number; width: number; height: number };
  target: "company" | "signer";
}

function collectSignaturePlacements(
  pdf: PDFDocument,
  fieldDefs: Array<any>,
  stampEnabled: boolean,
): SigPlacement[] {
  let form: any = null;
  let formFields: any[] = [];
  try { form = pdf.getForm(); formFields = form.getFields(); } catch (_) {}
  const pages = pdf.getPages();
  const acroByName = new Map<string, any>();
  for (const ff of formFields) acroByName.set(ff.getName(), ff);

  const sigDefs = (fieldDefs ?? []).filter((f: any) =>
    (f.field_type ?? "").toLowerCase() === "signature");
  console.log("[submit-signature] signature defs:",
    JSON.stringify(sigDefs.map((f: any) => ({
      id: f.id, label: f.field_name, acro: f.acro_field_name,
    }))));
  console.log("[submit-signature] AcroForm names:", JSON.stringify([...acroByName.keys()]));

  const placements: SigPlacement[] = [];
  const matchedFields: any[] = [];

  for (const def of sigDefs) {
    let acroName: string | null = null;
    let ff: any = null;
    if (def.acro_field_name && acroByName.has(def.acro_field_name)) {
      acroName = def.acro_field_name;
      ff = acroByName.get(acroName);
    } else if (def.acro_field_name) {
      const m = String(def.acro_field_name).match(/(\d+)$/);
      if (m && formFields[Number(m[1])]) {
        ff = formFields[Number(m[1])];
        acroName = ff.getName();
      }
    }
    if (!ff) {
      console.warn("[submit-signature] no widget matched for sig def:",
        def.field_name, "(acro:", def.acro_field_name, ")");
      continue;
    }
    const widgets = (ff as any).acroField.getWidgets?.() ?? [];
    for (const w of widgets) {
      let rect: any = null;
      try { rect = w.getRectangle(); } catch (_) {}
      if (!rect) continue;
      let pageIndex = 0;
      try {
        const pageRef = w.P() ?? w.dict?.get?.("P");
        if (pageRef) {
          const idx = pages.findIndex((p) => p.ref === pageRef);
          if (idx >= 0) pageIndex = idx;
        }
      } catch (_) {}
      placements.push({
        defId: def.id,
        label: def.field_name,
        acroName: acroName!,
        pageIndex,
        rect,
        target: classifySignatureField(def.field_name),
      });
    }
    matchedFields.push(ff);
  }

  if (stampEnabled && placements.length >= 2 && !placements.some(p => p.target === "company")) {
    placements[placements.length - 1].target = "company";
    console.log("[submit-signature] auto-classified last sig field as company (stamp enabled)");
  }

  console.log("[submit-signature] sig placements:", JSON.stringify(placements.map(p => ({
    label: p.label, acro: p.acroName, page: p.pageIndex, rect: p.rect, target: p.target,
  }))));

  // Remove signature widgets from the form so flatten() does NOT paint
  // their empty text-field appearance (border + background) on top of the
  // signature/stamp images we'll draw later.
  if (form) {
    for (const ff of matchedFields) {
      try {
        const name = ff.getName?.();
        form.removeField(ff);
        console.log("[submit-signature] removed signature widget from form:", name);
      } catch (e) {
        console.warn("[submit-signature] failed to remove widget:", (e as Error).message);
      }
    }
  }

  return placements;
}

async function drawSignaturePlacements(
  pdf: PDFDocument,
  placements: SigPlacement[],
  brand: any,
  signatureDataUrl: string,
  helv: any,
  helvBold: any,
): Promise<{ signer: number; company: number; fallback: boolean }> {
  const stampEnabled = !!brand?.stamp?.enabled;
  const pages = pdf.getPages();
  let signerDrawn = 0, companyDrawn = 0;

  for (const p of placements) {
    const page = pages[p.pageIndex];
    if (!page) continue;
    try {
      if (p.target === "company") {
        if (!stampEnabled) {
          console.log("[submit-signature] skipping company field (stamp disabled):", p.label);
          continue;
        }
        await drawStamp(pdf, page, p.rect, brand, helv, helvBold);
        companyDrawn++;
      } else {
        await drawSignerSignature(pdf, page, p.rect, signatureDataUrl);
        signerDrawn++;
      }
    } catch (e) {
      console.warn("[submit-signature] failed drawing", p.target, "on", p.acroName, (e as Error).message);
    }
  }

  let fallback = false;
  if (signerDrawn === 0) {
    fallback = true;
    try {
      const page = pages[pages.length - 1];
      const { width } = page.getSize();
      await drawSignerSignature(pdf, page,
        { x: width - 220, y: 40, width: 180, height: 60 }, signatureDataUrl);
      console.log("[submit-signature] used fallback signer placement (bottom-right last page)");
    } catch (e) {
      console.warn("[submit-signature] fallback signer draw failed:", (e as Error).message);
    }
  }

  console.log(`[submit-signature] signer drawn=${signerDrawn} company drawn=${companyDrawn} fallback=${fallback}`);
  return { signer: signerDrawn, company: companyDrawn, fallback };
}

async function buildSignedPdf(
  supabase: any,
  filePath: string,
  fieldDefs: Array<any>,
  fieldValues: Record<string, string>,
  signatureDataUrl: string,
  outputPath: string,
  brandConfig: any,
): Promise<string | null> {
  const { data: blob, error: dlErr } = await supabase.storage
    .from("documents").download(filePath);
  if (dlErr || !blob) throw dlErr ?? new Error("Failed to download PDF");
  const pdfBytes = new Uint8Array(await blob.arrayBuffer());
  const pdf = await PDFDocument.load(pdfBytes);
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const helvBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  // 1. Capture signature widget rects + REMOVE them from the form so flatten()
  //    doesn't paint their empty appearance over our drawings.
  const stampEnabled = !!brandConfig?.stamp?.enabled;
  console.log("[submit-signature] brand stamp config:", JSON.stringify(brandConfig?.stamp), "enabled?", stampEnabled);
  const placements = collectSignaturePlacements(pdf, fieldDefs, stampEnabled);

  // 2. Fill text fields (this updates appearances + flattens the form).
  if (fieldDefs.length > 0 && Object.keys(fieldValues).length > 0) {
    const filled = await fillFields(pdf, fieldDefs, fieldValues, helv);
    console.log(`[submit-signature] filled ${filled} fields`);
  }

  // 3. Draw signatures + stamp AFTER flatten so they sit on top.
  await drawSignaturePlacements(pdf, placements, brandConfig, signatureDataUrl, helv, helvBold);

  const out = await pdf.save();
  console.log(`[submit-signature] uploading signed PDF to ${outputPath} (${out.byteLength} bytes)`);
  const { error: upErr } = await supabase.storage
    .from("documents")
    .upload(outputPath, out, { contentType: "application/pdf", upsert: true, cacheControl: "3600" });
  if (upErr) throw upErr;
  console.log(`[submit-signature] upload ok: ${outputPath}`);

  const { data: signed, error: signErr } = await supabase.storage
    .from("documents").createSignedUrl(outputPath, 7 * 86400);
  if (signErr || !signed?.signedUrl) {
    throw signErr ?? new Error("Failed to create signed URL after upload");
  }
  return signed.signedUrl;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { token, signature_data, field_values } = await req.json();
    if (!token || !signature_data) {
      return new Response(JSON.stringify({ error: "Champs manquants" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!signature_data.startsWith("data:image/")) {
      return new Response(JSON.stringify({ error: "Signature invalide" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const fieldVals: Record<string, string> = (field_values && typeof field_values === "object")
      ? field_values : {};

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: r } = await supabase
      .from("signature_requests").select("*").eq("token", token).maybeSingle();
    if (!r) {
      return new Response(JSON.stringify({ error: "Introuvable" }), {
        status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (r.status === "signed") {
      return new Response(JSON.stringify({ error: "Déjà signé" }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (new Date(r.expires_at).getTime() < Date.now()) {
      return new Response(JSON.stringify({ error: "Demande expirée" }), {
        status: 410, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate required fields
    const { data: fieldDefs } = await supabase
      .from("document_fields")
      .select("id, field_name, field_type, required, value, page_number, acro_field_name")
      .eq("document_id", r.document_id)
      .order("page_number", { ascending: true })
      .order("created_at", { ascending: true });

    const missing: string[] = [];
    for (const f of fieldDefs ?? []) {
      if (!f.required) continue;
      // Signature-typed fields are satisfied by signature_data / company stamp, not text values.
      if ((f.field_type ?? "").toLowerCase() === "signature") continue;
      const v = fieldVals[f.id] ?? fieldVals[f.acro_field_name ?? ""] ?? fieldVals[f.field_name] ?? f.value;
      if (v == null || String(v).trim() === "") missing.push(f.field_name);
    }
    if (missing.length > 0) {
      return new Response(JSON.stringify({ error: `Champs obligatoires manquants : ${missing.join(", ")}` }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";

    const { data: doc } = await supabase
      .from("documents").select("name, file_path, mime_type, user_id")
      .eq("id", r.document_id).single();

    // Build & upload the signed PDF FIRST. If anything fails, return 500
    // so the request stays unsigned and the front-end shows a real error.
    let signedPdfUrl: string | null = null;
    let signedPdfPath: string | null = null;
    if (doc?.file_path && doc.mime_type?.includes("pdf")) {
      const { data: ws } = await supabase
        .from("workspaces").select("brand_config")
        .eq("user_id", r.owner_id).maybeSingle();
      const brandConfig = ws?.brand_config ?? {};
      console.log("[submit-signature] brand_config loaded:", ws ? "yes" : "no",
        "stamp.enabled:", !!(brandConfig as any)?.stamp?.enabled);

      const outPath = `${doc.user_id}/signed/${r.id}.pdf`;
      try {
        signedPdfUrl = await buildSignedPdf(
          supabase, doc.file_path, fieldDefs ?? [], fieldVals, signature_data, outPath, brandConfig,
        );
        signedPdfPath = outPath;
      } catch (e) {
        console.error("[submit-signature] PDF build/upload failed:", e);
        return new Response(JSON.stringify({
          error: "Échec de la génération du PDF signé. Merci de réessayer.",
          detail: e instanceof Error ? e.message : String(e),
        }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }

    // Only NOW mark the request as signed, with the storage path attached
    // in the same update so we never have status='signed' without a PDF.
    const { error: upErr } = await supabase
      .from("signature_requests")
      .update({
        signature_data, status: "signed",
        signed_at: new Date().toISOString(), ip_address: ip,
        signed_field_values: fieldVals,
        signed_pdf_path: signedPdfPath,
      })
      .eq("id", r.id);
    if (upErr) throw upErr;

    try {
      await sendConfirmation(r.signer_email, r.signer_name, doc?.name ?? "your document", signedPdfUrl);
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
