ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'documento';
ALTER TYPE public.document_type ADD VALUE IF NOT EXISTS 'presentacion';
ALTER TYPE public.document_status ADD VALUE IF NOT EXISTS 'sin_texto';

ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS folder_path text;
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS seen_sync_id uuid;

-- Completes a Drive run: files not seen in this full walk leave the index in the same transaction that marks the run complete.
CREATE OR REPLACE FUNCTION public.finish_drive_sync(sync_id uuid, sync_progress jsonb, new_count integer, updated_count integer, owner uuid)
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
 PERFORM 1 FROM public.connections WHERE id=r.connection_id AND user_id=uid AND source='drive' AND status='conectado' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Google Drive desconectado'; END IF;
 IF coalesce((sync_progress->>'started')::boolean,false) IS NOT TRUE
  OR jsonb_array_length(coalesce(sync_progress->'queue','[]'::jsonb)) > 0
  OR jsonb_array_length(coalesce(sync_progress->'pending','[]'::jsonb)) > 0 THEN
  RAISE EXCEPTION 'Recorrido incompleto';
 END IF;
 DELETE FROM public.documents d WHERE d.user_id=uid AND d.source='drive' AND NOT d.is_sample AND d.seen_sync_id IS DISTINCT FROM sync_id;
 GET DIAGNOSTICS removed_count = ROW_COUNT;
 SELECT count(*) INTO indexed_count FROM public.documents WHERE user_id=uid AND source='drive' AND NOT excluded AND NOT is_sample;
 UPDATE public.connections SET last_synced_at=now(), document_count=indexed_count, attention_message=NULL WHERE id=r.connection_id AND user_id=uid;
 UPDATE public.sync_runs SET progress=jsonb_set(sync_progress, '{summary,removed}', to_jsonb(removed_count), true), new_documents=new_count, updated_documents=updated_count, status='completada', finished_at=now(), lease_until=NULL WHERE id=r.id AND user_id=uid;
 RETURN removed_count;
END $function$;

REVOKE EXECUTE ON FUNCTION public.finish_drive_sync(uuid, jsonb, integer, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_drive_sync(uuid, jsonb, integer, integer, uuid) TO authenticated, service_role;