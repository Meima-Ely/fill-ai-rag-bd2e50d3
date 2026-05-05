import { describe, it, expect } from "vitest";
import { scoreChunk, rankChunks } from "./ragScoring";

describe("scoreChunk", () => {
  it("returns 0 for empty query", () => {
    expect(scoreChunk("", "anything goes here")).toBe(0);
    expect(scoreChunk("   ", "anything goes here")).toBe(0);
  });
  it("returns high score for exact match", () => {
    const s = scoreChunk("company siret number", "Our company SIRET number is 12345");
    expect(s).toBeGreaterThanOrEqual(0.9);
  });
  it("returns 0 for unrelated content", () => {
    expect(scoreChunk("quantum physics", "the dog jumps over the fence")).toBe(0);
  });
  it("is case- and accent-insensitive", () => {
    expect(scoreChunk("siège social", "Siege Social Paris")).toBeGreaterThan(0);
  });
});

describe("rankChunks", () => {
  it("scores multiple candidates and returns ranked list", () => {
    const chunks = [
      { id: "a", content: "completely unrelated text" },
      { id: "b", content: "company SIRET number is here" },
      { id: "c", content: "siret partial match" },
    ];
    const ranked = rankChunks("siret company", chunks);
    expect(ranked.length).toBeGreaterThanOrEqual(2);
    expect(ranked[0].chunk.id).toBe("b");
    // unrelated chunk is excluded
    expect(ranked.find((r) => r.chunk.id === "a")).toBeUndefined();
  });
});
