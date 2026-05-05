
CREATE TABLE IF NOT EXISTS public.document_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  period_month date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  UNIQUE (user_id, period_month)
);
ALTER TABLE public.document_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users view own usage" ON public.document_usage FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.get_user_plan(_user_id uuid, _env text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN public.has_active_subscription(_user_id, _env) THEN 'pro' ELSE 'free' END;
$$;

CREATE OR REPLACE FUNCTION public.check_document_quota(_user_id uuid, _env text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  plan text;
  used integer;
  quota integer;
BEGIN
  plan := public.get_user_plan(_user_id, _env);
  quota := CASE WHEN plan = 'pro' THEN 200 ELSE 5 END;
  SELECT COALESCE(count, 0) INTO used FROM public.document_usage
    WHERE user_id = _user_id AND period_month = date_trunc('month', now())::date;
  RETURN jsonb_build_object('plan', plan, 'used', COALESCE(used, 0), 'quota', quota, 'allowed', COALESCE(used,0) < quota);
END;
$$;

CREATE OR REPLACE FUNCTION public.increment_document_usage(_user_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_count integer;
BEGIN
  INSERT INTO public.document_usage (user_id, period_month, count)
  VALUES (_user_id, date_trunc('month', now())::date, 1)
  ON CONFLICT (user_id, period_month) DO UPDATE SET count = document_usage.count + 1
  RETURNING count INTO new_count;
  RETURN new_count;
END;
$$;
