-- Chunking rule: ~1,500–2,000 characters, cut at paragraph/slide boundaries, small overlap, nothing lost.
-- Run as a read-only query; every column must be true.
WITH doc AS (
 SELECT string_agg('Slide ' || g || ': ' || repeat('palabra ', 60) || 'fin', E'\n\n' ORDER BY g) AS body FROM generate_series(1, 400) g
), chunks AS (SELECT c.* FROM doc, public.chunk_text(doc.body) c)
SELECT
 (SELECT min(length(chunk) - overlap) >= 1500 FROM chunks WHERE chunk_index < (SELECT max(chunk_index) FROM chunks)) AS at_least_1500,
 (SELECT max(length(chunk) - overlap) <= 2000 FROM chunks) AS at_most_2000_new_text,
 (SELECT bool_and(overlap BETWEEN 1 AND 210) FROM chunks WHERE chunk_index > 0) AS small_overlap,
 (SELECT bool_and(substr(chunk, overlap + 1) LIKE 'Slide %') FROM chunks) AS starts_on_a_slide,
 (SELECT string_agg(CASE WHEN chunk_index = 0 THEN chunk ELSE E'\n\n' || substr(chunk, overlap + 1) END, '' ORDER BY chunk_index) FROM chunks) = (SELECT body FROM doc) AS nothing_lost,
 (SELECT count(*) = 1 FROM public.chunk_text('Nota corta.')) AS short_text_is_one_chunk,
 (SELECT count(*) = 0 FROM public.chunk_text('  ')) AS empty_text_has_no_chunks;
