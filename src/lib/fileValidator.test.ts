import { describe, it, expect } from "vitest";
import { validateDocumentFile, sanitizeFilename, MAX_DOCUMENT_BYTES } from "./fileValidator";

const mk = (name: string, type: string, size: number) => ({ name, type, size });

describe("validateDocumentFile", () => {
  it("accepts a valid PDF", () => {
    expect(validateDocumentFile(mk("a.pdf", "application/pdf", 1024)).ok).toBe(true);
  });
  it("rejects file over 20MB", () => {
    const r = validateDocumentFile(mk("a.pdf", "application/pdf", MAX_DOCUMENT_BYTES + 1));
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/20MB/);
  });
  it("rejects non-PDF/DOCX files", () => {
    expect(validateDocumentFile(mk("a.exe", "application/x-msdownload", 100)).ok).toBe(false);
    expect(validateDocumentFile(mk("a.txt", "text/plain", 100)).ok).toBe(false);
  });
  it("rejects empty file", () => {
    expect(validateDocumentFile(mk("a.pdf", "application/pdf", 0)).ok).toBe(false);
  });
});

describe("sanitizeFilename", () => {
  it("removes path separators and unsafe chars", () => {
    expect(sanitizeFilename("../../etc/pa:ss?wd*.pdf")).toBe(".._.._etc_pa_ss_wd_.pdf");
  });
  it("strips control characters", () => {
    expect(sanitizeFilename("hello\x00\x1fworld.pdf")).toBe("helloworld.pdf");
  });
  it("trims leading dots and whitespace", () => {
    expect(sanitizeFilename("   ...secret.pdf   ")).toBe("secret.pdf");
  });
  it("caps at 255 chars while keeping the extension", () => {
    const long = "a".repeat(300) + ".pdf";
    const out = sanitizeFilename(long);
    expect(out.length).toBeLessThanOrEqual(255);
    expect(out.endsWith(".pdf")).toBe(true);
  });
  it("falls back to 'file' when empty", () => {
    expect(sanitizeFilename("   ")).toBe("file");
  });
});
