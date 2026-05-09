import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type ProfileRow = Record<string, string | null> & {
  custom_fields?: Record<string, string> | null;
};

function matchProfileValue(fieldName: string, profile: ProfileRow): string | null {
  const n = normalize(fieldName);
  const has = (...terms: string[]) => terms.some((t) => n.includes(t));
  const v = (k: string) => {
    const x = profile?.[k];
    return typeof x === "string" && x.trim() ? x.trim() : null;
  };

  // Custom fields direct lookup
  const cf = profile?.custom_fields ?? {};
  for (const [k, val] of Object.entries(cf)) {
    if (val && normalize(k) === n) return String(val);
  }

  const isCompany = has("entreprise", "societe", "company", "siege social", "raison sociale", "professionnel", "pro");

  if (has("siret")) return v("siret");
  if (has("vat", "tva")) return v("tva_number");
  if (has("iban")) return v("iban");
  if (has("representant legal", "legal representative", "legal rep")) {
    const rep = v("company_legal_rep");
    if (rep) return rep;
    const f = v("first_name"); const l = v("last_name");
    return [f, l].filter(Boolean).join(" ") || null;
  }
  if (has("site web", "website", "site internet") || /\burl\b/.test(n)) return v("company_website");
  if (has("raison sociale", "nom entreprise", "nom societe", "company name") || (isCompany && /\bnom\b/.test(n))) return v("company");

  if (has("given name", "first name", "firstname", "prenom")) return v("first_name");
  if (has("family name", "last name", "surname", "lastname") || (!isCompany && /\bnom\b/.test(n))) return v("last_name");
  if (has("full name") || n === "name" || n === "nom complet") {
    const f = v("first_name"); const l = v("last_name");
    return [f, l].filter(Boolean).join(" ") || null;
  }
  if (has("email", "e mail", "courriel")) return isCompany ? (v("company_email") ?? v("email")) : v("email");
  if (has("phone", "tel", "mobile", "telephone")) return isCompany ? (v("company_phone") ?? v("phone")) : v("phone");
  if (has("postal", "zip", "code postal") || /\bcp\b/.test(n)) return v("postal_code");
  if (has("city", "town", "ville")) return v("city");
  if (has("country", "pays")) return v("country");
  if (has("address", "street", "adresse", "rue")) return isCompany ? (v("company_address") ?? v("address")) : v("address");
  if (has("company", "societe", "entreprise", "employer")) return v("company");
  if (has("job title", "position", "poste", "fonction", "job")) return v("job_title");

  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: userData } = await supabase.auth.getUser(authHeader.replace("Bearer ", ""));
    if (!userData.user) {
      return new Response(JSON.stringify({ error: "Jeton invalide" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const fieldName: string = body.field_name;
    const fieldType: string = body.field_type ?? "text";
    const documentName: string = body.document_name ?? "document";
    if (!fieldName) {
      return new Response(JSON.stringify({ error: "field_name required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // 1. Load user profile
    const { data: profile } = await supabase
      .from("user_profiles")
      .select(
        "first_name,last_name,email,phone,address,city,postal_code,country,company,job_title,siret,tva_number,iban,company_legal_rep,company_address,company_email,company_phone,company_website,custom_fields"
      )
      .eq("user_id", userData.user.id)
      .maybeSingle();

    // 2. Try direct match against profile
    if (profile) {
      const direct = matchProfileValue(fieldName, profile as ProfileRow);
      if (direct) {
        return new Response(JSON.stringify({ suggestion: direct, source: "profile" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // 3. Fallback: ask AI, enriched with profile snapshot
    const profileSnapshot = profile
      ? Object.entries(profile)
          .filter(([k, v]) => k !== "custom_fields" && typeof v === "string" && v)
          .map(([k, v]) => `${k}: ${v}`)
          .join("\n")
      : "";

    const aiResp = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        messages: [
          {
            role: "system",
            content:
              "You suggest values for form fields. Prefer the user's real profile data when relevant. Return only the value, no explanation, no quotes.",
          },
          {
            role: "user",
            content:
              `User profile:\n${profileSnapshot || "(none)"}\n\n` +
              `Suggest a value for the field "${fieldName}" (type: ${fieldType}) in a document called "${documentName}". ` +
              `If the profile contains relevant info, use it; otherwise suggest a realistic example.`,
          },
        ],
      }),
    });

    if (!aiResp.ok) {
      if (aiResp.status === 429) {
        return new Response(JSON.stringify({ error: "Trop de requêtes" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResp.status === 402) {
        return new Response(JSON.stringify({ error: "Crédits IA épuisés" }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "Erreur IA" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const data = await aiResp.json();
    const suggestion = data.choices?.[0]?.message?.content?.trim() ?? "";
    return new Response(JSON.stringify({ suggestion, source: "ai" }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(
      JSON.stringify({ error: e instanceof Error ? e.message : "Unknown" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
