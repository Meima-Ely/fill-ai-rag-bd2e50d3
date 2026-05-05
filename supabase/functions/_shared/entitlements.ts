// Shared entitlement helpers for edge functions.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

export type Plan = "free" | "pro";

export async function getPlan(userId: string, env: "sandbox" | "live" = "sandbox"): Promise<Plan> {
  const { data } = await admin.rpc("get_user_plan", { _user_id: userId, _env: env });
  return (data as Plan) || "free";
}

export async function requirePro(userId: string, env: "sandbox" | "live" = "sandbox") {
  const plan = await getPlan(userId, env);
  if (plan !== "pro") {
    return new Response(
      JSON.stringify({ error: "upgrade_required", message: "This feature requires the Pro plan." }),
      { status: 402, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } },
    );
  }
  return null;
}

export async function checkDocumentQuota(userId: string, env: "sandbox" | "live" = "sandbox") {
  const { data } = await admin.rpc("check_document_quota", { _user_id: userId, _env: env });
  return data as { plan: Plan; used: number; quota: number; allowed: boolean };
}

export async function incrementDocumentUsage(userId: string) {
  await admin.rpc("increment_document_usage", { _user_id: userId });
}

export async function checkRagSourcesLimit(userId: string, env: "sandbox" | "live" = "sandbox") {
  const plan = await getPlan(userId, env);
  if (plan === "pro") return { plan, allowed: true, used: 0, quota: -1 };
  const { count } = await admin
    .from("rag_sources")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return { plan, used: count || 0, quota: 3, allowed: (count || 0) < 3 };
}
