
-- AUDIT LOGS
CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid,
  user_id uuid,
  action text NOT NULL,
  resource_type text,
  resource_id text,
  success boolean NOT NULL DEFAULT true,
  ip_hash text,
  user_agent text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_logs_workspace ON public.audit_logs(workspace_id, created_at DESC);
CREATE INDEX idx_audit_logs_user ON public.audit_logs(user_id, created_at DESC);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace admins view audit logs"
ON public.audit_logs FOR SELECT TO authenticated
USING (
  workspace_id IS NOT NULL
  AND public.has_workspace_role(workspace_id, auth.uid(), ARRAY['owner','admin']::workspace_role[])
);

-- No INSERT/UPDATE/DELETE policies => only service role can write.

-- RATE LIMIT COUNTERS (server-managed)
CREATE TABLE public.rate_limit_counters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  count integer NOT NULL DEFAULT 0,
  UNIQUE (user_id, bucket, window_start)
);

CREATE INDEX idx_rate_limit_lookup ON public.rate_limit_counters(user_id, bucket, window_start DESC);

ALTER TABLE public.rate_limit_counters ENABLE ROW LEVEL SECURITY;
-- No policies: only service role accesses this table.

-- Helper function: atomically increment + return new count
CREATE OR REPLACE FUNCTION public.increment_rate_limit(
  _user_id uuid,
  _bucket text,
  _window_start timestamptz
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_count integer;
BEGIN
  INSERT INTO public.rate_limit_counters (user_id, bucket, window_start, count)
  VALUES (_user_id, _bucket, _window_start, 1)
  ON CONFLICT (user_id, bucket, window_start)
  DO UPDATE SET count = rate_limit_counters.count + 1
  RETURNING count INTO new_count;
  RETURN new_count;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_rate_limit(uuid, text, timestamptz) FROM public, anon, authenticated;
