// Simple keyword/TF similarity search across user's RAG chunks
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9àâäéèêëïîôöùûüç\s]/gi, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2);
}

function score(query: string[], text: string): number {
  if (query.length === 0) return 0;
  const lower = text.toLowerCase();
  let hits = 0;
  for (const q of query) if (lower.includes(q)) hits++;
  return hits / query.length;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { query, limit = 8 } = await req.json();
    if (!query || typeof query !== "string") {
      return new Response(JSON.stringify({ error: "query required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: chunks, error } = await supabase
      .from("rag_chunks")
      .select("id, content, source_id, rag_sources(name)")
      .limit(2000);
    if (error) throw error;

    const tokens = tokenize(query);
    const scored = (chunks ?? [])
      .map((c: any) => ({
        id: c.id,
        content: c.content,
        source_id: c.source_id,
        source_name: c.rag_sources?.name ?? "Source",
        similarity: score(tokens, c.content),
      }))
      .filter((c) => c.similarity > 0)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);

    return new Response(JSON.stringify({ results: scored, tokens }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
