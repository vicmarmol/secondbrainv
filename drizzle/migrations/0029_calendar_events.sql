ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'evento';

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS event jsonb;
COMMENT ON COLUMN public.documents.event IS 'Google Calendar event details (start, end, allDay, calendar, location, attendees); null for every other document.';

CREATE OR REPLACE FUNCTION public.finish_calendar_sync(sync_id uuid, sync_progress jsonb, new_count integer, updated_count integer, owner uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE r public.sync_runs; uid uuid; removed_count integer := 0; indexed_count integer;
BEGIN
 uid := coalesce(auth.uid(), CASE WHEN auth.role()='service_role' THEN owner END);
 IF uid IS NULL OR (auth.uid() IS NOT NULL AND owner <> auth.uid()) THEN RAISE EXCEPTION 'Sincronización no disponible'; END IF;
 SELECT * INTO r FROM public.sync_runs WHERE id=sync_id AND user_id=uid AND status='en_curso' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sincronización no disponible'; END IF;
 PERFORM 1 FROM public.connections WHERE id=r.connection_id AND user_id=uid AND source='calendar' AND status='conectado' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Google Calendar desconectado'; END IF;
 -- Events are removed only after every chosen calendar was listed to its last page.
 IF coalesce((sync_progress->>'started')::boolean,false) IS NOT TRUE
  OR jsonb_array_length(coalesce(sync_progress->'queue','[]'::jsonb)) > 0 THEN
  RAISE EXCEPTION 'Recorrido incompleto';
 END IF;
 DELETE FROM public.documents d WHERE d.user_id=uid AND d.source='calendar' AND NOT d.is_sample AND d.seen_sync_id IS DISTINCT FROM sync_id;
 GET DIAGNOSTICS removed_count = ROW_COUNT;
 SELECT count(*) INTO indexed_count FROM public.documents WHERE user_id=uid AND source='calendar' AND NOT excluded AND NOT is_sample;
 UPDATE public.connections SET last_synced_at=now(), document_count=indexed_count, attention_message=NULL WHERE id=r.connection_id AND user_id=uid;
 UPDATE public.sync_runs SET progress=jsonb_set(sync_progress, '{summary,removed}', to_jsonb(removed_count), true), new_documents=new_count, updated_documents=updated_count, status='completada', finished_at=now(), lease_until=NULL WHERE id=r.id AND user_id=uid;
 RETURN removed_count;
END $function$;

REVOKE EXECUTE ON FUNCTION public.finish_calendar_sync(uuid, jsonb, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_calendar_sync(uuid, jsonb, integer, integer, uuid) TO authenticated, service_role;