CREATE TYPE public.signature_status AS ENUM ('pending', 'viewed', 'signed', 'declined', 'expired');

CREATE TABLE public.signature_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL,
  signer_email text NOT NULL,
  signer_name text NOT NULL,
  message text,
  token text NOT NULL UNIQUE,
  status public.signature_status NOT NULL DEFAULT 'pending',
  signature_data text,
  signed_at timestamptz,
  ip_address text,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX signature_requests_doc_idx ON public.signature_requests(document_id);
CREATE INDEX signature_requests_owner_idx ON public.signature_requests(owner_id);
CREATE INDEX signature_requests_token_idx ON public.signature_requests(token);

ALTER TABLE public.signature_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners view own requests" ON public.signature_requests
  FOR SELECT TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Owners create requests" ON public.signature_requests
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = owner_id);
CREATE POLICY "Owners update requests" ON public.signature_requests
  FOR UPDATE TO authenticated USING (auth.uid() = owner_id);
CREATE POLICY "Owners delete requests" ON public.signature_requests
  FOR DELETE TO authenticated USING (auth.uid() = owner_id);

CREATE TRIGGER signature_requests_updated
  BEFORE UPDATE ON public.signature_requests
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Add user_signatures table for saved signatures
CREATE TABLE public.user_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  kind text NOT NULL DEFAULT 'draw',
  data_url text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX user_signatures_user_idx ON public.user_signatures(user_id);

ALTER TABLE public.user_signatures ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own signatures" ON public.user_signatures
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own signatures" ON public.user_signatures
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own signatures" ON public.user_signatures
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own signatures" ON public.user_signatures
  FOR DELETE TO authenticated USING (auth.uid() = user_id);