// Shared caller-resolution helper.
// Accepts either:
//  (a) a regular Supabase user JWT in `Authorization: Bearer <jwt>`, or
//  (b) the service-role key as Bearer + a trusted `x-internal-user-id` header
//      (used for service-to-service calls from the `mcp` edge function so that
//       MCP `fai_…` tokens act as permanent credentials).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CallerResolution =
  | { ok: true; userId: string; internal: boolean; jwt: string }
  | { ok: false; response: Response };

function unauthorized(headers: Record<string, string>): Response {
  return new Response(JSON.stringify({ error: "Non autorisé" }), {
    status: 401,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

export async function resolveCallerUser(
  req: Request,
  corsHeaders: Record<string, string> = {},
): Promise<CallerResolution> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: unauthorized(corsHeaders) };
  }
  const token = authHeader.slice(7).trim();

  // Internal service-to-service path (only trusted when bearer === service role)
  if (token === SUPABASE_SERVICE_ROLE_KEY) {
    const internalUserId = req.headers.get("x-internal-user-id");
    if (internalUserId && UUID_RE.test(internalUserId)) {
      return {
        ok: true,
        userId: internalUserId,
        internal: true,
        jwt: token,
      };
    }
    return { ok: false, response: unauthorized(corsHeaders) };
  }

  // Regular user JWT path
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    return { ok: false, response: unauthorized(corsHeaders) };
  }
  return { ok: true, userId: data.user.id, internal: false, jwt: token };
}
