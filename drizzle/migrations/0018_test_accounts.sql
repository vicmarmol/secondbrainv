CREATE TABLE public.test_accounts (
 user_id uuid PRIMARY KEY,
 marked_by uuid NOT NULL,
 marked_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.test_accounts TO authenticated;
GRANT ALL ON public.test_accounts TO service_role;
ALTER TABLE public.test_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads test accounts" ON public.test_accounts FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));

CREATE TABLE public.test_account_resets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 admin_id uuid NOT NULL,
 target_user_id uuid NOT NULL,
 final_state text NOT NULL,
 reset_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX test_account_resets_target_idx ON public.test_account_resets(target_user_id, reset_at DESC);
GRANT SELECT ON public.test_account_resets TO authenticated;
GRANT ALL ON public.test_account_resets TO service_role;
ALTER TABLE public.test_account_resets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin reads test resets" ON public.test_account_resets FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));

CREATE OR REPLACE FUNCTION public.set_test_account(target_user uuid, is_test boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin required'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=target_user AND role='admin') THEN RAISE EXCEPTION 'Cannot mark admin'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=target_user) THEN RAISE EXCEPTION 'Unknown user'; END IF;
 IF is_test THEN INSERT INTO public.test_accounts(user_id,marked_by) VALUES(target_user,auth.uid()) ON CONFLICT(user_id) DO NOTHING;
 ELSE DELETE FROM public.test_accounts WHERE user_id=target_user; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reset_test_account(target_user uuid, final_state text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
 DELETE FROM public.chat_ai_access WHERE user_id=target_user;
 DELETE FROM public.invite_code_uses WHERE user_id=target_user;
 DELETE FROM public.invite_code_attempts WHERE user_id=target_user;
 DELETE FROM public.app_trials WHERE user_id=target_user;
 -- Recreate the default, disconnected source rows the app expects for every account.
 INSERT INTO public.connections (user_id, source, provider, status) VALUES
 (target_user,'notion','Notion','desconectado'),(target_user,'drive','Google Drive','desconectado'),
 (target_user,'dropbox','Dropbox','desconectado'),(target_user,'granola','Granola','desconectado'),
 (target_user,'garmin','Garmin / Strava','desconectado'),(target_user,'gmail','Gmail','proximamente'),
 (target_user,'whatsapp','WhatsApp','proximamente');
 INSERT INTO public.user_approvals(user_id,status,registered_at) VALUES(target_user,'pendiente',t)
 ON CONFLICT(user_id) DO UPDATE SET status='pendiente',approved_at=NULL,decided_at=NULL;
 IF final_state='aprobado' THEN PERFORM public.apply_pending_approval(target_user,'aprobado',t); END IF;
 INSERT INTO public.test_account_resets(admin_id,target_user_id,final_state,reset_at) VALUES(auth.uid(),target_user,final_state,t);
END $$;

REVOKE EXECUTE ON FUNCTION public.set_test_account(uuid,boolean) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.reset_test_account(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_test_account(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_test_account(uuid,text) TO authenticated;