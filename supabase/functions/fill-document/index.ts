import { aiFetch } from "../_shared/ai.ts";
// Fill a PDF with values: AcroForm fields when present, otherwise overlay text.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  PDFDocument, StandardFonts, rgb, PDFName, PDFArray, PDFRef,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup,
} from "npm:pdf-lib@1.17.1";

// Type de champ fiable : `constructor.name` peut être raccourci par certains CDN
// (le code ne reconnaissait alors aucun champ et ne remplissait rien).
// deno-lint-ignore no-explicit-any
function fieldKind(f: any): string {
  if (f instanceof PDFTextField) return "PDFTextField";
  if (f instanceof PDFCheckBox) return "PDFCheckBox";
  if (f instanceof PDFDropdown) return "PDFDropdown";
  if (f instanceof PDFOptionList) return "PDFOptionList";
  if (f instanceof PDFRadioGroup) return "PDFRadioGroup";
  return f?.constructor?.name ?? "";
}

// Après flatten(), pdf-lib laisse des références vers les champs supprimés : on nettoie.
function cleanDanglingAnnots(pdf: PDFDocument) {
  for (const pg of pdf.getPages()) {
    try {
      const annots = pg.node.lookupMaybe(PDFName.of("Annots"), PDFArray);
      if (!annots) continue;
      const keep = annots.asArray().filter((a) => !(a instanceof PDFRef) || pdf.context.lookup(a) !== undefined);
      if (keep.length === 0) pg.node.delete(PDFName.of("Annots"));
      else pg.node.set(PDFName.of("Annots"), pdf.context.obj(keep));
    } catch (_) { /* ignore */ }
  }
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-internal-user-id, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, _status = 200) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface FillBody {
  document_id: string;
  field_values?: Record<string, string>;
  flatten?: boolean;
}

const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type ProfileRow = Record<string, unknown> & {
  custom_fields?: Record<string, string> | null;
};

function pickOption(options: string[], predicate: (norm: string) => boolean): string | null {
  for (const o of options) {
    if (predicate(normalizeName(o))) return o;
  }
  return null;
}

function matchProfileChoice(
  fieldName: string,
  options: string[],
  profile: ProfileRow,
): string | null {
  if (!options || options.length === 0) return null;
  const n = normalizeName(fieldName);
  const has = (...terms: string[]) => terms.some((t) => n.includes(t));
  const cf = (profile?.custom_fields ?? {}) as Record<string, string>;
  const cfNorm: Record<string, string> = {};
  for (const [k, v] of Object.entries(cf)) {
    if (typeof v === "string" && v) cfNorm[normalizeName(k)] = v;
  }

  // Gender / civility
  if (has("gender", "genre", "sexe", "civilite", "civility", "title", "salutation")) {
    const raw = (cfNorm["gender"] ?? cfNorm["genre"] ?? cfNorm["sexe"] ??
      cfNorm["civilite"] ?? cfNorm["civility"] ?? cfNorm["title"] ?? "").toString();
    const r = normalizeName(raw);
    if (r) {
      const isMale = /^(m|mr|mister|monsieur|male|homme|h)$/.test(r) || r.startsWith("m ");
      const isFemale = /^(f|mme|mrs|miss|ms|madame|mademoiselle|female|femme)$/.test(r);
      if (isMale) {
        const hit = pickOption(options, (o) =>
          /^(m|mr|monsieur|male|homme|h)$/.test(o) || o.startsWith("m"));
        if (hit) return hit;
      }
      if (isFemale) {
        const hit = pickOption(options, (o) =>
          /^(f|mme|mrs|miss|ms|madame|female|femme)/.test(o));
        if (hit) return hit;
      }
      // Direct option match by name
      const direct = pickOption(options, (o) => o === r);
      if (direct) return direct;
    }
  }

  // Country / language → match profile.country
  if (has("country", "pays", "nationality", "nationalite")) {
    const c = profile?.["country"];
    if (typeof c === "string" && c.trim()) {
      const cn = normalizeName(c);
      const hit = pickOption(options, (o) => o === cn || o.includes(cn) || cn.includes(o));
      if (hit) return hit;
    }
  }

  // Generic: custom_fields key matches field name, value matches an option
  const cfVal = cfNorm[n];
  if (cfVal) {
    const cv = normalizeName(cfVal);
    const hit = pickOption(options, (o) => o === cv);
    if (hit) return hit;
  }

  // Yes/No checkboxes (options like ["yes","no"]) with truthy/falsy custom_fields entry
  const isYesNo = options.length === 2 &&
    options.every((o) => /^(yes|no|oui|non|true|false|on|off)$/.test(normalizeName(o)));
  if (isYesNo && cfVal) {
    const truthy = /^(true|1|yes|oui|on|y)$/.test(normalizeName(cfVal));
    const want = truthy ? /^(yes|oui|true|on)$/ : /^(no|non|false|off)$/;
    const hit = pickOption(options, (o) => want.test(o));
    if (hit) return hit;
  }

  return null;
}

