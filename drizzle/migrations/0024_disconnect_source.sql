-- A deleted document leaves a snapshot in the citations that pointed at it, so old conversations keep title and source link.
CREATE OR REPLACE FUNCTION public.keep_removed_citations() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF OLD.is_sample THEN RETURN OLD; END IF;
 UPDATE public.messages m SET citations = (
   SELECT jsonb_agg(CASE WHEN e->>'document_id' IN (OLD.id, OLD.external_id)
     THEN e || jsonb_build_object('removed', jsonb_build_object('title', OLD.title, 'source', OLD.source, 'type', OLD.type, 'url', OLD.external_url, 'date', coalesce(OLD.source_modified_at, OLD.updated_at)))
     ELSE e END ORDER BY ord)
   FROM jsonb_array_elements(m.citations) WITH ORDINALITY x(e, ord))
 WHERE m.user_id = OLD.user_id AND jsonb_typeof(m.citations) = 'array'
   AND (m.citations @> jsonb_build_array(jsonb_build_object('document_id', OLD.id))
     OR m.citations @> jsonb_build_array(jsonb_build_object('document_id', OLD.external_id)));
 RETURN OLD;
END $$;
REVOKE EXECUTE ON FUNCTION public.keep_removed_citations() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS keep_removed_citations ON public.documents;
CREATE TRIGGER keep_removed_citations BEFORE DELETE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.keep_removed_citations();

-- One rule for every source: disconnecting removes its documents (chunks cascade), its selection and its sync state.
CREATE OR REPLACE FUNCTION public.disconnect_source(_source text) RETURNS integer
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); conn public.connections; removed integer := 0;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
 SELECT * INTO conn FROM public.connections WHERE user_id = uid AND source = _source AND status <> 'proximamente' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 DELETE FROM public.sync_runs WHERE user_id = uid AND connection_id = conn.id AND NOT is_sample;
 DELETE FROM public.connection_folders WHERE user_id = uid AND connection_id = conn.id;
 DELETE FROM public.documents WHERE user_id = uid AND source::text = _source AND NOT is_sample;
 GET DIAGNOSTICS removed = ROW_COUNT;
 UPDATE public.connections SET status = 'desconectado', document_count = 0, last_synced_at = NULL, notion_cursor = NULL,
   notion_oauth_nonce = NULL, oauth_nonce = NULL, attention_message = NULL, needs_reauth = false,
   account_email = NULL, account_name = NULL, connected_at = NULL
 WHERE id = conn.id AND user_id = uid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Conexión no disponible'; END IF;
 RETURN removed;
END $$;
REVOKE EXECUTE ON FUNCTION public.disconnect_source(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disconnect_source(text) TO authenticated, service_role;

-- Leftovers of Drive disconnections made before this rule (Drive is only ever disconnected by its owner).
DELETE FROM public.documents d USING public.connections c
 WHERE c.source = 'drive' AND c.status = 'desconectado' AND d.user_id = c.user_id AND d.source = 'drive' AND NOT d.is_sample;
DELETE FROM public.sync_runs r USING public.connections c
 WHERE c.source = 'drive' AND c.status = 'desconectado' AND r.connection_id = c.id AND NOT r.is_sample;
DELETE FROM public.connection_folders f USING public.connections c
 WHERE c.source = 'drive' AND c.status = 'desconectado' AND f.connection_id = c.id;
UPDATE public.connections c SET last_synced_at = NULL,
  document_count = (SELECT count(*) FROM public.documents d WHERE d.user_id = c.user_id AND d.source = 'drive' AND NOT d.inaccessible AND NOT d.is_sample)
 WHERE c.source = 'drive' AND c.status = 'desconectado';