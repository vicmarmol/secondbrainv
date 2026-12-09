ALTER TABLE public.garmin_credentials ALTER COLUMN key_expires_at DROP NOT NULL;
UPDATE public.garmin_credentials SET key_expires_at = NULL WHERE key_expires_at IS NOT NULL;
COMMENT ON COLUMN public.garmin_credentials.key_expires_at IS 'DEPRECATED: Garmin does not report when a key expires; the app no longer reads or writes this.';
UPDATE public.connections SET attention_message = 'Tu clave de Garmin ha caducado o ya no es válida. Crea una nueva en Garmin Connect y reemplázala aquí.' WHERE source = 'garmin' AND needs_reauth = true AND attention_message IS NOT NULL;