function matchProfileValue(fieldName: string, profile: ProfileRow): string | null {
  const n = normalizeName(fieldName);
  const has = (...terms: string[]) => terms.some((t) => n.includes(t));
  const v = (k: string) => {
    const x = profile?.[k];
    return typeof x === "string" && x.trim() ? x.trim() : null;
  };
  const cf = (profile?.custom_fields ?? {}) as Record<string, string>;
  for (const [k, val] of Object.entries(cf)) {
    if (val && normalizeName(k) === n) return String(val);
  }
  const isCompany = has("entreprise", "societe", "company", "siege", "raison sociale", "professionnel", "pro");

  if (has("siret")) return v("siret");
  if (has("vat", "tva")) return v("tva_number");
  if (has("iban")) return v("iban");
  if (has("cachet")) return v("company");
  if (has("representant")) {
    const rep = v("company_legal_rep");
    if (rep) return rep;
    const f = v("first_name"); const l = v("last_name");
    return [f, l].filter(Boolean).join(" ") || null;
  }
  if (has("site web", "website", "site internet") || /\burl\b/.test(n)) return v("company_website");
  if (has("raison sociale", "nom entreprise", "nom societe", "company name") || (isCompany && /\bnom\b/.test(n))) return v("company");

  if (has("given name", "first name", "firstname", "prenom")) return v("first_name");
  if (has("family name", "last name", "surname", "lastname") || (!isCompany && /\bnom\b/.test(n))) return v("last_name");
  if (has("full name") || n === "name" || n === "nom complet") {
    const f = v("first_name"); const l = v("last_name");
    return [f, l].filter(Boolean).join(" ") || null;
  }
  if (has("email", "e mail", "courriel")) return isCompany ? (v("company_email") ?? v("email")) : (v("email") ?? v("company_email"));
  if (has("phone", "tel", "mobile", "telephone")) return isCompany ? (v("company_phone") ?? v("phone")) : (v("phone") ?? v("company_phone"));
  if (has("postal", "zip", "code postal") || /\bcp\b/.test(n)) return v("postal_code");
  if (has("city", "town", "ville")) return v("city");
  if (has("country", "pays")) return v("country");
  if (has("address", "street", "adresse", "rue")) return isCompany ? (v("company_address") ?? v("address")) : (v("address") ?? v("company_address"));
  if (has("company", "societe", "entreprise", "employer")) return v("company");
  if (has("job title", "position", "poste", "fonction", "job")) return v("job_title");
  return null;
}

