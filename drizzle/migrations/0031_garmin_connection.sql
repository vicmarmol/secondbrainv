CREATE TABLE public.garmin_credentials (
  user_id uuid PRIMARY KEY,
  api_key_ciphertext text NOT NULL,
  key_last4 text NOT NULL,
  key_expires_at timestamptz NOT NULL,
  access_token_ciphertext text,
  access_token_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.garmin_credentials TO service_role;
ALTER TABLE public.garmin_credentials ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.garmin_credentials IS 'Server-only: each user''s encrypted Garmin Connect personal API key and cached 24 h access token. No policies and no grants to anon/authenticated on purpose: nobody, admins included, reads it through the Data API.';

UPDATE public.connections SET provider = 'Garmin Connect' WHERE source = 'garmin';

CREATE OR REPLACE FUNCTION public.handle_new_user_connections()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.connections (user_id, source, provider, status) VALUES
  (NEW.id,'notion','Notion','desconectado'),
  (NEW.id,'drive','Google Drive','desconectado'),
  (NEW.id,'calendar','Google Calendar','desconectado'),
  (NEW.id,'dropbox','Dropbox','desconectado'),
  (NEW.id,'granola','Granola','desconectado'),
  (NEW.id,'garmin','Garmin Connect','desconectado'),
  (NEW.id,'gmail','Gmail','proximamente'),
  (NEW.id,'whatsapp','WhatsApp','proximamente')
  ON CONFLICT (user_id, source) DO NOTHING;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.reset_test_account(target_user uuid, final_state text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t timestamptz := now();
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF final_state NOT IN ('pendiente','aprobado') OR final_state IS NULL THEN RAISE EXCEPTION 'Invalid state'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=target_user AND role='admin') THEN RAISE EXCEPTION 'Cannot reset admin'; END IF;
 PERFORM 1 FROM public.test_accounts WHERE user_id=target_user FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Not a test account'; END IF;
 PERFORM 1 FROM public.user_approvals WHERE user_id=target_user FOR UPDATE;
 DELETE FROM public.messages WHERE user_id=target_user;
 DELETE FROM public.conversations WHERE user_id=target_user;
 DELETE FROM public.sync_runs WHERE user_id=target_user;
 DELETE FROM public.documents WHERE user_id=target_user;
 DELETE FROM public.connections WHERE user_id=target_user;
 DELETE FROM public.app_user_connections WHERE user_id=target_user;
 DELETE FROM public.garmin_credentials WHERE user_id=target_user;
 DELETE FROM public.chat_ai_access WHERE user_id=target_user;
 DELETE FROM public.invite_code_uses WHERE user_id=target_user;
 DELETE FROM public.invite_code_attempts WHERE user_id=target_user;
 DELETE FROM public.app_trials WHERE user_id=target_user;
 -- Recreate the default, disconnected source rows the app expects for every account.
 INSERT INTO public.connections (user_id, source, provider, status) VALUES
 (target_user,'notion','Notion','desconectado'),(target_user,'drive','Google Drive','desconectado'),
 (target_user,'calendar','Google Calendar','desconectado'),
 (target_user,'dropbox','Dropbox','desconectado'),(target_user,'granola','Granola','desconectado'),
 (target_user,'garmin','Garmin Connect','desconectado'),(target_user,'gmail','Gmail','proximamente'),
 (target_user,'whatsapp','WhatsApp','proximamente');
 INSERT INTO public.user_approvals(user_id,status,registered_at) VALUES(target_user,'pendiente',t)
 ON CONFLICT(user_id) DO UPDATE SET status='pendiente',approved_at=NULL,decided_at=NULL;
 IF final_state='aprobado' THEN PERFORM public.apply_pending_approval(target_user,'aprobado',t); END IF;
 INSERT INTO public.test_account_resets(admin_id,target_user_id,final_state,reset_at) VALUES(auth.uid(),target_user,final_state,t);
END $function$;