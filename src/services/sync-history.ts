import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

export type SyncHistoryRun = Database['public']['Tables']['sync_runs']['Row'];
export const MAX_HISTORY_LINES = 10;
export type SyncHistoryLine = { run: SyncHistoryRun; count: number; oldest: string };

const unchanged = (run: SyncHistoryRun) => run.status === 'completada' && run.new_documents === 0 && run.updated_documents === 0;

export function groupSyncHistory(runs: readonly SyncHistoryRun[]): SyncHistoryLine[] {
 const lines: SyncHistoryLine[] = [];
 for (const run of [...runs].sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))) {
  const previous = lines.at(-1);
  if (previous && unchanged(previous.run) && unchanged(run)) {
   previous.count += 1;
   previous.oldest = run.started_at;
  } else lines.push({ run, count: 1, oldest: run.started_at });
 }
 return lines;
}

// Read only owner-visible history; finish the tenth group before limiting the display.
export async function getSyncHistory(connectionId: string): Promise<SyncHistoryLine[]> {
 const runs: SyncHistoryRun[] = [];
 const batchSize = 100;
 for (let offset = 0; ; offset += batchSize) {
  const { data, error } = await supabase.from('sync_runs').select('*').eq('connection_id', connectionId)
   .order('started_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + batchSize - 1);
  if (error) throw new Error('No se pudo cargar el historial.');
  runs.push(...(data ?? []));
  const lines = groupSyncHistory(runs);
  if ((data?.length ?? 0) < batchSize || lines.length > MAX_HISTORY_LINES) return lines.slice(0, MAX_HISTORY_LINES);
 }
}

const time = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
const dayKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
export function shortSyncDate(iso: string, now = new Date()): string {
 const date = new Date(iso);
 const today = dayKey(now);
 // Subtract a calendar day at midday to remain correct over daylight-saving changes.
 const yesterday = new Date(`${today}T12:00:00Z`);
 yesterday.setUTCDate(yesterday.getUTCDate() - 1);
 const label = dayKey(date) === today ? 'Hoy' : dayKey(date) === dayKey(yesterday) ? 'Ayer'
  : new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short' }).format(date).replace('.', '');
 return `${label} ${time.format(date)}`;
}
export function syncTimeRange(line: SyncHistoryLine): string {
 const sameDay = dayKey(new Date(line.oldest)) === dayKey(new Date(line.run.started_at));
 return sameDay ? `${time.format(new Date(line.oldest))} – ${time.format(new Date(line.run.started_at))}`
  : `${shortSyncDate(line.oldest)} – ${shortSyncDate(line.run.started_at)}`;
}