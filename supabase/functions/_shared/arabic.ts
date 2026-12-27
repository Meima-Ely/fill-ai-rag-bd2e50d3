// Arabe dans les PDF : police Cairo + écriture de droite à gauche.
// - fontkit 2 fait la liaison des lettres et inverse les mots arabes,
// - ce module remet les chiffres et le texte latin dans le bon sens
//   et inverse les parenthèses / guillemets dans les passages arabes.
import * as fk from "npm:fontkit@2.0.4";
import type { PDFDocument, PDFFont, PDFPage, RGB } from "npm:pdf-lib@1.17.1";

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const hasArabic = (s?: string | null): boolean => !!s && AR_RE.test(s);

const VERSION = "0.4.2";
const FONT_URLS: Record<"regular" | "bold", string[]> = {
  regular: [
    `https://cdn.jsdelivr.net/npm/@expo-google-fonts/cairo@${VERSION}/400Regular/Cairo_400Regular.ttf`,
    `https://unpkg.com/@expo-google-fonts/cairo@${VERSION}/400Regular/Cairo_400Regular.ttf`,
  ],
  bold: [
    `https://cdn.jsdelivr.net/npm/@expo-google-fonts/cairo@${VERSION}/700Bold/Cairo_700Bold.ttf`,
    `https://unpkg.com/@expo-google-fonts/cairo@${VERSION}/700Bold/Cairo_700Bold.ttf`,
  ],
};

const cache = new Map<string, Uint8Array>();

async function fontBytes(kind: "regular" | "bold"): Promise<Uint8Array> {
  const hit = cache.get(kind);
  if (hit) return hit;
  const local = Deno.env.get(kind === "regular" ? "ARABIC_FONT_REGULAR_PATH" : "ARABIC_FONT_BOLD_PATH");
  if (local) {
    const b = await Deno.readFile(local);
    cache.set(kind, b);
    return b;
  }
  let lastErr = "";
  for (const url of FONT_URLS[kind]) {
    try {
      const r = await fetch(url);
      if (!r.ok) { lastErr = `${url} -> ${r.status}`; continue; }
      const b = new Uint8Array(await r.arrayBuffer());
      cache.set(kind, b);
      return b;
    } catch (e) {
      lastErr = `${url} -> ${(e as Error).message}`;
    }
  }
  throw new Error(`Police arabe introuvable (${lastErr})`);
}

export async function embedArabicFonts(pdf: PDFDocument): Promise<{ regular: PDFFont; bold: PDFFont }> {
  // deno-lint-ignore no-explicit-any
  pdf.registerFontkit({ create: (b: Uint8Array) => (fk as any).create(b) } as any);
  const [r, b] = await Promise.all([fontBytes("regular"), fontBytes("bold")]);
  // subset: false — le sous-ensemble de pdf-lib n'est pas compatible avec fontkit 2 (police ~95 Ko).
  const regular = await pdf.embedFont(r, { subset: false });
  const bold = await pdf.embedFont(b, { subset: false });
  return { regular, bold };
}

// Morceaux de gauche à droite à l'intérieur d'une ligne arabe : chiffres, latin, e-mails, dates…
const LTR_RUN = /\+?[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9][A-Za-z0-9\u0660-\u0669\u06F0-\u06F9@._\-+/:,%#&'’\u066B\u066C]*(?:\s+[A-Za-z0-9\u0660-\u0669\u06F0-\u06F9][A-Za-z0-9\u0660-\u0669\u06F0-\u06F9@._\-+/:,%#&'’\u066B\u066C]*)*/g;

const MIRROR: Record<string, string> = {
  "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{",
  "«": "»", "»": "«", "<": ">", ">": "<", "‹": "›", "›": "‹",
};
const mirror = (s: string) => s.replace(/[()[\]{}«»<>‹›]/g, (c) => MIRROR[c] ?? c);

type Run = { text: string; ltr: boolean };

export function splitRuns(line: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const m of line.matchAll(LTR_RUN)) {
    const i = m.index ?? 0;
    if (i > last) runs.push({ text: line.slice(last, i), ltr: false });
    runs.push({ text: m[0], ltr: true });
    last = i + m[0].length;
  }
  if (last < line.length) runs.push({ text: line.slice(last), ltr: false });
  return runs.filter((r) => r.text.length > 0);
}

// Largeur d'un morceau gauche-à-droite, mesuré caractère par caractère (comme il est dessiné)
function ltrWidth(t: string, font: PDFFont, size: number): number {
  let w = 0;
  for (const ch of Array.from(t)) w += font.widthOfTextAtSize(ch, size);
  return w;
}

export function rtlWidth(text: string, font: PDFFont, size: number): number {
  return splitRuns(text).reduce(
    (w, r) => w + (r.ltr ? ltrWidth(r.text, font, size) : font.widthOfTextAtSize(mirror(r.text), size)),
    0,
  );
}

/** Dessine une ligne de droite à gauche ; `xRight` = bord droit du texte. */
export function drawRtl(
  page: PDFPage,
  text: string,
  o: { xRight: number; y: number; size: number; font: PDFFont; color?: RGB; opacity?: number },
) {
  let cursor = o.xRight;
  for (const r of splitRuns(text)) {
    if (r.ltr) {
      // Chiffres / latin : dessinés caractère par caractère de gauche à droite,
      // pour que le moteur de police ne les remette pas dans l'ordre arabe (« +966 55 … »).
      const w = ltrWidth(r.text, o.font, o.size);
      cursor -= w;
      let x = cursor;
      for (const ch of Array.from(r.text)) {
        const cw = o.font.widthOfTextAtSize(ch, o.size);
        if (ch.trim()) page.drawText(ch, { x, y: o.y, size: o.size, font: o.font, color: o.color, opacity: o.opacity });
        x += cw;
      }
    } else {
      const t = mirror(r.text);
      const w = o.font.widthOfTextAtSize(t, o.size);
      cursor -= w;
      if (t.trim()) page.drawText(t, { x: cursor, y: o.y, size: o.size, font: o.font, color: o.color, opacity: o.opacity });
    }
  }
}

/** Coupe un paragraphe en lignes (ordre logique) pour une largeur donnée. */
export function wrapRtl(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const out: string[] = [];
  for (const para of String(text ?? "").split(/\n/)) {
    const words = para.split(/[ \t]+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (rtlWidth(test, font, size) > maxW && line) {
        out.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    out.push(line);
  }
  return out;
}

/** Format de date JJ/MM/AAAA (chiffres occidentaux, comme sur les contrats saoudiens courants). */
export function todayNumeric(): string {
  return new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
}
