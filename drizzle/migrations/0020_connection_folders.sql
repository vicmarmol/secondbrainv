CREATE TABLE public.connection_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  connection_id text NOT NULL REFERENCES public.connections(id) ON DELETE CASCADE,
  folder_id text NOT NULL,
  name text NOT NULL,
  path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (connection_id, folder_id)
);
CREATE INDEX connection_folders_user_idx ON public.connection_folders (user_id);

GRANT SELECT, INSERT, DELETE ON public.connection_folders TO authenticated;
GRANT ALL ON public.connection_folders TO service_role;
ALTER TABLE public.connection_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Own folders select" ON public.connection_folders FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Own folders insert" ON public.connection_folders FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.connections c WHERE c.id = connection_id AND c.user_id = auth.uid()));
CREATE POLICY "Own folders delete" ON public.connection_folders FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Require trial or payment" ON public.connection_folders AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());

-- Replaces the whole selection of one connection atomically; runs as the caller, so RLS still applies.
CREATE FUNCTION public.replace_connection_folders(_connection_id text, _folders jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE saved integer;
BEGIN
  IF jsonb_typeof(_folders) <> 'array' OR jsonb_array_length(_folders) > 50 THEN
    RAISE EXCEPTION 'invalid folder list';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.connections c WHERE c.id = _connection_id AND c.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'connection not found';
  END IF;
  DELETE FROM public.connection_folders WHERE connection_id = _connection_id AND user_id = auth.uid();
  INSERT INTO public.connection_folders (user_id, connection_id, folder_id, name, path)
  SELECT DISTINCT ON (f->>'id') auth.uid(), _connection_id, f->>'id', f->>'name', f->>'path'
  FROM jsonb_array_elements(_folders) f;
  GET DIAGNOSTICS saved = ROW_COUNT;
  RETURN saved;
END $$;
REVOKE EXECUTE ON FUNCTION public.replace_connection_folders(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.replace_connection_folders(text, jsonb) TO authenticated, service_role;