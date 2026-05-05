// Field validators with checksum-aware logic for SIRET, IBAN, etc.

export function validateEmail(value: string): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim();
  if (v.length === 0 || v.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

export function validateHexColor(value: string): boolean {
  return typeof value === "string" && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

export function validateHttpsUrl(value: string): boolean {
  if (typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Validate a French SIRET (14 digits, Luhn checksum). */
export function validateSiret(value: string): boolean {
  if (typeof value !== "string") return false;
  const digits = value.replace(/\s+/g, "");
  if (!/^\d{14}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = digits.charCodeAt(13 - i) - 48;
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/** Validate an IBAN using mod-97 checksum. */
export function validateIban(value: string): boolean {
  if (typeof value !== "string") return false;
  const v = value.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(v)) return false;
  const rearranged = v.slice(4) + v.slice(0, 4);
  let numeric = "";
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) numeric += ch;
    else if (code >= 65 && code <= 90) numeric += String(code - 55);
    else return false;
  }
  // Compute mod 97 in chunks to avoid bigint
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    const part = String(remainder) + numeric.slice(i, i + 7);
    remainder = Number(part) % 97;
  }
  return remainder === 1;
}