async function autoFillFromProfileAndRag(
  supabase: ReturnType<typeof createClient>,
  userId: string,
  fields: Array<{ field_name: string; field_type?: string; options?: string[] }>,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  if (!fields.length) return result;

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("first_name,last_name,email,phone,address,city,postal_code,country,company,job_title,siret,tva_number,iban,company_legal_rep,company_address,company_email,company_phone,company_website,custom_fields")
    .eq("user_id", userId)
    .maybeSingle();

  const unresolved: Array<{ field_name: string; field_type?: string; options?: string[] }> = [];
  for (const f of fields) {
    const isChoice = f.options && f.options.length > 0;
    let value: string | null = null;
    if (profile) {
      if (isChoice) {
        value = matchProfileChoice(f.field_name, f.options!, profile as ProfileRow);
      }
      if (!value && (f.field_type === "text" || !isChoice)) {
        value = matchProfileValue(f.field_name, profile as ProfileRow);
        // For choice fields with text-style profile match, validate against options.
        if (value && isChoice) {
          const norm = normalizeName(value);
          const hit = f.options!.find((o) => normalizeName(o) === norm);
          value = hit ?? null;
        }
      }
    }
    if (value) result[f.field_name] = value;
    else unresolved.push(f);
  }

  if (unresolved.length === 0 || !GEMINI_API_KEY) return result;

  // Single-shot RAG-assisted extraction for remaining fields.
  const { data: chunks } = await supabase
    .from("rag_chunks")
    .select("content")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);

  const profileSnapshot = profile
    ? Object.entries(profile)
        .filter(([k, v]) => k !== "custom_fields" && typeof v === "string" && v)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n")
    : "";
  const cfSnapshot = profile && (profile as any).custom_fields
    ? Object.entries((profile as any).custom_fields)
        .filter(([_, v]) => typeof v === "string" && v)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\n")
    : "";
  const ragText = (chunks ?? []).map((c: any) => c.content).join("\n---\n").slice(0, 12000);

  const fieldsDescription = unresolved.map((f) => {
    const opts = f.options && f.options.length > 0 ? ` options=[${f.options.map((o) => JSON.stringify(o)).join(", ")}]` : "";
    return `- ${f.field_name} (type=${f.field_type ?? "text"}${opts})`;
  }).join("\n");

  try {
    const aiResp = await aiFetch({
      method: "POST",
      headers: { Authorization: `Bearer ${GEMINI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "Extract values for the requested form fields from the user's profile, custom fields, and memory. For radio/checkbox/dropdown fields, the value MUST be EXACTLY one of the listed options (copy verbatim). Omit any field you can't fill confidently." },
          { role: "user", content: `Profile:\n${profileSnapshot || "(none)"}\n\nCustom fields:\n${cfSnapshot || "(none)"}\n\nMemory:\n${ragText || "(none)"}\n\nFields to fill:\n${fieldsDescription}` },
        ],
        tools: [{
          type: "function",
          function: {
            name: "set_values",
            description: "Provide values for fields you can fill from the context.",
            parameters: {
              type: "object",
              properties: {
                values: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { field_name: { type: "string" }, value: { type: "string" } },
                    required: ["field_name", "value"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["values"],
              additionalProperties: false,
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "set_values" } },
      }),
    });
    if (aiResp.ok) {
      const j = await aiResp.json();
      const args = j.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
      if (args) {
        const parsed = JSON.parse(args);
        const optionsByName = new Map<string, string[]>();
        for (const u of unresolved) if (u.options && u.options.length) optionsByName.set(u.field_name, u.options);
        for (const item of parsed.values ?? []) {
          if (!item.field_name || item.value == null || result[item.field_name]) continue;
          const opts = optionsByName.get(item.field_name);
          if (opts) {
            const norm = normalizeName(String(item.value));
            const canonical = opts.find((o) => normalizeName(o) === norm);
            if (canonical) result[item.field_name] = canonical;
          } else {
            result[item.field_name] = String(item.value);
          }
        }
      }
    } else {
      console.warn("[fill-document] AI auto-fill non-OK:", aiResp.status);
    }
  } catch (e) {
    console.warn("[fill-document] AI auto-fill failed:", (e as Error).message);
  }

  return result;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { resolveCallerUser } = await import("../_shared/auth.ts");
    const auth = await resolveCallerUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    const userId = auth.userId;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { rateLimit, logAudit } = await import("../_shared/security.ts");
    const apiRl = await rateLimit({ userId, bucket: "api", limit: 100, windowSeconds: 60 });
    if (!apiRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "api", success: false });
      return json({
        error: `Limite de requêtes dépassée`,
        limit: apiRl.limit,
        partial: true,
        filled_url: null,
      });
    }
    const fillRl = await rateLimit({ userId, bucket: "fill", limit: 10, windowSeconds: 3600 });
    if (!fillRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "fill", success: false });
      return json({
        error: `Limite de requêtes dépassée`,
        limit: fillRl.limit,
        partial: true,
        filled_url: null,
      });
    }

    const body = (await req.json().catch(() => ({}))) as FillBody;
    const { document_id, flatten = true } = body;
    let field_values: Record<string, string> = (body.field_values && typeof body.field_values === "object")
      ? { ...body.field_values }
      : {};
    if (!document_id) {
      return json({ error: "document_id est requis" }, 400);
    }
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .select("*")
      .eq("id", document_id)
      .eq("user_id", userId)
      .single();
    if (docErr || !doc) return json({ error: "Document introuvable" }, 404);

    const { data: fields } = await supabase
      .from("document_fields")
      .select("*")
      .eq("document_id", document_id);

    // Download + load PDF early so we can read AcroForm option lists
    // before running profile/RAG auto-fill.
    const { data: fileBlob, error: dlErr } = await supabase.storage
      .from("documents")
      .download(doc.file_path);
    if (dlErr || !fileBlob) return json({ error: "Could not download file" }, 500);

    const pdfBytes = new Uint8Array(await fileBlob.arrayBuffer());
    let pdf: PDFDocument;
    try {
      pdf = await PDFDocument.load(pdfBytes);
    } catch (_e) {
      return json({ error: "Only PDF documents can be filled server-side" }, 415);
    }

    const helv = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();

    // Build map of acro field name → { type, options } for choice fields.
    const acroMeta = new Map<string, { type: string; options: string[] }>();
    try {
      const formForMeta = pdf.getForm();
      for (const ff of formForMeta.getFields()) {
        const ctor = fieldKind(ff);
        let type = "text";
        let options: string[] = [];
        try {
          if (ctor === "PDFCheckBox") { type = "checkbox"; options = ["yes", "no"]; }
          else if (ctor === "PDFRadioGroup") { type = "radio"; options = formForMeta.getRadioGroup(ff.getName()).getOptions() ?? []; }
          else if (ctor === "PDFDropdown") { type = "dropdown"; options = formForMeta.getDropdown(ff.getName()).getOptions() ?? []; }
          else if (ctor === "PDFOptionList") { type = "dropdown"; options = (ff as any).getOptions?.() ?? []; }
        } catch (_) {}
        acroMeta.set(ff.getName(), { type, options });
      }
    } catch (_) {}

    // Auto-fill : les valeurs tapées par l'utilisateur sont prioritaires ;
    // les champs restés vides sont complétés depuis le Profil + la Base de connaissances.
    const valueOf = (f: any) =>
      field_values[f.id] ?? field_values[f.acro_field_name ?? ""] ?? field_values[f.field_name];
    const missing = (fields ?? []).filter((f: any) => {
      const v = valueOf(f);
      return v == null || v === "";
    });
    if (missing.length > 0) {
      const enriched = missing.map((f: any) => {
        const meta = (f.acro_field_name && acroMeta.get(f.acro_field_name))
          ?? acroMeta.get(f.field_name);
        return {
          field_name: f.field_name,
          field_type: meta?.type ?? f.field_type,
          options: meta?.options && meta.options.length > 0 ? meta.options : undefined,
        };
      });
      const auto = await autoFillFromProfileAndRag(supabase, userId, enriched);
      for (const [k, v] of Object.entries(auto)) {
        if (field_values[k] == null || field_values[k] === "") field_values[k] = v;
      }
      console.log("[fill-document] auto-filled", Object.keys(auto).length, "of", missing.length, "empty fields");
    }

    let acroFilled = 0;
    let hasAcroForm = false;
    let acroTotal = 0;
    let acroAlreadyFilled = 0;
    const prefilledNames = new Set<string>();

    try {
      const form = pdf.getForm();
      const formFields = form.getFields();
      hasAcroForm = formFields.length > 0;

      // ----- DETECTION: count already-filled vs empty AcroForm fields -----
      for (const f of formFields) {
        acroTotal++;
        const name = f.getName();
        const type = fieldKind(f);
        let isFilled = false;
        try {
          if (type === "PDFTextField") {
            const t = form.getTextField(name).getText();
            isFilled = !!(t && t.trim() !== "");
          } else if (type === "PDFCheckBox") {
            isFilled = form.getCheckBox(name).isChecked();
          } else if (type === "PDFDropdown") {
            const sel = form.getDropdown(name).getSelected();
            isFilled = Array.isArray(sel) && sel.length > 0;
          } else if (type === "PDFRadioGroup") {
            const sel = form.getRadioGroup(name).getSelected();
            isFilled = !!sel;
          }
        } catch (_) { /* ignore */ }
        if (isFilled) {
          acroAlreadyFilled++;
          prefilledNames.add(name);
        }
      }

      // ----- ALL fields already filled → short-circuit, return original -----
      if (hasAcroForm && acroTotal > 0 && acroAlreadyFilled === acroTotal) {
        const { data: signed } = await supabase.storage
          .from("documents")
          .createSignedUrl(doc.file_path, 60 * 60);
        await supabase
          .from("documents")
          .update({ status: "filled", fields_filled: acroTotal })
          .eq("id", document_id);
        await logAudit(req, {
          user_id: userId,
          action: "fill_document",
          resource_type: "document",
          resource_id: document_id,
          metadata: { method: "already_filled", filled: acroTotal },
        });
        return json({
          already_filled: true,
          filled_url: signed?.signedUrl ?? null,
          file_path: doc.file_path,
          filled_path: doc.file_path,
          fields_filled: acroTotal,
          fields_total: acroTotal,
          method: "already_filled",
        });
      }

      // ----- Log all AcroForm field names for debugging -----
      const acroFieldNames = formFields.map((f) => f.getName());
      const acroNameSet = new Set(acroFieldNames);
      console.log("[fill-document] AcroForm fields:", acroFieldNames);
      console.log("[fill-document] field_values keys:", Object.keys(field_values));

      // Build authoritative mapping from acro_field_name → value using document_fields rows.
      // Client may key field_values by document_fields.id (preferred), by field_name, or by acro_field_name.
      const valueByAcro = new Map<string, string>();
      for (const f of fields ?? []) {
        const v = field_values[f.id] ?? field_values[f.acro_field_name ?? ""] ?? field_values[f.field_name];
        if (v == null || v === "") continue;
        if (f.acro_field_name && acroNameSet.has(f.acro_field_name)) {
          valueByAcro.set(f.acro_field_name, String(v));
        }
      }
      // Also accept direct acro names from field_values that match (e.g. external callers).
      for (const [k, v] of Object.entries(field_values)) {
        if (v == null || v === "") continue;
        if (acroNameSet.has(k) && !valueByAcro.has(k)) valueByAcro.set(k, String(v));
      }

      const matchedKeys: Record<string, string> = {};
      const unmatchedKeys: string[] = [];

      for (const [name, value] of valueByAcro.entries()) {
        if (prefilledNames.has(name)) continue;
        matchedKeys[name] = name;
        try {
          const f = form.getField(name);
          const type = fieldKind(f);
          if (type === "PDFTextField") {
            const tf = form.getTextField(name);
            tf.setText(value);
            try { tf.setFontSize(10); } catch (_) {}
            acroFilled++;
          } else if (type === "PDFCheckBox") {
            const cb = form.getCheckBox(name);
            const v = value.toLowerCase();
            if (v === "true" || v === "1" || v === "yes" || v === "on") cb.check();
            else cb.uncheck();
            acroFilled++;
          } else if (type === "PDFDropdown" || type === "PDFOptionList") {
            try { form.getDropdown(name).select(value); acroFilled++; } catch (_) {}
          } else if (type === "PDFRadioGroup") {
            try { form.getRadioGroup(name).select(value); acroFilled++; } catch (_) {}
          }
        } catch (e) {
          unmatchedKeys.push(name);
          console.warn("[fill-document] could not set field", name, (e as Error).message);
        }
      }

      console.log("[fill-document] matched:", matchedKeys, "unmatched:", unmatchedKeys);
      (globalThis as any).__acroDebug = { acroFieldNames, matchedKeys, unmatchedKeys };

      if (acroFilled > 0 && flatten) {
        try { form.updateFieldAppearances(helv); } catch (e) {
          console.warn("[fill-document] updateFieldAppearances failed:", (e as Error).message);
        }
        form.flatten({ updateFieldAppearances: false });
      }
    } catch (_) { /* no form present */ }

    let filled = acroFilled;
    let method: "acroform" | "widget_overlay" | "summary" = acroFilled > 0 ? "acroform" : "summary";

    // Build a label->value map from detected fields if available.
    const summaryEntries: Array<{ label: string; value: string }> = [];

    if (acroFilled === 0) {
      // ------------------------------------------------------------------
      // No AcroForm fields were filled. Two sub-cases:
      //  1. PDF HAS widgets but setText failed → use widget rects to overlay.
      //  2. Flat PDF (no widgets) → produce a summary page.
      // ------------------------------------------------------------------
      const fieldsByName = new Map<string, any>();
      for (const f of fields ?? []) fieldsByName.set(f.field_name, f);

      // Try widget-rect overlay using pdf-lib's exact rectangles.
      let widgetDrawn = 0;
      const overlays: Array<{ pageIndex: number; x: number; y: number; size: number; text: string }> = [];
      try {
        const form = pdf.getForm();
        const formFields = form.getFields();
        for (const ff of formFields) {
          const name = ff.getName();
          const f = (fields ?? []).find((x: any) => x.acro_field_name === name) ??
                    (fields ?? []).find((x: any) => x.field_name === name);
          const value = field_values[f?.id] ?? field_values[name] ?? field_values[f?.field_name];
          if (value == null || value === "") continue;
          const widgets = (ff as any).acroField.getWidgets() ?? [];
          for (const w of widgets) {
            let rect: { x: number; y: number; width: number; height: number } | null = null;
            try { rect = w.getRectangle(); } catch (_) {}
            if (!rect) continue;
            // Determine page index from widget /P reference.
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
            // pdf-lib uses bottom-left origin — no flipping needed.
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
            overlays.push({ pageIndex, x, y, size: fontSize, text: drawValue });
            widgetDrawn++;
            console.log("[fill-document] widget overlay", { name, pageIndex, x, y, fontSize });
          }
          summaryEntries.push({ label: f?.field_name ?? name, value: String(value) });
        }
      } catch (e) {
        console.warn("[fill-document] widget overlay failed:", (e as Error).message);
      }

      if (overlays.length > 0) {
        try {
          const form = pdf.getForm();
          try { form.flatten(); } catch (_) {
            for (const ff of form.getFields()) { try { form.removeField(ff); } catch (_) { /* ignore */ } }
          }
        } catch (_) { /* ignore */ }
        for (const o of overlays) {
          const pg = pages[o.pageIndex];
          if (pg) pg.drawText(o.text, { x: o.x, y: o.y, size: o.size, font: helv, color: rgb(0, 0, 0) });
        }
      }

      if (widgetDrawn > 0) {
        method = "widget_overlay";
        filled = widgetDrawn;
      } else {
        // No widgets available → flat PDF. Build summary entries from detected fields + extras.
        summaryEntries.length = 0;
        const usedKeys = new Set<string>();
        for (const f of fields ?? []) {
          const value = field_values[f.field_name] ?? field_values[f.id];
          if (value == null || value === "") continue;
          usedKeys.add(f.field_name);
          usedKeys.add(f.id);
          summaryEntries.push({ label: f.field_name, value: String(value) });
        }
        for (const [k, v] of Object.entries(field_values)) {
          if (v == null || v === "") continue;
          if (usedKeys.has(k)) continue;
          summaryEntries.push({ label: k, value: String(v) });
        }

        if (summaryEntries.length > 0) {
          const lastPage = pages[pages.length - 1];
          const size = lastPage ? lastPage.getSize() : { width: 595, height: 842 };
          const summary = pdf.addPage([size.width, size.height]);
          const margin = 48;
          let cursorY = size.height - margin;
          const titleSize = 18;
          const labelSize = 11;
          const valueSize = 12;
          const lineGap = 8;

          summary.drawText("Champs remplis", {
            x: margin, y: cursorY, size: titleSize, font: helv, color: rgb(0, 0, 0),
          });
          cursorY -= titleSize + 16;

          const maxWidth = size.width - margin * 2;
          const wrap = (text: string, font: any, sz: number): string[] => {
            const words = text.split(/\s+/);
            const lines: string[] = [];
            let cur = "";
            for (const w of words) {
              const tryLine = cur ? cur + " " + w : w;
              if (font.widthOfTextAtSize(tryLine, sz) > maxWidth && cur) {
                lines.push(cur);
                cur = w;
              } else cur = tryLine;
            }
            if (cur) lines.push(cur);
            return lines;
          };

          for (const entry of summaryEntries) {
            if (cursorY < margin + 40) break;
            summary.drawText(entry.label, {
              x: margin, y: cursorY, size: labelSize, font: helv, color: rgb(0.4, 0.4, 0.4),
            });
            cursorY -= labelSize + 4;
            const lines = wrap(entry.value, helv, valueSize);
            for (const line of lines) {
              if (cursorY < margin) break;
              summary.drawText(line, {
                x: margin, y: cursorY, size: valueSize, font: helv, color: rgb(0, 0, 0),
              });
              cursorY -= valueSize + 2;
            }
            cursorY -= lineGap;
          }
          method = "summary";
          filled = summaryEntries.length;
        }
      }
    }

    console.log("[fill-document]", {
      document_id,
      received_keys: Object.keys(field_values).length,
      method,
      filled,
    });

    cleanDanglingAnnots(pdf);
    const outBytes = await pdf.save();
    const outPath = `filled/${document_id}.pdf`;
    const { error: upErr } = await supabase.storage
      .from("documents")
      .upload(outPath, outBytes, { contentType: "application/pdf", upsert: true });
    if (upErr) return json({ error: "Échec de l\'envoi : " + upErr.message }, 500);

    const { data: signed } = await supabase.storage
      .from("documents")
      .createSignedUrl(outPath, 60 * 60);

    await supabase
      .from("documents")
      .update({ status: "filled", fields_filled: filled })
      .eq("id", document_id);

    // Persist per-field values back to document_fields.value so the UI and
    // subsequent calls can see what was filled.
    try {
      const updates: Array<{ id: string; value: string }> = [];
      for (const f of fields ?? []) {
        const v = field_values[f.id]
          ?? (f.acro_field_name ? field_values[f.acro_field_name] : undefined)
          ?? field_values[f.field_name];
        if (v != null && v !== "") updates.push({ id: f.id, value: String(v) });
      }
      for (const u of updates) {
        await supabase.from("document_fields").update({ value: u.value }).eq("id", u.id);
      }
    } catch (e) {
      console.warn("[fill-document] persist values failed:", (e as Error).message);
    }

    await logAudit(req, {
      user_id: userId,
      action: "fill_document",
      resource_type: "document",
      resource_id: document_id,
      metadata: { filled, method },
    });

    const debug = (globalThis as any).__acroDebug ?? {};
    return json({
      filled_url: signed?.signedUrl ?? null,
      file_path: outPath,
      filled_path: outPath,
      fields_filled: filled,
      method,
      method_used: method,
      acro_fields_found: debug.acroFieldNames ?? [],
      acro_field_names: debug.acroFieldNames ?? [],
      matched_keys: debug.matchedKeys ?? {},
      unmatched_keys: debug.unmatchedKeys ?? [],
    });
  } catch (err) {
    console.error("[fill-document] FATAL ERROR:", err);

    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack : undefined,
        partial: true,
        filled_url: null,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
