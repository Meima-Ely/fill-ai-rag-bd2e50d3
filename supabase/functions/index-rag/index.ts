// Index a RAG source: download file, extract text, chunk, store chunks
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10MB safety cap for inline AI extraction

function chunkText(text: string, size = 800, overlap = 100): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let i = 0;
  while (i < clean.length) {
    chunks.push(clean.slice(i, i + size));
    i += size - overlap;
  }
  return chunks;
}

/** Stack-safe base64 encoder for Uint8Array. */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x2000; // 8KB
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice) as number[]);
  }
  return btoa(binary);
}

async function extractText(
  bytes: Uint8Array,
  mime: string,
  name: string,
): Promise<string> {
  const lower = name.toLowerCase();
  if (
    mime.startsWith("text/") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".json") ||
    lower.endsWith(".md")
  ) {
    return new TextDecoder().decode(bytes);
  }

  const isPdf = mime === "application/pdf" || lower.endsWith(".pdf");
  if (!isPdf) {
    // DOCX / XLSX / images not supported in this pass.
    return "";
  }

  const apiKey = Deno.env.get("LOVABLE_API_KEY");
  if (!apiKey) {
    throw new Error("LOVABLE_API_KEY non configurée");
  }

  const b64 = bytesToBase64(bytes);
  const dataUrl = `data:application/pdf;base64,${b64}`;

  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text:
                "Extract all readable text from this PDF document. Output plain text only, no commentary, preserve paragraph breaks.",
            },
            {
              type: "file",
              file: { filename: name || "document.pdf", file_data: dataUrl },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.error("AI gateway extraction failed", res.status, body.slice(0, 500));
    if (res.status === 429) {
      throw new Error("Limite de requêtes IA atteinte. Réessayez dans un instant.");
    }
    if (res.status === 402) {
      throw new Error("Crédits IA épuisés. Ajoutez des crédits dans les paramètres.");
    }
    throw new Error(`Extraction IA échouée (${res.status})`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await userClient.auth.getUser();
    const user = userData.user;
    if (!user) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { source_id } = await req.json();
    if (!source_id) {
      return new Response(JSON.stringify({ error: "source_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // RAG source limit (Free=3 max, Pro=unlimited)
    const { checkRagSourcesLimit } = await import("../_shared/entitlements.ts");
    const ragLimit = await checkRagSourcesLimit(user.id, "sandbox");
    if (!ragLimit.allowed) {
      return new Response(JSON.stringify({
        error: "upgrade_required",
        message: `Free plan limited to ${ragLimit.quota} RAG sources. Upgrade to Pro for unlimited sources.`,
      }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { data: source, error: srcErr } = await supabase
      .from("rag_sources")
      .select("*")
      .eq("id", source_id)
      .eq("user_id", user.id)
      .single();

    if (srcErr || !source) {
      return new Response(JSON.stringify({ error: "Source introuvable" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: file, error: dlErr } = await supabase.storage
      .from("rag-sources")
      .download(source.file_path);

    if (dlErr || !file) {
      console.error("Download failed", dlErr);
      throw new Error(dlErr?.message ?? "Download failed");
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = file.type || "";
    const isPdf = mime === "application/pdf" || source.name?.toLowerCase().endsWith(".pdf");

    if (isPdf && bytes.byteLength > MAX_PDF_BYTES) {
      await supabase
        .from("rag_sources")
        .update({ status: "failed", chunks_count: 0 })
        .eq("id", source_id);
      return new Response(
        JSON.stringify({
          error: "PDF trop volumineux pour l'indexation. Réduisez ou découpez le fichier (max 10 Mo).",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let text = "";
    try {
      text = await extractText(bytes, mime, source.name);
    } catch (e) {
      console.error("extractText failed", e);
      await supabase
        .from("rag_sources")
        .update({ status: "failed", chunks_count: 0 })
        .eq("id", source_id);
      const msg = e instanceof Error ? e.message : String(e);
      return new Response(JSON.stringify({ error: msg }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const chunks = chunkText(text);

    if (chunks.length === 0) {
      await supabase
        .from("rag_sources")
        .update({ status: "failed", chunks_count: 0 })
        .eq("id", source_id);
      return new Response(
        JSON.stringify({
          error: "Aucun texte n'a pu être extrait de ce document.",
        }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const rows = chunks.map((content, idx) => ({
      source_id,
      user_id: user.id,
      chunk_index: idx,
      content,
      metadata: { source_name: source.name },
    }));
    const { error: insErr } = await supabase.from("rag_chunks").insert(rows);
    if (insErr) {
      console.error("Insert chunks failed", insErr);
      throw insErr;
    }

    await supabase
      .from("rag_sources")
      .update({ status: "ready", chunks_count: chunks.length })
      .eq("id", source_id);

    return new Response(
      JSON.stringify({ ok: true, chunks: chunks.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("index-rag error", e);
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
