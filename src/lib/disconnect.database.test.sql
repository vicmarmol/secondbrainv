-- Disconnect rule for every source. Replace :uid and :source, run as one statement: it always ends with an error
-- carrying the result, so nothing is kept. Expected: removed = docs before; docsAfter, chunksAfter, runs = 0;
-- msgsAfter = msgs before; msgsWithRemoved >= citedMsgs; conn = (desconectado,0,,,,); other sources untouched.
DO $$
DECLARE uid uuid := ':uid'; src text := ':source'; before_docs int; before_msgs int; cited int; removed int; res text;
BEGIN
 SELECT count(*) INTO before_docs FROM documents WHERE user_id=uid AND source::text=src AND NOT is_sample;
 SELECT count(*) INTO before_msgs FROM messages WHERE user_id=uid;
 SELECT count(*) INTO cited FROM messages m WHERE m.user_id=uid AND EXISTS (SELECT 1 FROM jsonb_array_elements(m.citations) e JOIN documents d ON d.user_id=uid AND d.source::text=src AND e->>'document_id' IN (d.id, d.external_id));
 PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
 PERFORM set_config('role', 'authenticated', true);
 removed := public.disconnect_source(src);
 PERFORM set_config('role', 'postgres', true);
 SELECT format('docs=%s msgs=%s citedMsgs=%s | removed=%s docsAfter=%s chunksAfter=%s msgsAfter=%s msgsWithRemoved=%s runs=%s conn=%s',
  before_docs, before_msgs, cited, removed,
  (SELECT count(*) FROM documents WHERE user_id=uid AND source::text=src AND NOT is_sample),
  (SELECT count(*) FROM document_chunks c JOIN documents d ON d.id=c.document_id WHERE d.user_id=uid AND d.source::text=src AND NOT d.is_sample),
  (SELECT count(*) FROM messages WHERE user_id=uid),
  (SELECT count(*) FROM messages m WHERE m.user_id=uid AND EXISTS (SELECT 1 FROM jsonb_array_elements(m.citations) e WHERE e ? 'removed')),
  (SELECT count(*) FROM sync_runs r JOIN connections c ON c.id=r.connection_id WHERE c.user_id=uid AND c.source=src AND NOT r.is_sample),
  (SELECT row(status, document_count, last_synced_at, account_name, connected_at, notion_cursor)::text FROM connections WHERE user_id=uid AND source=src)) INTO res;
 RAISE EXCEPTION 'ROLLBACK_RESULT %', res;
END $$;
