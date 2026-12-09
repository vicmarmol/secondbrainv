DROP FUNCTION IF EXISTS public.claim_geocode_slot();
-- Returns how many milliseconds the caller must wait before its request, by the database clock (no clock skew with the server).
CREATE FUNCTION public.claim_geocode_slot() RETURNS integer
LANGUAGE sql SET search_path = public AS $$
 UPDATE public.geocode_throttle SET next_at = greatest(next_at, clock_timestamp()) + interval '1100 milliseconds' WHERE id
 RETURNING greatest(0, ceil(extract(epoch FROM (next_at - interval '1100 milliseconds' - clock_timestamp())) * 1000))::integer
$$;
REVOKE EXECUTE ON FUNCTION public.claim_geocode_slot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_geocode_slot() TO service_role;