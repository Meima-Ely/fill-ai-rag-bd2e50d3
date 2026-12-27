// E-mails aux couleurs de l'entreprise (logo, couleur principale, coordonnées).
// Utilisé pour : demande de signature, relance, confirmation après signature.

export type Brand = {
  company_name?: string;
  logo_url?: string;
  primary_color?: string;
  address?: string;
  phone?: string;
  website?: string;
  legal_mentions?: string;
};

// deno-lint-ignore no-explicit-any
export async function loadBrand(supabase: any, userId: string): Promise<Brand> {
  try {
    const { data } = await supabase
      .from("workspaces")
      .select("brand_config")
      .eq("user_id", userId)
      .maybeSingle();
    return (data?.brand_config ?? {}) as Brand;
  } catch {
    return {};
  }
}

export function companyOf(brand: Brand): string {
  return brand.company_name?.trim() || "FillAI";
}

export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function hex(c?: string): string {
  const v = (c ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(v) ? v : "#0070e8";
}

function rgb(h: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

// Mélange la couleur avec du blanc (0 = couleur, 1 = blanc).
function tint(h: string, amount: number): string {
  const [r, g, b] = rgb(h).map((x) => Math.round(x + (255 - x) * amount));
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// Texte blanc ou foncé selon la couleur du bouton.
function onColor(h: string): string {
  const [r, g, b] = rgb(h);
  return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? "#0f172a" : "#ffffff";
}

function webLink(url?: string): string {
  const u = (url ?? "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

export type EmailContent = {
  preheader: string;           // aperçu affiché dans la boîte de réception
  title: string;               // grand titre
  intro: string;               // HTML déjà sûr (utiliser esc() pour les valeurs)
  docName?: string;            // carte « document »
  docSubtitle?: string;
  message?: string | null;     // message de l'expéditeur (texte brut)
  steps?: string[];            // étapes numérotées
  buttonLabel?: string;
  buttonUrl?: string | null;
  showLinkFallback?: boolean;
  note?: string;               // petite note (sécurité, validité…)
  lang?: "fr" | "ar";          // "ar" = e-mail en arabe, de droite à gauche
};

export function brandedEmail(brand: Brand, c: EmailContent): { html: string; text: string } {
  const ar = c.lang === "ar";
  const dir = ar ? "rtl" : "ltr";
  const start = ar ? "right" : "left";
  const T = ar
    ? { messageOf: "رسالة من", fallback: "الزر لا يعمل؟ انسخ هذا الرابط:", powered: "توقيع إلكتروني آمن · FillAI", doc: "المستند", link: "الرابط" }
    : { messageOf: "Message de", fallback: "Le bouton ne fonctionne pas ? Copiez ce lien :", powered: "Signature électronique sécurisée · FillAI", doc: "Document", link: "Lien" };
  const fontFamily = ar
    ? "Tahoma,'Segoe UI','Geeza Pro','Noto Naskh Arabic',Arial,sans-serif"
    : "'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const primary = hex(brand.primary_color);
  const soft = tint(primary, 0.9);
  const btnText = onColor(primary);
  const company = esc(companyOf(brand));
  const logo = (brand.logo_url ?? "").trim();
  const site = webLink(brand.website);

  const header = logo
    ? `<img src="${esc(logo)}" alt="${company}" style="display:block;margin:0 auto;max-height:64px;max-width:220px;border:0;" />`
    : `<div style="font-size:24px;font-weight:800;color:${primary};letter-spacing:-0.3px;">${company}</div>`;

  const docCard = c.docName
    ? `<table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" style="background:${soft};border-radius:12px;margin:24px 0;">
        <tr>
          <td width="64" style="padding:18px ${ar ? "18px 18px 0" : "0 18px 18px"};vertical-align:middle;">
            <div style="width:46px;height:46px;border-radius:12px;background:${primary};color:${btnText};font-size:12px;font-weight:700;letter-spacing:1px;line-height:46px;text-align:center;font-family:Arial,sans-serif;">PDF</div>
          </td>
          <td style="padding:18px;vertical-align:middle;text-align:${start};">
            <div style="font-size:16px;font-weight:700;color:#0f172a;">${esc(c.docName)}</div>
            ${c.docSubtitle ? `<div style="font-size:13px;color:#64748b;margin-top:3px;">${esc(c.docSubtitle)}</div>` : ""}
          </td>
        </tr>
      </table>`
    : "";

  const message = c.message?.trim()
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
        <tr><td style="border-${start}:4px solid ${primary};background:#f8fafc;border-radius:${ar ? "8px 0 0 8px" : "0 8px 8px 0"};padding:14px 16px;text-align:${start};">
          <div style="font-size:12px;font-weight:700;color:${primary};${ar ? "" : "text-transform:uppercase;letter-spacing:0.6px;"}margin-bottom:6px;">${T.messageOf} ${company}</div>
          <div style="font-size:14px;line-height:1.6;color:#334155;white-space:pre-line;">${esc(c.message.trim())}</div>
        </td></tr>
      </table>`
    : "";

  const steps = c.steps?.length
    ? `<table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 26px;">
        ${c.steps.map((s, i) => `
        <tr>
          <td width="40" style="padding:6px 0;vertical-align:middle;">
            <div style="width:28px;height:28px;border-radius:50%;background:${soft};color:${primary};font-weight:700;font-size:13px;line-height:28px;text-align:center;">${i + 1}</div>
          </td>
          <td style="padding:6px 0;font-size:14px;color:#334155;vertical-align:middle;text-align:${start};">${esc(s)}</td>
        </tr>`).join("")}
      </table>`
    : "";

  const button = c.buttonUrl && c.buttonLabel
    ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center" style="margin:8px auto 8px;">
        <tr><td style="border-radius:10px;background:${primary};box-shadow:0 4px 14px ${tint(primary, 0.55)};">
          <a href="${esc(c.buttonUrl)}" style="display:inline-block;padding:15px 34px;font-size:16px;font-weight:700;color:${btnText};text-decoration:none;border-radius:10px;">${esc(c.buttonLabel)}</a>
        </td></tr>
      </table>`
    : "";

  const fallback = c.buttonUrl && c.showLinkFallback
    ? `<p style="font-size:12px;color:#94a3b8;text-align:center;margin:14px 0 0;line-height:1.5;">
        ${T.fallback}<br />
        <a href="${esc(c.buttonUrl)}" style="color:${primary};word-break:break-all;">${esc(c.buttonUrl)}</a>
      </p>`
    : "";

  const note = c.note
    ? `<p style="font-size:12px;color:#64748b;text-align:center;margin:22px 0 0;">${esc(c.note)}</p>`
    : "";

  const contact = [
    brand.address ? esc(brand.address) : "",
    [brand.phone ? `<span dir="ltr">${esc(brand.phone)}</span>` : "", site ? `<a href="${esc(site)}" dir="ltr" style="color:#64748b;text-decoration:none;">${esc(brand.website)}</a>` : ""]
      .filter(Boolean).join(" &nbsp;·&nbsp; "),
  ].filter(Boolean).map((l) => `<div style="margin-top:3px;">${l}</div>`).join("");

  const html = `<!DOCTYPE html>
<html lang="${ar ? "ar" : "fr"}" dir="${dir}"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${esc(c.title)}</title></head>
<body dir="${dir}" style="margin:0;padding:0;background:#eef2f6;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(c.preheader)}</div>
  <table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f6;padding:32px 12px;font-family:${fontFamily};">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,0.08);">
        <tr><td style="height:6px;background:${primary};line-height:6px;font-size:0;">&nbsp;</td></tr>
        <tr><td style="padding:30px 32px 22px;text-align:center;border-bottom:1px solid #eef2f6;">${header}</td></tr>
        <tr><td style="padding:32px 36px 34px;text-align:${start};">
          <h1 style="margin:0 0 12px;font-size:23px;line-height:1.4;color:#0f172a;">${esc(c.title)}</h1>
          <div style="font-size:15px;line-height:1.8;color:#475569;">${c.intro}</div>
          ${docCard}
          ${message}
          ${steps}
          ${button}
          ${fallback}
          ${note}
        </td></tr>
        <tr><td style="background:#f8fafc;padding:24px 32px;text-align:center;font-size:12px;line-height:1.5;color:#64748b;border-top:1px solid #eef2f6;">
          <div style="font-size:14px;font-weight:700;color:#0f172a;">${company}</div>
          ${contact}
          ${brand.legal_mentions ? `<div style="margin-top:10px;font-size:11px;color:#94a3b8;">${esc(brand.legal_mentions)}</div>` : ""}
        </td></tr>
      </table>
      <div style="font-size:11px;color:#94a3b8;margin-top:16px;font-family:${fontFamily};">${T.powered}</div>
    </td></tr>
  </table>
</body></html>`;

  const strip = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  const text = [
    c.title,
    "",
    strip(c.intro),
    c.docName ? `\n${T.doc} : ${c.docName}` : "",
    c.message?.trim() ? `\n${T.messageOf} ${companyOf(brand)} :\n${c.message.trim()}` : "",
    c.steps?.length ? "\n" + c.steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : "",
    c.buttonUrl ? `\n${c.buttonLabel ?? T.link} : ${c.buttonUrl}` : "",
    c.note ? `\n${c.note}` : "",
    `\n— ${companyOf(brand)}`,
    [brand.address, brand.phone, brand.website].filter(Boolean).join(" · "),
  ].filter((l) => l !== "").join("\n");

  return { html, text };
}

export function capitalize(name?: string): string {
  return (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
}
