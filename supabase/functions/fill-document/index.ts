// Fill a PDF with values: AcroForm fields when present, otherwise overlay text.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface FillBody {
  document_id: string;
  field_values: Record<string, string>;
  flatten?: boolean;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  let documentIdForFallback: string | null = null;
  let supabaseForFallback: ReturnType<typeof createClient> | null = null;

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    supabaseForFallback = supabase;
    const { data: userData, error: userErr } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", ""),
    );
    if (userErr || !userData.user) return json({ error: "Invalid token" }, 401);
    const userId = userData.user.id;

    const { rateLimit, rateLimitResponse, logAudit } = await import("../_shared/security.ts");
    const apiRl = await rateLimit({ userId, bucket: "api", limit: 100, windowSeconds: 60 });
    if (!apiRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "api", success: false });
      return rateLimitResponse(apiRl.limit);
    }
    const fillRl = await rateLimit({ userId, bucket: "fill", limit: 10, windowSeconds: 3600 });
    if (!fillRl.allowed) {
      await logAudit(req, { user_id: userId, action: "rate_limited", resource_type: "fill", success: false });
      return rateLimitResponse(fillRl.limit);
    }

    const body = (await req.json()) as FillBody;
    const { document_id, field_values, flatten = true } = body;
    if (!document_id || typeof field_values !== "object" || field_values === null) {
      return json({ error: "document_id and field_values are required" }, 400);
    }
    documentIdForFallback = document_id;

    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .select("*")
      .eq("id", document_id)
      .eq("user_id", userId)
      .single();
    if (docErr || !doc) return json({ error: "Document not found" }, 404);

    const { data: fields } = await supabase
      .from("document_fields")
      .select("*")
      .eq("document_id", document_id);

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
        const type = f.constructor.name;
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
          fields_filled: acroTotal,
          fields_total: acroTotal,
          method: "already_filled",
        });
      }

      // ----- Log all AcroForm field names for debugging -----
      const acroFieldNames = formFields.map((f) => f.getName());
      console.log("[fill-document] AcroForm fields:", acroFieldNames);
      console.log("[fill-document] field_values keys:", Object.keys(field_values));

      // Normalize: lowercase + strip accents + remove non-alphanumeric
      const normalize = (s: string) =>
        s.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .toLowerCase().replace(/[^a-z0-9]/g, "");

      // Build lookup: normalized acro name → real acro name
      const acroByNorm = new Map<string, string>();
      for (const n of acroFieldNames) acroByNorm.set(normalize(n), n);

      const matchAcroName = (key: string): string | null => {
        // 1) exact
        if (acroFieldNames.includes(key)) return key;
        const nk = normalize(key);
        // 2) normalized (case-insensitive + accent-insensitive)
        if (acroByNorm.has(nk)) return acroByNorm.get(nk)!;
        // 3) partial: acro name contains key, or key contains acro name
        for (const n of acroFieldNames) {
          const nn = normalize(n);
          if (!nn || !nk) continue;
          if (nn.includes(nk) || nk.includes(nn)) return n;
        }
        return null;
      };

      const matchedKeys: Record<string, string> = {};
      const unmatchedKeys: string[] = [];

      // ----- Fill only empty fields (or all if none prefilled) -----
      for (const [key, value] of Object.entries(field_values)) {
        if (value == null) continue;
        const name = matchAcroName(key);
        if (!name) { unmatchedKeys.push(key); continue; }
        if (prefilledNames.has(name)) continue;
        matchedKeys[key] = name;
        try {
          const f = form.getField(name);
          const type = f.constructor.name;
          if (type === "PDFTextField") {
            form.getTextField(name).setText(String(value));
            acroFilled++;
          } else if (type === "PDFCheckBox") {
            const cb = form.getCheckBox(name);
            const v = String(value).toLowerCase();
            if (v === "true" || v === "1" || v === "yes" || v === "on") cb.check();
            else cb.uncheck();
            acroFilled++;
          } else if (type === "PDFDropdown" || type === "PDFOptionList") {
            try { form.getDropdown(name).select(String(value)); acroFilled++; } catch (_) {}
          } else if (type === "PDFRadioGroup") {
            try { form.getRadioGroup(name).select(String(value)); acroFilled++; } catch (_) {}
          }
        } catch (_) { /* field not in form */ }
      }

      console.log("[fill-document] matched:", matchedKeys, "unmatched:", unmatchedKeys);
      (globalThis as any).__acroDebug = { acroFieldNames, matchedKeys, unmatchedKeys };

      if (acroFilled > 0 && flatten) form.flatten();
    } catch (_) { /* no form present */ }

    let filled = acroFilled;
    let method: "acroform" | "overlay" | "summary" = acroFilled > 0 ? "acroform" : "overlay";

    // Build a label->value map from detected fields if available, else fall back to keys provided.
    const summaryEntries: Array<{ label: string; value: string }> = [];

    if (acroFilled === 0) {
      const fieldsByName = new Map<string, any>();
      const fieldsById = new Map<string, any>();
      for (const f of fields ?? []) {
        fieldsByName.set(f.field_name, f);
        fieldsById.set(f.id, f);
      }

      let overlayDrawn = 0;
      const usedKeys = new Set<string>();

      for (const f of fields ?? []) {
        const value = field_values[f.field_name] ?? field_values[f.id];
        if (value == null || value === "") continue;
        usedKeys.add(f.field_name);
        usedKeys.add(f.id);
        summaryEntries.push({ label: f.field_name, value: String(value) });

        const bbox = f.bbox as { x: number; y: number; w: number; h: number } | null;
        if (!bbox) continue;
        const pageIndex = Math.max(0, (f.page_number ?? 1) - 1);
        const page = pages[pageIndex];
        if (!page) continue;
        const { width: pw, height: ph } = page.getSize();
        const x = bbox.x * pw;
        const y = ph - (bbox.y + bbox.h) * ph;
        const fontSize = Math.max(8, Math.min(14, bbox.h * ph * 0.7));
        page.drawText(String(value), {
          x: x + 2,
          y: y + 2,
          size: fontSize,
          font: helv,
          color: rgb(0, 0, 0),
        });
        overlayDrawn++;
      }

      // Include any extra values the client sent that didn't map to a detected field
      for (const [k, v] of Object.entries(field_values)) {
        if (v == null || v === "") continue;
        if (usedKeys.has(k)) continue;
        summaryEntries.push({ label: k, value: String(v) });
      }

      // If nothing was drawn on the original pages, append a summary page so values are visible.
      if (overlayDrawn === 0 && summaryEntries.length > 0) {
        const lastPage = pages[pages.length - 1];
        const size = lastPage ? lastPage.getSize() : { width: 595, height: 842 };
        const summary = pdf.addPage([size.width, size.height]);
        const margin = 48;
        let cursorY = size.height - margin;
        const titleSize = 18;
        const labelSize = 11;
        const valueSize = 12;
        const lineGap = 8;

        summary.drawText("Filled fields", {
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
      }

      filled += summaryEntries.length;
    }

    console.log("[fill-document]", {
      document_id,
      received_keys: Object.keys(field_values).length,
      method,
      filled,
    });

    const outBytes = await pdf.save();
    const outPath = `filled/${document_id}.pdf`;
    const { error: upErr } = await supabase.storage
      .from("documents")
      .upload(outPath, outBytes, { contentType: "application/pdf", upsert: true });
    if (upErr) return json({ error: "Upload failed: " + upErr.message }, 500);

    const { data: signed } = await supabase.storage
      .from("documents")
      .createSignedUrl(outPath, 60 * 60);

    await supabase
      .from("documents")
      .update({ status: "filled", fields_filled: filled })
      .eq("id", document_id);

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
      fields_filled: filled,
      method,
      acro_field_names: debug.acroFieldNames ?? [],
      matched_keys: debug.matchedKeys ?? {},
      unmatched_keys: debug.unmatchedKeys ?? [],
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    console.error("[fill-document] fatal error", { message, documentIdForFallback });

    // Try to return the original PDF as a signed URL so the client can still proceed.
    try {
      if (supabaseForFallback && documentIdForFallback) {
        const { data: doc } = await supabaseForFallback
          .from("documents")
          .select("file_path")
          .eq("id", documentIdForFallback)
          .single();
        if (doc?.file_path) {
          const { data: signed } = await supabaseForFallback.storage
            .from("documents")
            .createSignedUrl(doc.file_path, 60 * 60);
          if (signed?.signedUrl) {
            return json({
              partial: true,
              error: message,
              filled_url: signed.signedUrl,
              file_path: doc.file_path,
              fields_filled: 0,
              method: "fallback_original",
            }, 200);
          }
        }
      }
    } catch (fallbackErr) {
      console.error("[fill-document] fallback failed", fallbackErr);
    }

    return json({ partial: true, error: message, filled_url: null }, 200);
  }
});
