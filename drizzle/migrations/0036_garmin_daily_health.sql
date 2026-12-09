CREATE TABLE public.garmin_daily (
 user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
 day date NOT NULL,
 sleep_seconds integer, deep_seconds integer, light_seconds integer, rem_seconds integer, awake_seconds integer,
 bed_local timestamp, wake_local timestamp,
 steps integer, step_distance integer, step_goal integer,
 resting_hr integer, min_hr integer, max_hr integer,
 hrv_last_night numeric, hrv_weekly numeric, hrv_status text,
 vo2max numeric, vo2max_cycling numeric,
 stress_avg integer, intensity_moderate integer, intensity_vigorous integer,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, day)
);
COMMENT ON TABLE public.garmin_daily IS 'Garmin Connect daily health data, one row per user and day, exactly as Garmin reports it. bed_local/wake_local are local wall-clock times.';
ALTER TABLE public.garmin_daily ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.garmin_daily TO authenticated;
GRANT ALL ON public.garmin_daily TO service_role;
CREATE POLICY "Own daily health: read" ON public.garmin_daily FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Own daily health: add" ON public.garmin_daily FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own daily health: update" ON public.garmin_daily FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Own daily health: delete" ON public.garmin_daily FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- Exact figures for the chat: averages and sums over the caller's own days, as a whole and per day, week (Monday), month or year.
CREATE FUNCTION public.health_stats(p_from date, p_to date, p_group text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
WITH keyed AS (
 SELECT g.*, CASE p_group
  WHEN 'dia' THEN g.day::text
  WHEN 'semana' THEN date_trunc('week', g.day::timestamp)::date::text
  WHEN 'mes' THEN to_char(g.day, 'YYYY-MM')
  WHEN 'año' THEN to_char(g.day, 'YYYY')
  ELSE 'todo' END AS key
 FROM public.garmin_daily g
 WHERE g.user_id = auth.uid() AND (p_from IS NULL OR g.day >= p_from) AND (p_to IS NULL OR g.day <= p_to)
), agg AS (
 SELECT grouping(key) AS total, key, count(*) AS days, min(day) AS first_day, max(day) AS last_day,
  avg(sleep_seconds)::float8 AS sleep, count(sleep_seconds) AS sleep_n,
  avg(deep_seconds)::float8 AS deep, avg(light_seconds)::float8 AS light, avg(rem_seconds)::float8 AS rem, avg(awake_seconds)::float8 AS awake,
  to_char(min(bed_local), 'YYYY-MM-DD"T"HH24:MI') AS bed, to_char(min(wake_local), 'YYYY-MM-DD"T"HH24:MI') AS wake,
  avg(steps)::float8 AS steps, sum(steps)::float8 AS steps_sum, count(steps) AS steps_n, sum(step_distance)::float8 AS distance_sum, avg(step_goal)::float8 AS goal,
  avg(resting_hr)::float8 AS resting, count(resting_hr) AS resting_n,
  avg(min_hr)::float8 AS hr_min, count(min_hr) AS hr_min_n, avg(max_hr)::float8 AS hr_max, count(max_hr) AS hr_max_n,
  avg(hrv_last_night)::float8 AS hrv, count(hrv_last_night) AS hrv_n, avg(hrv_weekly)::float8 AS hrv_weekly,
  (array_agg(hrv_status ORDER BY day DESC) FILTER (WHERE hrv_status IS NOT NULL))[1] AS hrv_status,
  avg(vo2max)::float8 AS vo2, count(vo2max) AS vo2_n, avg(vo2max_cycling)::float8 AS vo2_cycling, count(vo2max_cycling) AS vo2_cycling_n,
  avg(stress_avg)::float8 AS stress, count(stress_avg) AS stress_n,
  avg(coalesce(intensity_moderate, 0) + coalesce(intensity_vigorous, 0)) FILTER (WHERE intensity_moderate IS NOT NULL OR intensity_vigorous IS NOT NULL)::float8 AS intensity,
  sum(coalesce(intensity_moderate, 0) + coalesce(intensity_vigorous, 0)) FILTER (WHERE intensity_moderate IS NOT NULL OR intensity_vigorous IS NOT NULL)::float8 AS intensity_sum,
  count(*) FILTER (WHERE intensity_moderate IS NOT NULL OR intensity_vigorous IS NOT NULL) AS intensity_n
 FROM keyed GROUP BY GROUPING SETS ((key), ())
)
SELECT jsonb_build_object(
 'totals', (SELECT to_jsonb(a) - 'total' - 'key' FROM agg a WHERE a.total = 1),
 'groups', coalesce((SELECT jsonb_agg(to_jsonb(a) - 'total' ORDER BY a.key) FROM agg a WHERE a.total = 0), '[]'::jsonb));
$$;
REVOKE EXECUTE ON FUNCTION public.health_stats(date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.health_stats(date, date, text) TO authenticated;

-- The night before each matching activity: Garmin dates a night by the morning it ends, so it is the record of the activity's own day.
CREATE FUNCTION public.sleep_before_activities(p_from date, p_to date, p_types text[], p_min_distance float8, p_limit integer) RETURNS jsonb
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
WITH base AS MATERIALIZED (
 SELECT d.id, d.title, d.activity AS a FROM public.documents d
 WHERE d.user_id = auth.uid() AND d.source = 'garmin' AND d.type = 'actividad' AND NOT d.excluded AND NOT d.is_sample
  AND d.activity->>'startLocal' ~ '^\d{4}-\d{2}-\d{2}T'
), dated AS MATERIALIZED (
 SELECT id, title, a, left(a->>'startLocal', 10)::date AS day, (a->>'distance')::float8 AS distance FROM base
), picked AS (
 SELECT * FROM dated
 WHERE (p_from IS NULL OR day >= p_from) AND (p_to IS NULL OR day <= p_to)
  AND (p_types IS NULL OR a->>'type' = ANY(p_types))
  AND (p_min_distance IS NULL OR distance >= p_min_distance)
), joined AS (
 SELECT p.id, p.title, p.a, p.day, p.distance, g.sleep_seconds, g.deep_seconds, g.light_seconds, g.rem_seconds, g.awake_seconds,
  to_char(g.bed_local, 'YYYY-MM-DD"T"HH24:MI') AS bed, to_char(g.wake_local, 'YYYY-MM-DD"T"HH24:MI') AS wake
 FROM picked p JOIN public.garmin_daily g ON g.user_id = auth.uid() AND g.day = p.day AND g.sleep_seconds IS NOT NULL
), nights AS (
 SELECT DISTINCT ON (day) day, sleep_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds FROM joined ORDER BY day
), base_nights AS (
 SELECT sleep_seconds FROM public.garmin_daily g
 WHERE g.user_id = auth.uid() AND g.sleep_seconds IS NOT NULL AND (p_from IS NULL OR g.day >= p_from) AND (p_to IS NULL OR g.day <= p_to)
)
SELECT jsonb_build_object(
 'activities', (SELECT count(*) FROM picked),
 'with_sleep', (SELECT count(*) FROM joined),
 'nights', (SELECT count(*) FROM nights),
 'sleep', (SELECT avg(sleep_seconds)::float8 FROM nights), 'deep', (SELECT avg(deep_seconds)::float8 FROM nights),
 'light', (SELECT avg(light_seconds)::float8 FROM nights), 'rem', (SELECT avg(rem_seconds)::float8 FROM nights), 'awake', (SELECT avg(awake_seconds)::float8 FROM nights),
 'baseline', (SELECT avg(sleep_seconds)::float8 FROM base_nights), 'baseline_n', (SELECT count(*) FROM base_nights),
 'first_day', (SELECT min(day) FROM picked), 'last_day', (SELECT max(day) FROM picked),
 'rows', coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.day DESC, r.id) FROM (
   SELECT id, title, a AS activity, day, distance, sleep_seconds, deep_seconds, rem_seconds, bed, wake FROM joined ORDER BY day DESC, id LIMIT greatest(coalesce(p_limit, 10), 0)) r), '[]'::jsonb));
