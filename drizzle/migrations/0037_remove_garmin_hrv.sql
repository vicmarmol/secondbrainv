CREATE OR REPLACE FUNCTION public.health_stats(p_from date, p_to date, p_group text) RETURNS jsonb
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

COMMENT ON COLUMN public.garmin_daily.hrv_last_night IS 'DEPRECATED: HRV is no longer read from Garmin; always null';
COMMENT ON COLUMN public.garmin_daily.hrv_weekly IS 'DEPRECATED: HRV is no longer read from Garmin; always null';
COMMENT ON COLUMN public.garmin_daily.hrv_status IS 'DEPRECATED: HRV is no longer read from Garmin; always null';