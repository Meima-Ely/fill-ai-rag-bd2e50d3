// File upload validation: size, MIME type, filename sanitization.

export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024; // 20MB
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB

export const ALLOWED_DOC_MIME = new Set<string>([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export const ALLOWED_IMAGE_MIME = new Set<string>([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

interface FileLike {
  name: string;
  size: number;
  type: string;
}

export function validateDocumentFile(file: FileLike): ValidationResult {
  if (!file) return { ok: false, error: "No file provided" };
  if (!ALLOWED_DOC_MIME.has(file.type)) {
    return { ok: false, error: "Only PDF and DOCX files are allowed" };
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: "File exceeds 20MB limit" };
  }
  if (file.size <= 0) {
    return { ok: false, error: "File is empty" };
  }
  return { ok: true };
}

export function validateImageFile(file: FileLike): ValidationResult {
  if (!file) return { ok: false, error: "No file provided" };
  if (!ALLOWED_IMAGE_MIME.has(file.type)) {
    return { ok: false, error: "Unsupported image type" };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image exceeds 5MB limit" };
  }
  return { ok: true };
}

/** Strip path separators, control chars, and unsafe characters. Cap at 255. */
export function sanitizeFilename(name: string): string {
  if (typeof name !== "string") return "file";
  let n = name.replace(/[\x00-\x1f\x7f]/g, "");
  n = n.replace(/[\\/:*?"<>|]/g, "_");
  n = n.replace(/\s+/g, " ").trim();
  n = n.replace(/^\.+/, "");
  if (n.length === 0) n = "file";
  if (n.length > 255) {
    const dot = n.lastIndexOf(".");
    if (dot > 0 && n.length - dot <= 10) {
      const ext = n.slice(dot);
      n = n.slice(0, 255 - ext.length) + ext;
    } else {
      n = n.slice(0, 255);
    }
  }
  return n;
}
