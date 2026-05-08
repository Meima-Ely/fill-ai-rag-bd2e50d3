// Auto-detect profile fields from past document fills
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const PROFILE_KEYS = [
  "first_name", "last_name", "email", "phone", "address", "city",
  "postal_code", "country", "company", "job_title", "siret", "tva_number", "iban",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: userData } = await supabase.auth.getUser();
    const user = userData.user;
    if (!user) {
      return new Response(JSON.stringify({ error: "Non autorisé" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: fields } = await supabase
      .from("document_fields")
      .select("field_name, field_type, value")
      .not("value", "is", null)
      .limit(500);

    const samples = (fields ?? [])
      .map((f: any) => `${f.field_name} (${f.field_type}): ${f.value}`)
      .join("\n");

    if (!samples) {
      return new Response(JSON.stringify({ detected: {} }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("LOVABLE_API_KEY")!;
    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You extract user profile information from past form fills. Return only confirmed values.",
          },
          {
            role: "user",
            content: `Past form values:\n${samples}\n\nExtract this user's profile.`,
          },
        ],
        tools: [
          {
            type: "function",
            function: {
              name: "save_profile",
              description: "Save extracted profile fields",
              parameters: {
                type: "object",
                properties: Object.fromEntries(
                  PROFILE_KEYS.map((k) => [k, { type: "string" }]),
                ),
              },
            },
          },
        ],
        tool_choice: { type: "function", function: { name: "save_profile" } },
      }),
    });

    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    const args = data?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
    const detected = args ? JSON.parse(args) : {};

    return new Response(JSON.stringify({ detected }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ error: msg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
