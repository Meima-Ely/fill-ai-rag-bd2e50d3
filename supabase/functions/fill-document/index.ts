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

function json(body: unknown, _status = 200) {
  return new Response(JSON.stringify(body), {
    status: 200,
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

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Non autorisé" }, 401);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: userData, error: userErr } = await supabase.auth.getUser(
      authHeader.replace("Bearer ", ""),
    );
    if (userErr || !userData.user) return json({ error: "Jeton invalide" }, 401);
    const userId = userData.user.id;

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

    const body = (await req.json()) as FillBody;
    const { document_id, field_values, flatten = true } = body;
    if (!document_id || typeof field_values !== "object" || field_values === null) {
      return json({ error: "document_id et field_values sont requis" }, 400);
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
          const type = f.constructor.name;
          if (type === "PDFTextField") {
            form.getTextField(name).setText(value);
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

      if (acroFilled > 0 && flatten) form.flatten();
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
            const fontSize = Math.max(8, Math.min(12, rect.height * 0.7));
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
            page.drawText(drawValue, { x, y, size: fontSize, font: helv, color: rgb(0, 0, 0) });
            widgetDrawn++;
            console.log("[fill-document] widget overlay", { name, pageIndex, x, y, fontSize });
          }
          summaryEntries.push({ label: f?.field_name ?? name, value: String(value) });
        }
      } catch (e) {
        console.warn("[fill-document] widget overlay failed:", (e as Error).message);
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
