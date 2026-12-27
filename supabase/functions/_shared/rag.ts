// Recherche dans la base de connaissances (RAG) — fonctionne en arabe comme en français.

// Uniformise l'arabe : sans voyelles (tashkeel) ni tatweel, alef / ya / ta marbuta unifiés
export function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

const STOP = new Set([
  "les", "des", "une", "pour", "avec", "dans", "sur", "par", "the", "and", "est", "aux", "qui", "que",
  "في", "من", "الى", "علي", "عن", "مع", "هذا", "هذه", "التي", "الذي", "او", "ان", "كل", "بين",
]);

export function tokenize(s: string): string[] {
  return normalize(s)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t));
}

export type RagChunk = {
  id: string;
  content: string;
  source_id: string;
  source_name: string;
  chunk_index: number;
  similarity: number;
};

function scoreText(query: string[], text: string): number {
  if (query.length === 0) return 0;
  const lower = normalize(text);
  let hits = 0;
  for (const q of query) if (lower.includes(q)) hits++;
  return hits / query.length;
}

// deno-lint-ignore no-explicit-any
async function loadChunks(supabase: any, userId: string): Promise<RagChunk[]> {
  const { data, error } = await supabase
    .from("rag_chunks")
    .select("id, content, source_id, chunk_index, rag_sources(name)")
    .eq("user_id", userId)
    .limit(4000);
  if (error) throw error;
  // deno-lint-ignore no-explicit-any
  return (data ?? []).map((c: any) => ({
    id: c.id,
    content: c.content,
    source_id: c.source_id,
    source_name: c.rag_sources?.name ?? "Source",
    chunk_index: c.chunk_index ?? 0,
    similarity: 0,
  }));
}

/** Les meilleurs extraits pour une recherche (page « Base de connaissances »). */
// deno-lint-ignore no-explicit-any
export async function searchChunks(supabase: any, userId: string, query: string, limit = 8): Promise<RagChunk[]> {
  const tokens = tokenize(query);
  const chunks = await loadChunks(supabase, userId);
  return chunks
    .map((c) => ({ ...c, similarity: scoreText(tokens, `${c.source_name} ${c.content}`) }))
    .filter((c) => c.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

export type Reference = { name: string; text: string };

/**
 * Documents de référence pour rédiger un document : on choisit les sources les plus proches
 * de la demande (ex. le modèle de contrat validé par l'avocat de l'entreprise) et on renvoie
 * leur texte dans l'ordre, pour que l'IA suive leur structure et leur formulation.
 */
// deno-lint-ignore no-explicit-any
export async function findReferences(supabase: any, userId: string, query: string, maxChars = 12000): Promise<Reference[]> {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const chunks = await loadChunks(supabase, userId);
  if (chunks.length === 0) return [];

  // Score par source : meilleurs extraits + bonus si le nom ressemble à un modèle de document
  const bySource = new Map<string, { name: string; chunks: RagChunk[]; score: number }>();
  for (const c of chunks) {
    const s = scoreText(tokens, c.content);
    const entry = bySource.get(c.source_id) ?? { name: c.source_name, chunks: [], score: 0 };
    entry.chunks.push(c);
    entry.score = Math.max(entry.score, s);
    bySource.set(c.source_id, entry);
  }
  for (const e of bySource.values()) {
    const n = normalize(e.name);
    if (/نموذج|قالب|template|modele|modèle|model/.test(n)) e.score += 0.25;
    e.score += scoreText(tokens, e.name) * 0.5;
  }
  const ranked = [...bySource.values()].filter((e) => e.score >= 0.2).sort((a, b) => b.score - a.score);

  const refs: Reference[] = [];
  let used = 0;
  for (const e of ranked.slice(0, 2)) {
    // Les extraits se chevauchent de 100 caractères (voir index-rag) : on retire ce chevauchement
    const text = e.chunks
      .sort((a, b) => a.chunk_index - b.chunk_index)
      .map((c, k) => (k === 0 ? c.content : c.content.slice(100)))
      .join("");
    const room = maxChars - used;
    if (room < 800) break;
    refs.push({ name: e.name, text: text.slice(0, room) });
    used += Math.min(text.length, room);
  }
  return refs;
}
