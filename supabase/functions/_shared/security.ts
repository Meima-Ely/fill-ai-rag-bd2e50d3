// Shared security helpers: auth verification, rate limiting, audit logging.
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function getServiceClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );
}

export async function requireUser(req: Request): Promise<
  | { ok: true; userId: string; email?: string; token: string }
  | { ok: false; response: Response }
> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, response: jsonResponse({ error: "Unauthorized" }, 401) };
  }
  const token = authHeader.slice(7);
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data, error } = await supabase.auth.getClaims(token);
  if (error || !data?.claims?.sub) {
    return { ok: false, response: jsonResponse({ error: "Unauthorized" }, 401) };
  }
  return {
    ok: true,
    userId: data.claims.sub as string,
    email: data.claims.email as string | undefined,
    token,
  };
}

export async function hashIp(ip: string | null): Promise<string | null> {
  if (!ip) return null;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function getClientIp(req: Request): string | null {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    null
  );
}

export interface AuditEntry {
  workspace_id?: string | null;
  user_id?: string | null;
  action: string;
  resource_type?: string;
  resource_id?: string;
  success?: boolean;
  metadata?: Record<string, unknown>;
}

export async function logAudit(req: Request, entry: AuditEntry) {
  try {
    const svc = getServiceClient();
    const ip = getClientIp(req);
    await svc.from("audit_logs").insert({
      workspace_id: entry.workspace_id ?? null,
      user_id: entry.user_id ?? null,
      action: entry.action,
      resource_type: entry.resource_type ?? null,
      resource_id: entry.resource_id ?? null,
      success: entry.success ?? true,
      ip_hash: await hashIp(ip),
      user_agent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
      metadata: entry.metadata ?? {},
    });
  } catch (e) {
    console.error("audit log failed", e);
  }
}

/**
 * Sliding-window-ish rate limit using minute buckets.
 * Returns { allowed, count, limit }.
 */
export async function rateLimit(opts: {
  userId: string;
  bucket: string; // e.g. "api" or "fill"
  limit: number;
  windowSeconds: number; // e.g. 60 or 3600
}): Promise<{ allowed: boolean; count: number; limit: number }> {
  const svc = getServiceClient();
  const windowMs = opts.windowSeconds * 1000;
  const windowStart = new Date(
    Math.floor(Date.now() / windowMs) * windowMs,
  ).toISOString();

  const { data, error } = await svc.rpc("increment_rate_limit", {
    _user_id: opts.userId,
    _bucket: opts.bucket,
    _window_start: windowStart,
  });
  if (error) {
    console.error("rate limit error", error);
    return { allowed: true, count: 0, limit: opts.limit };
  }
  const count = (data as number) ?? 0;
  return { allowed: count <= opts.limit, count, limit: opts.limit };
}

export function rateLimitResponse(limit: number) {
  return jsonResponse(
    { error: "Rate limit exceeded", limit },
    429,
  );
}
