ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'actividad';

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS activity jsonb;
COMMENT ON COLUMN public.documents.activity IS 'Garmin Connect activity details (type, start, distance, duration, elevation, speed, heart rate, start point and its zone); null for every other document.';

-- Reverse geocoding answers, shared by everyone: a ~1 km cell says nothing about who asked. Server only.
CREATE TABLE IF NOT EXISTS public.geocode_cache (
 cell text PRIMARY KEY,
 municipality text, county text, province text, country text,
 fetched_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.geocode_cache TO service_role;
ALTER TABLE public.geocode_cache ENABLE ROW LEVEL SECURITY;

-- One shared clock so the whole app never asks OpenStreetMap more than once per second.
CREATE TABLE IF NOT EXISTS public.geocode_throttle (id boolean PRIMARY KEY DEFAULT true CHECK (id), next_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.geocode_throttle (id) VALUES (true) ON CONFLICT DO NOTHING;
GRANT ALL ON public.geocode_throttle TO service_role;
ALTER TABLE public.geocode_throttle ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.claim_geocode_slot() RETURNS timestamptz
LANGUAGE sql SET search_path = public AS $$
 UPDATE public.geocode_throttle SET next_at = greatest(next_at, clock_timestamp()) + interval '1100 milliseconds' WHERE id
 RETURNING next_at - interval '1100 milliseconds'
$$;
REVOKE EXECUTE ON FUNCTION public.claim_geocode_slot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_geocode_slot() TO service_role;

-- Garmin never removes activities on sync: a run only adds and updates, so finishing just closes it.
CREATE OR REPLACE FUNCTION public.finish_garmin_sync(sync_id uuid, sync_progress jsonb, new_count integer, updated_count integer, owner uuid)
 RETURNS integer LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE r public.sync_runs; uid uuid; indexed_count integer;
BEGIN
 uid := coalesce(auth.uid(), CASE WHEN auth.role()='service_role' THEN owner END);
 IF uid IS NULL OR (auth.uid() IS NOT NULL AND owner <> auth.uid()) THEN RAISE EXCEPTION 'Sincronización no disponible'; END IF;
 SELECT * INTO r FROM public.sync_runs WHERE id=sync_id AND user_id=uid AND status='en_curso' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sincronización no disponible'; END IF;
 PERFORM 1 FROM public.connections WHERE id=r.connection_id AND user_id=uid AND source='garmin' AND status='conectado' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Garmin Connect desconectado'; END IF;
 SELECT count(*) INTO indexed_count FROM public.documents WHERE user_id=uid AND source='garmin' AND NOT excluded AND NOT is_sample;
 UPDATE public.connections SET last_synced_at=now(), document_count=indexed_count, attention_message=NULL WHERE id=r.connection_id AND user_id=uid;
 UPDATE public.sync_runs SET progress=sync_progress, new_documents=new_count, updated_documents=updated_count, status='completada', finished_at=now(), lease_until=NULL WHERE id=r.id AND user_id=uid;
 RETURN indexed_count;
END $function$;
REVOKE EXECUTE ON FUNCTION public.finish_garmin_sync(uuid, jsonb, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_garmin_sync(uuid, jsonb, integer, integer, uuid) TO authenticated, service_role;

-- Disconnecting while keeping what was already saved (the user's choice): same as disconnect_source, but the documents stay.
CREATE OR REPLACE FUNCTION public.disconnect_source_keeping(_source text) RETURNS integer
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); conn public.connections; kept integer := 0;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 SELECT * INTO conn FROM public.connections WHERE user_id = uid AND source = _source AND status <> 'proximamente' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 DELETE FROM public.sync_runs WHERE user_id = uid AND connection_id = conn.id AND NOT is_sample;
 DELETE FROM public.connection_folders WHERE user_id = uid AND connection_id = conn.id;
 SELECT count(*) INTO kept FROM public.documents WHERE user_id = uid AND source::text = _source AND NOT excluded AND NOT is_sample;
 UPDATE public.connections SET status = 'desconectado', document_count = kept, last_synced_at = NULL, notion_cursor = NULL,
   notion_oauth_nonce = NULL, oauth_nonce = NULL, attention_message = NULL, needs_reauth = false,
   account_email = NULL, account_name = NULL, connected_at = NULL
 WHERE id = conn.id AND user_id = uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 RETURN kept;
END $$;
REVOKE EXECUTE ON FUNCTION public.disconnect_source_keeping(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disconnect_source_keeping(text) TO authenticated, service_role;

-- Garmin activities, like calendar events, never compete with notes and documents in ordinary questions: they have their own chat path.
CREATE OR REPLACE FUNCTION public.search_chat_documents(question text)
 RETURNS TABLE(document_id text, title text, source document_source, modified_at timestamp with time zone, excerpt text, rank real)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH q AS (SELECT websearch_to_tsquery('spanish', question) AS query)
SELECT d.id, d.title, d.source, coalesce(d.source_modified_at,d.updated_at),
left(ts_headline('spanish', coalesce(nullif(d.content,''),d.summary), q.query, 'StartSel=, StopSel=, MaxFragments=8, MinWords=25, MaxWords=80, FragmentDelimiter= … '),3000),
ts_rank_cd(d.search_vector,q.query)
FROM public.documents d CROSS JOIN q
WHERE d.user_id = auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source NOT IN ('calendar', 'garmin') AND d.search_vector @@ q.query
ORDER BY ts_rank_cd(d.search_vector,q.query) DESC, d.id LIMIT 8;
$function$
;
CREATE OR REPLACE FUNCTION public.search_chat_chunks(question text, only_documents text[] DEFAULT NULL::text[], per_document integer DEFAULT 4, max_chunks integer DEFAULT 8, require_match boolean DEFAULT true)
 RETURNS TABLE(document_id text, title text, source document_source, modified_at timestamp with time zone, chunk_index integer, content text, overlap integer, rank real, chunk_count integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH q AS (SELECT websearch_to_tsquery('spanish', question) AS query),
ranked AS (
 SELECT c.document_id, c.chunk_index, c.content, c.overlap, ts_rank_cd(c.search_vector, q.query) AS rank,
  row_number() OVER (PARTITION BY c.document_id ORDER BY ts_rank_cd(c.search_vector, q.query) DESC, c.chunk_index) AS rn
 FROM public.document_chunks c JOIN public.documents d ON d.id = c.document_id CROSS JOIN q
 WHERE c.user_id = auth.uid() AND d.user_id = auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source NOT IN ('calendar', 'garmin')
  AND (only_documents IS NULL OR c.document_id = ANY(only_documents))
  AND (NOT require_match OR c.search_vector @@ q.query)
), top AS (
 SELECT * FROM ranked WHERE rn <= least(greatest(per_document, 1), 30)
 ORDER BY rank DESC, document_id, chunk_index LIMIT least(greatest(max_chunks, 1), 30)
)
SELECT t.document_id, d.title, d.source, coalesce(d.source_modified_at, d.updated_at), t.chunk_index, t.content, t.overlap, t.rank,
 (SELECT count(*)::integer FROM public.document_chunks x WHERE x.document_id = t.document_id)
FROM top t JOIN public.documents d ON d.id = t.document_id
ORDER BY t.rank DESC, t.document_id, t.chunk_index;
$function$
;
CREATE OR REPLACE FUNCTION public.search_chat_documents_by_date(topic text DEFAULT ''::text, period_start timestamp with time zone DEFAULT NULL::timestamp with time zone, period_end timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS TABLE(document_id text, title text, source document_source, modified_at timestamp with time zone, excerpt text, rank real)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
WITH q AS (SELECT websearch_to_tsquery('spanish', topic) AS query)
SELECT d.id, d.title, d.source, d.source_modified_at,
left(ts_headline('spanish', coalesce(nullif(d.content,''),d.summary), q.query, 'StartSel=, StopSel=, MaxFragments=8, MinWords=25, MaxWords=80, FragmentDelimiter= … '),3000), ts_rank_cd(d.search_vector,q.query)
FROM public.documents d CROSS JOIN q
WHERE d.user_id=auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source NOT IN ('calendar', 'garmin') AND d.source_modified_at IS NOT NULL
AND (topic='' OR d.search_vector @@ q.query)
AND (period_start IS NULL OR d.source_modified_at >= period_start)
AND (period_end IS NULL OR d.source_modified_at < period_end)
ORDER BY d.source_modified_at DESC, d.id LIMIT 8;
$function$
;