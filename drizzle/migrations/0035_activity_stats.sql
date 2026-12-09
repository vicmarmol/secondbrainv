CREATE OR REPLACE FUNCTION public.plain_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT translate(lower(coalesce(value, '')), 'áàäâãåéèëêíìïîóòöôõúùüûñç', 'aaaaaaeeeeiiiiooooouuuunc')
$$;
REVOKE EXECUTE ON FUNCTION public.plain_text(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plain_text(text) TO authenticated, service_role;

-- Exact figures for chat questions about Garmin activities: the caller's own rows only (invoker + RLS + auth.uid()).
-- p_group: dia | semana (Monday) | mes | año | tipo | zona | anything else for no groups. Never returns coordinates.
CREATE OR REPLACE FUNCTION public.activity_stats(p_from date, p_to date, p_types text[], p_zone text, p_group text, p_order text, p_limit integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
WITH base AS MATERIALIZED (
 SELECT d.id, d.title, d.activity AS a
 FROM public.documents d
 WHERE d.user_id = auth.uid() AND d.source = 'garmin' AND d.type = 'actividad' AND NOT d.excluded AND NOT d.is_sample
  AND d.activity->>'startLocal' ~ '^\d{4}-\d{2}-\d{2}T'
), dated AS MATERIALIZED (
 SELECT id, title, a, left(a->>'startLocal', 10)::date AS day FROM base
), rows AS (
 SELECT id, title, a, day, a->>'type' AS type,
  (a->>'distance')::float8 AS distance, (a->>'duration')::float8 AS duration, (a->>'moving')::float8 AS moving,
  (a->>'gain')::float8 AS gain, (a->>'calories')::float8 AS calories, (a->>'avgHr')::float8 AS hr, (a->>'avgSpeed')::float8 AS speed,
  nullif(a->'zone'->>'municipality', '') AS municipality
 FROM dated
 WHERE (p_from IS NULL OR day >= p_from) AND (p_to IS NULL OR day <= p_to)
  AND (p_types IS NULL OR a->>'type' = ANY(p_types))
  AND (coalesce(p_zone, '') = '' OR position(p_zone IN public.plain_text(concat_ws(' | ', a->'zone'->>'municipality', a->'zone'->>'county', a->'zone'->>'province', a->>'place'))) > 0)
), keyed AS (
 SELECT *, CASE p_group
  WHEN 'dia' THEN day::text
  WHEN 'semana' THEN date_trunc('week', day::timestamp)::date::text
  WHEN 'mes' THEN to_char(day, 'YYYY-MM')
  WHEN 'año' THEN to_char(day, 'YYYY')
  WHEN 'tipo' THEN type
  WHEN 'zona' THEN municipality END AS key
 FROM rows
)
SELECT jsonb_build_object(
 'totals', (SELECT to_jsonb(t) FROM (
   SELECT count(*) AS activities, sum(distance) AS distance, sum(duration) AS duration, sum(moving) AS moving, sum(gain) AS gain, sum(calories) AS calories,
    sum(hr * duration) FILTER (WHERE hr IS NOT NULL AND duration > 0) AS hr_x, sum(duration) FILTER (WHERE hr IS NOT NULL AND duration > 0) AS hr_t,
    sum(distance) FILTER (WHERE distance IS NOT NULL AND moving > 0) AS sp_d, sum(moving) FILTER (WHERE distance IS NOT NULL AND moving > 0) AS sp_t,
    min(day)::text AS first_day, max(day)::text AS last_day, count(*) FILTER (WHERE municipality IS NULL) AS without_zone
   FROM rows) t),
 'groups', coalesce((SELECT jsonb_agg(to_jsonb(g)) FROM (
   SELECT key, count(*) AS activities, sum(distance) AS distance, sum(duration) AS duration, sum(moving) AS moving, sum(gain) AS gain, sum(calories) AS calories,
    sum(hr * duration) FILTER (WHERE hr IS NOT NULL AND duration > 0) AS hr_x, sum(duration) FILTER (WHERE hr IS NOT NULL AND duration > 0) AS hr_t,
    sum(distance) FILTER (WHERE distance IS NOT NULL AND moving > 0) AS sp_d, sum(moving) FILTER (WHERE distance IS NOT NULL AND moving > 0) AS sp_t
   FROM keyed WHERE key IS NOT NULL GROUP BY key ORDER BY key LIMIT 2000) g), '[]'::jsonb),
 'top', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'title', title, 'activity', a - 'lat' - 'lon')) FROM (
   SELECT id, title, a FROM rows
   ORDER BY CASE p_order WHEN 'distancia' THEN distance WHEN 'duracion' THEN duration WHEN 'desnivel' THEN gain WHEN 'velocidad' THEN speed WHEN 'pulso' THEN hr END DESC NULLS LAST, a->>'startLocal' DESC, id
   LIMIT least(greatest(coalesce(p_limit, 0), 0), 30)) s), '[]'::jsonb)
)
$$;
REVOKE EXECUTE ON FUNCTION public.activity_stats(date, date, text[], text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activity_stats(date, date, text[], text, text, text, integer) TO authenticated;