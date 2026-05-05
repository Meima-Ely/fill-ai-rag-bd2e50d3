// Lightweight RAG scoring used to rank retrieved chunks by relevance.

const STOPWORDS = new Set([
  "the", "a", "an", "of", "to", "in", "on", "and", "or", "is", "are",
  "le", "la", "les", "de", "du", "des", "et", "ou", "un", "une",
]);

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function tokenize(s: string): string[] {
  return normalize(s)
    .split(/[^a-z0-9]+/i)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function scoreChunk(query: string, content: string): number {
  if (!query || !query.trim() || !content) return 0;
  const qTokens = tokenize(query);
  if (qTokens.length === 0) return 0;
  const cTokens = new Set(tokenize(content));
  let hits = 0;
  for (const t of qTokens) if (cTokens.has(t)) hits++;
  let score = hits / qTokens.length;
  if (normalize(content).includes(normalize(query.trim()))) {
    score = Math.min(1, score + 0.3);
  }
  return Math.max(0, Math.min(1, score));
}

export interface RankedChunk<T = unknown> {
  chunk: T;
  score: number;
}

export function rankChunks<T extends { content: string }>(
  query: string,
  chunks: T[],
): RankedChunk<T>[] {
  return chunks
    .map((chunk) => ({ chunk, score: scoreChunk(query, chunk.content) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
}
