// Envoi d'e-mails par l'API Resend en direct (sans passerelle Lovable).
//
// Variables d'environnement (secrets Supabase) :
//   RESEND_API_KEY  (obligatoire)  clé créée sur https://resend.com/api-keys
//   EMAIL_FROM      (facultatif)   adresse d'expédition. Défaut : onboarding@resend.dev
//                                  Sans domaine vérifié chez Resend, cette adresse par
//                                  défaut ne peut écrire qu'à l'e-mail de ton compte Resend.
//   APP_URL         (facultatif)   adresse de l'application, utilisée dans les liens
//                                  envoyés (signature, invitation). Défaut : http://localhost:8080

const RESEND_API = "https://api.resend.com";

export function emailConfigured(): boolean {
  return !!Deno.env.get("RESEND_API_KEY");
}

export function fromAddress(displayName = "FillAI"): string {
  const addr = Deno.env.get("EMAIL_FROM") || "onboarding@resend.dev";
  const name = String(displayName).replace(/[<>"\r\n]/g, "").trim() || "FillAI";
  return `${name} <${addr}>`;
}

export function appUrl(): string {
  return (Deno.env.get("APP_URL") || "http://localhost:8080").replace(/\/+$/, "");
}

/** POST vers l'API Resend, par exemple resendFetch("/emails", { from, to, subject, html }). */
export async function resendFetch(path: string, payload: Record<string, unknown>): Promise<Response> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) {
    return new Response(JSON.stringify({ message: "RESEND_API_KEY manquante dans les secrets Supabase" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  return await fetch(`${RESEND_API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(payload),
  });
}
