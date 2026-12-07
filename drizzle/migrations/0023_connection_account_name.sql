ALTER TABLE public.connections ADD COLUMN IF NOT EXISTS account_name text;

UPDATE public.connections c
SET connected_at = COALESCE(
  (SELECT k.created_at FROM public.app_user_connections k WHERE k.user_id = c.user_id AND k.connector_id = 'notion'),
  (SELECT min(s.started_at) FROM public.sync_runs s WHERE s.connection_id = c.id),
  c.created_at)
WHERE c.source = 'notion' AND c.status = 'conectado' AND c.connected_at IS NULL;