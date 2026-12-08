import { supabase } from '@/integrations/supabase/client';
import type { SyncHealthConnection } from '@/lib/sync-status';

const RUN_FRESH_MS = 30 * 60 * 1000;

/** Solo lee el estado guardado (conexiones y sync_runs); no llama a ninguna fuente. */
export async function getSyncHealthConnections(now = Date.now()): Promise<SyncHealthConnection[]> {
 const { data: conns, error } = await supabase.from('connections').select('id,provider,source,attention_message').eq('status', 'conectado').order('created_at');
 if (error) throw new Error('No se ha podido leer el estado de las conexiones.');
 if (!conns?.length) return [];
 const { data: runs } = await supabase.from('sync_runs').select('connection_id,status,trigger,started_at,finished_at,lease_until,error_message').eq('is_sample', false).in('connection_id', conns.map(c => c.id)).order('started_at', { ascending: false }).limit(200);
 // A source that works on chosen folders has nothing to sync until some are chosen: it is neither a problem nor in progress.
 const withFolders = new Set(((await supabase.from('connection_folders').select('connection_id')).data ?? []).map(f => f.connection_id));
 // Without chosen calendars Google Calendar has nothing to sync either; it still counts when its permission needs renewing.
 return conns.filter(c => (c.source !== 'drive' && c.source !== 'calendar') || withFolders.has(c.id) || (c.source === 'calendar' && !!c.attention_message)).map(c => {
  const mine = (runs ?? []).filter(r => r.connection_id === c.id);
  const ok = mine.filter(r => r.status === 'completada' && r.finished_at).sort((a, b) => b.finished_at!.localeCompare(a.finished_at!))[0];
  const running = mine.some(r => r.status === 'en_curso' && (Date.parse(r.lease_until ?? '') > now || now - Date.parse(r.started_at) < RUN_FRESH_MS));
  const lastDone = mine.find(r => r.status !== 'en_curso');
  return { id: c.id, name: c.provider, lastOk: ok?.finished_at ?? null, lastOkTrigger: (ok?.trigger as 'manual' | 'automatica' | undefined) ?? null, running, failed: !!c.attention_message || lastDone?.status === 'error', attention: c.attention_message, lastError: lastDone?.status === 'error' ? lastDone.error_message : null };
 });
}
