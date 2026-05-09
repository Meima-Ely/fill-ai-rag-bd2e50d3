ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS company_legal_rep text,
  ADD COLUMN IF NOT EXISTS company_address text,
  ADD COLUMN IF NOT EXISTS company_email text,
  ADD COLUMN IF NOT EXISTS company_phone text,
  ADD COLUMN IF NOT EXISTS company_website text;