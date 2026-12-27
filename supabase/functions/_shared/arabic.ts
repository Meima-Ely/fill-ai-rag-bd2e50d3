// Arabe dans les PDF : police Naskh traditionnelle (Amiri) + écriture de droite à gauche.
// - fontkit 2 fait la mise en forme (liaisons, ligatures comme « الله », positions des lettres),
// - chaque lettre est placée à la position calculée par fontkit (pdf-lib seul ignore ces positions),
// - les chiffres et le texte latin restent de gauche à droite,
// - les parenthèses / guillemets sont inversés dans les passages arabes.
import * as fk from "npm:fontkit@2.0.4";
import {
  beginText, endText, PDFHexString, popGraphicsState, pushGraphicsState, rgb,
  setFillingColor, setFontAndSize, setTextMatrix, showText,
  type PDFDocument, type PDFFont, type PDFPage, type RGB,
} from "npm:pdf-lib@1.17.1";

const AR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
export const hasArabic = (s?: string | null): boolean => !!s && AR_RE.test(s);

// Amiri : Naskh traditionnel, proche de la police « Traditional Arabic » des contrats saoudiens.
const VERSION = "0.4.1";
const PKG = `@expo-google-fonts/amiri@${VERSION}`;
const FONT_URLS: Record<"regular" | "bold", string[]> = {
  regular: [
    `https://cdn.jsdelivr.net/npm/${PKG}/400Regular/Amiri_400Regular.ttf`,
    `https://unpkg.com/${PKG}/400Regular/Amiri_400Regular.ttf`,
  ],
  bold: [
    `https://cdn.jsdelivr.net/npm/${PKG}/700Bold/Amiri_700Bold.ttf`,
    `https://unpkg.com/${PKG}/700Bold/Amiri_700Bold.ttf`,
  ],
};

// Police fontkit associée à chaque police pdf-lib (pour la mise en forme et les positions)
// deno-lint-ignore no-explicit-any
const FK = new WeakMap<PDFFont, any>();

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
  // subset: false — le sous-ensemble de pdf-lib n'est pas compatible avec fontkit 2.
  const regular = await pdf.embedFont(r, { subset: false });
  const bold = await pdf.embedFont(b, { subset: false });
  // deno-lint-ignore no-explicit-any
  FK.set(regular, (fk as any).create(r));
  // deno-lint-ignore no-explicit-any
  FK.set(bold, (fk as any).create(b));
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

// Largeur d'un passage arabe, mise en forme comprise
function shapedWidth(font: PDFFont, text: string, size: number): number {
  const f = FK.get(font);
  if (!f) return font.widthOfTextAtSize(text, size);
  return (f.layout(text).advanceWidth * size) / f.unitsPerEm;
}

// Dessine un passage arabe lettre par lettre, aux positions calculées par fontkit
function drawShaped(page: PDFPage, font: PDFFont, text: string, x: number, y: number, size: number, color?: RGB, opacity?: number) {
  const f = FK.get(font);
  if (!f) {
    page.drawText(text, { x, y, size, font, color, opacity });
    return;
  }
  font.encodeText(text); // enregistre les lettres utilisées (largeurs + copier-coller)
  const run = f.layout(text);
  const scale = size / f.unitsPerEm;
  // deno-lint-ignore no-explicit-any
  (page as any).setFont(font);
  // deno-lint-ignore no-explicit-any
  const key = (page as any).fontKey;
  // deno-lint-ignore no-explicit-any
  const ops: any[] = [pushGraphicsState(), beginText(), setFillingColor(color ?? rgb(0, 0, 0)), setFontAndSize(key, size)];
  let cx = x;
  // deno-lint-ignore no-explicit-any
  run.glyphs.forEach((g: any, i: number) => {
    const p = run.positions[i];
    ops.push(
      setTextMatrix(1, 0, 0, 1, cx + p.xOffset * scale, y + p.yOffset * scale),
      showText(PDFHexString.of(g.id.toString(16).padStart(4, "0"))),
    );
    cx += p.xAdvance * scale;
  });
  ops.push(endText(), popGraphicsState());
  page.pushOperators(...ops);
  void opacity;
}

// Largeur d'un morceau gauche-à-droite, mesuré caractère par caractère (comme il est dessiné)
function ltrWidth(t: string, font: PDFFont, size: number): number {
  let w = 0;
  for (const ch of Array.from(t)) w += font.widthOfTextAtSize(ch, size);
  return w;
}

export function rtlWidth(text: string, font: PDFFont, size: number): number {
  return splitRuns(text).reduce(
    (w, r) => w + (r.ltr ? ltrWidth(r.text, font, size) : shapedWidth(font, mirror(r.text), size)),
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
      const w = shapedWidth(o.font, t, o.size);
      cursor -= w;
      if (t.trim()) drawShaped(page, o.font, t, cursor, o.y, o.size, o.color, o.opacity);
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

/** « الأحد 7/7/1448هـ » et « 27/12/2026م » (calendrier Umm al-Qura, chiffres occidentaux). */
export function saudiDates(d = new Date()): { weekday: string; hijri: string | null; gregorian: string } {
  const weekday = d.toLocaleDateString("ar-SA", { weekday: "long", timeZone: "Asia/Riyadh" });
  const gregorian = d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Riyadh" }) + "م";
  let hijri: string | null = null;
  try {
    const parts = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
      day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Riyadh",
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const day = get("day"), month = get("month"), year = get("year");
    if (day && month && year) hijri = `${day}/${month}/${year.replace(/\D/g, "")}هـ`;
  } catch (_) { /* calendrier indisponible : date grégorienne seule */ }
  return { weekday, hijri, gregorian };
}

/** Format de date JJ/MM/AAAA (chiffres occidentaux, comme sur les contrats saoudiens courants). */
export function todayNumeric(): string {
  return new Date().toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
}
