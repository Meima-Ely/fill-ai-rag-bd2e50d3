DO $$ BEGIN
  CREATE TYPE public.connector_provider AS ENUM ('gmail','google_drive','google_docs','notion','slack','airtable');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS public.workspace_connectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  provider public.connector_provider NOT NULL,
  status text NOT NULL DEFAULT 'connected',
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_sync_at timestamptz,
  last_error text,
  error_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, provider)
);

ALTER TABLE public.workspace_connectors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Members view connectors" ON public.workspace_connectors FOR SELECT TO authenticated
USING (public.is_workspace_member(workspace_id, auth.uid()));

CREATE POLICY "Owners admins insert connectors" ON public.workspace_connectors FOR INSERT TO authenticated
WITH CHECK (public.has_workspace_role(workspace_id, auth.uid(), ARRAY['owner','admin']::public.workspace_role[]) AND created_by = auth.uid());

CREATE POLICY "Owners admins update connectors" ON public.workspace_connectors FOR UPDATE TO authenticated
USING (public.has_workspace_role(workspace_id, auth.uid(), ARRAY['owner','admin']::public.workspace_role[]));

CREATE POLICY "Owners admins delete connectors" ON public.workspace_connectors FOR DELETE TO authenticated
USING (public.has_workspace_role(workspace_id, auth.uid(), ARRAY['owner','admin']::public.workspace_role[]));

CREATE TRIGGER workspace_connectors_touch
BEFORE UPDATE ON public.workspace_connectors
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();