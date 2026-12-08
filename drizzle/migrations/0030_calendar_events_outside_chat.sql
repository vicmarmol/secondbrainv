-- Until chat step 4 (date questions over events) is built, calendar events stay out of chat retrieval.
-- Remove the three "d.source <> 'calendar'" filters when that step lands.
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
 WHERE c.user_id = auth.uid() AND d.user_id = auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source <> 'calendar'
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
$function$;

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
WHERE d.user_id = auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source <> 'calendar' AND d.search_vector @@ q.query
ORDER BY ts_rank_cd(d.search_vector,q.query) DESC, d.id LIMIT 8;
$function$;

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
WHERE d.user_id=auth.uid() AND NOT d.excluded AND NOT d.inaccessible AND d.source <> 'calendar' AND d.source_modified_at IS NOT NULL
AND (topic='' OR d.search_vector @@ q.query)
AND (period_start IS NULL OR d.source_modified_at >= period_start)
AND (period_end IS NULL OR d.source_modified_at < period_end)
ORDER BY d.source_modified_at DESC, d.id LIMIT 8;
$function$;