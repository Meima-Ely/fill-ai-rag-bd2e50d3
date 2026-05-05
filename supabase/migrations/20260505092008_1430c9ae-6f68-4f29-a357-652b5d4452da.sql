-- Source type enum
CREATE TYPE public.rag_source_type AS ENUM ('pdf', 'docx', 'xlsx', 'txt', 'json', 'csv');
CREATE TYPE public.rag_source_status AS ENUM ('indexing', 'ready', 'error');

-- rag_sources
CREATE TABLE public.rag_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  source_type public.rag_source_type NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  file_path text,
  size_bytes bigint NOT NULL DEFAULT 0,
  status public.rag_source_status NOT NULL DEFAULT 'indexing',
  chunks_count integer NOT NULL DEFAULT 0,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.rag_sources ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own sources" ON public.rag_sources
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own sources" ON public.rag_sources
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own sources" ON public.rag_sources
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own sources" ON public.rag_sources
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER rag_sources_updated
  BEFORE UPDATE ON public.rag_sources
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- rag_chunks
CREATE TABLE public.rag_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.rag_sources(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  chunk_index integer NOT NULL DEFAULT 0,
  content text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX rag_chunks_source_idx ON public.rag_chunks(source_id);
CREATE INDEX rag_chunks_user_idx ON public.rag_chunks(user_id);

ALTER TABLE public.rag_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own chunks" ON public.rag_chunks
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own chunks" ON public.rag_chunks
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own chunks" ON public.rag_chunks
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own chunks" ON public.rag_chunks
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- user_profiles
CREATE TABLE public.user_profiles (
  user_id uuid PRIMARY KEY,
  first_name text,
  last_name text,
  email text,
  phone text,
  address text,
  city text,
  postal_code text,
  country text,
  company text,
  job_title text,
  siret text,
  tva_number text,
  iban text,
  custom_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  field_updated_at jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users view own profile" ON public.user_profiles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users insert own profile" ON public.user_profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users update own profile" ON public.user_profiles
  FOR UPDATE TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Users delete own profile" ON public.user_profiles
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE TRIGGER user_profiles_updated
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Storage bucket
INSERT INTO storage.buckets (id, name, public) VALUES ('rag-sources', 'rag-sources', false);

CREATE POLICY "Users view own rag files" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'rag-sources' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users upload own rag files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'rag-sources' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users update own rag files" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'rag-sources' AND auth.uid()::text = (storage.foldername(name))[1]);
CREATE POLICY "Users delete own rag files" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'rag-sources' AND auth.uid()::text = (storage.foldername(name))[1]);