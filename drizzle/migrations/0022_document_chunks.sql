CREATE OR REPLACE FUNCTION public.chunk_text(body text, target integer DEFAULT 1500, hard integer DEFAULT 2000, overlap_size integer DEFAULT 200)
RETURNS TABLE(chunk_index integer, chunk text, overlap integer)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $fn$
DECLARE
 para text; line text; rest text; cut integer; back integer;
 units text[] := '{}'; seps text[] := '{}'; sep text;
 cur text := ''; cur_overlap integer := 0; fresh boolean := true;
 tail text; i integer; n integer := 0;
BEGIN
 body := btrim(regexp_replace(replace(coalesce(body, ''), E'\r', ''), E'[ \t]+\n', E'\n', 'g'), E' \n\t');
 IF body = '' THEN RETURN; END IF;
 -- Units never exceed `hard`: whole paragraphs (or slides) when they fit, else their lines, else word-bounded pieces.
 FOREACH para IN ARRAY regexp_split_to_array(body, E'\n{2,}') LOOP
  sep := E'\n\n';
  IF length(para) <= hard THEN units := units || para; seps := seps || sep; CONTINUE; END IF;
  FOREACH line IN ARRAY string_to_array(para, E'\n') LOOP
   rest := line;
   WHILE length(rest) > hard LOOP
    back := position(' ' IN reverse(left(rest, hard)));
    cut := CASE WHEN back = 0 OR back > hard / 2 THEN hard ELSE hard - back END;
    units := units || left(rest, cut); seps := seps || sep; sep := ' ';
    rest := ltrim(substr(rest, cut + 1));
   END LOOP;
   IF rest <> '' THEN units := units || rest; seps := seps || sep; END IF;
   sep := E'\n';
  END LOOP;
 END LOOP;
 FOR i IN 1..coalesce(array_length(units, 1), 0) LOOP
  IF NOT fresh AND (length(cur) - cur_overlap + length(seps[i]) + length(units[i]) > hard
     OR (seps[i] = E'\n\n' AND length(cur) - cur_overlap >= target)) THEN
   chunk_index := n; chunk := cur; overlap := cur_overlap; n := n + 1; RETURN NEXT;
   tail := right(cur, overlap_size);
   IF length(cur) > overlap_size THEN tail := regexp_replace(tail, E'^\\S*\\s+', ''); END IF;
   cur := tail; cur_overlap := 0; fresh := true;
  END IF;
  IF cur = '' THEN cur := units[i];
  ELSIF fresh THEN cur_overlap := length(cur) + length(seps[i]); cur := cur || seps[i] || units[i];
  ELSE cur := cur || seps[i] || units[i];
  END IF;
  fresh := false;
 END LOOP;
 IF NOT fresh THEN chunk_index := n; chunk := cur; overlap := cur_overlap; RETURN NEXT; END IF;
END $fn$;

CREATE TABLE public.document_chunks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
 chunk_index integer NOT NULL,
 content text NOT NULL,
 overlap integer NOT NULL DEFAULT 0,
 search_vector tsvector NOT NULL,
 UNIQUE (document_id, chunk_index)
);
CREATE INDEX document_chunks_user_idx ON public.document_chunks (user_id);
CREATE INDEX document_chunks_search_vector_gin ON public.document_chunks USING gin (search_vector);
GRANT SELECT ON public.document_chunks TO authenticated;
GRANT ALL ON public.document_chunks TO service_role;
ALTER TABLE public.document_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own chunks select" ON public.document_chunks FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Require trial or payment" ON public.document_chunks AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_app_access()) WITH CHECK (public.has_app_access());

CREATE OR REPLACE FUNCTION public.rechunk_document() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
BEGIN
 DELETE FROM public.document_chunks WHERE document_id = NEW.id;
 INSERT INTO public.document_chunks (user_id, document_id, chunk_index, content, overlap, search_vector)
 SELECT NEW.user_id, NEW.id, c.chunk_index, c.chunk, c.overlap,
  setweight(to_tsvector('spanish', coalesce(NEW.title, '')), 'A') || setweight(to_tsvector('spanish', c.chunk), 'C')
 FROM public.chunk_text(coalesce(nullif(NEW.content, ''), NEW.summary)) c;
 RETURN NULL;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.rechunk_document() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER documents_rechunk_insert AFTER INSERT ON public.documents
FOR EACH ROW EXECUTE FUNCTION public.rechunk_document();
CREATE TRIGGER documents_rechunk_update AFTER UPDATE OF title, content, summary ON public.documents
FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.content IS DISTINCT FROM NEW.content OR OLD.summary IS DISTINCT FROM NEW.summary)
EXECUTE FUNCTION public.rechunk_document();

-- Existing documents: built from the stored text, nothing is downloaded again.
INSERT INTO public.document_chunks (user_id, document_id, chunk_index, content, overlap, search_vector)
SELECT d.user_id, d.id, c.chunk_index, c.chunk, c.overlap,
 setweight(to_tsvector('spanish', coalesce(d.title, '')), 'A') || setweight(to_tsvector('spanish', c.chunk), 'C')
FROM public.documents d CROSS JOIN LATERAL public.chunk_text(coalesce(nullif(d.content, ''), d.summary)) c;

CREATE OR REPLACE FUNCTION public.search_chat_chunks(question text, only_documents text[] DEFAULT NULL, per_document integer DEFAULT 4, max_chunks integer DEFAULT 8, require_match boolean DEFAULT true)
RETURNS TABLE(document_id text, title text, source public.document_source, modified_at timestamptz, chunk_index integer, content text, overlap integer, rank real, chunk_count integer)
LANGUAGE sql STABLE SET search_path = public AS $fn$
WITH q AS (SELECT websearch_to_tsquery('spanish', question) AS query),
ranked AS (
 SELECT c.document_id, c.chunk_index, c.content, c.overlap, ts_rank_cd(c.search_vector, q.query) AS rank,
  row_number() OVER (PARTITION BY c.document_id ORDER BY ts_rank_cd(c.search_vector, q.query) DESC, c.chunk_index) AS rn
 FROM public.document_chunks c JOIN public.documents d ON d.id = c.document_id CROSS JOIN q
 WHERE c.user_id = auth.uid() AND d.user_id = auth.uid() AND NOT d.excluded AND NOT d.inaccessible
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
$fn$;
REVOKE EXECUTE ON FUNCTION public.search_chat_chunks(text, text[], integer, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_chat_chunks(text, text[], integer, integer, boolean) TO authenticated, service_role;