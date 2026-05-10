ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS idempotency_key text;
CREATE UNIQUE INDEX IF NOT EXISTS documents_user_idem_key
  ON public.documents (user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;