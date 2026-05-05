// Build branded HTML emails with safe escaping and sensible defaults.

export interface BrandConfig {
  company?: string;
  primaryColor?: string;
  logoUrl?: string;
  signature?: string;
  footer?: string;
}

const DEFAULTS = {
  company: "FillAI",
  primaryColor: "#4F46E5",
  signature: "Sent with FillAI",
  footer: "You are receiving this email from FillAI.",
};

export function escapeHtml(value: string): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isValidHex(c?: string): c is string {
  return !!c && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(c);
}

export interface BuildEmailInput {
  subject: string;
  body: string;
  brand?: BrandConfig;
}

export function buildEmailHtml({ subject, body, brand }: BuildEmailInput): string {
  const company = escapeHtml(brand?.company?.trim() || DEFAULTS.company);
  const color = isValidHex(brand?.primaryColor) ? brand!.primaryColor! : DEFAULTS.primaryColor;
  const signature = escapeHtml(brand?.signature?.trim() || DEFAULTS.signature);
  const footer = escapeHtml(brand?.footer?.trim() || DEFAULTS.footer);
  const safeSubject = escapeHtml(subject || "");
  const safeBody = escapeHtml(body || "").replace(/\n/g, "<br/>");

  return `<!doctype html>
<html><head><meta charset="utf-8"/><title>${safeSubject}</title></head>
<body style="margin:0;padding:0;font-family:system-ui,Arial,sans-serif;background:#f6f7f9;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7f9;padding:24px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;">
        <tr><td style="background:${color};color:#ffffff;padding:20px 24px;font-size:18px;font-weight:600;">${company}</td></tr>
        <tr><td style="padding:24px;color:#111827;font-size:15px;line-height:1.5;">${safeBody}</td></tr>
        <tr><td style="padding:0 24px 24px;color:#374151;font-size:14px;">${signature}</td></tr>
        <tr><td style="background:#f3f4f6;padding:16px 24px;color:#6b7280;font-size:12px;">${footer}</td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}