$$;
REVOKE EXECUTE ON FUNCTION public.sleep_before_activities(date, date, text[], float8, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sleep_before_activities(date, date, text[], float8, integer) TO authenticated;

-- Disconnecting Garmin and removing what is saved also removes the daily health data; disconnect_source_keeping leaves it.
CREATE OR REPLACE FUNCTION public.disconnect_source(_source text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); conn public.connections; removed integer := 0;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 SELECT * INTO conn FROM public.connections WHERE user_id = uid AND source = _source AND status <> 'proximamente' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 DELETE FROM public.sync_runs WHERE user_id = uid AND connection_id = conn.id AND NOT is_sample;
 DELETE FROM public.connection_folders WHERE user_id = uid AND connection_id = conn.id;
 IF _source = 'garmin' THEN DELETE FROM public.garmin_daily WHERE user_id = uid; END IF;
 DELETE FROM public.documents WHERE user_id = uid AND source::text = _source AND NOT is_sample;
 GET DIAGNOSTICS removed = ROW_COUNT;
 UPDATE public.connections SET status = 'desconectado', document_count = 0, last_synced_at = NULL, notion_cursor = NULL,
   notion_oauth_nonce = NULL, oauth_nonce = NULL, attention_message = NULL, needs_reauth = false,
   account_email = NULL, account_name = NULL, connected_at = NULL
 WHERE id = conn.id AND user_id = uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 RETURN removed;
END $function$;