import { needsRefresh } from './chat-agenda';
import { startSync, stepSync } from './sync/engine.server';
import type { Db } from './sync/types';

const REFRESH_BUDGET_MS = 25_000;

/**
 * Runs the normal Garmin sync (same engine as the daily job) before an alert check and waits for it a limited time,
 * like refreshCalendar does for Google Calendar. `sin_actualizar` means the check works with what is stored.
 */
export async function refreshGarmin(db: Db, userId: string, now: Date): Promise<'al_dia' | 'actualizado' | 'sin_actualizar'> {
 const { data: connection } = await db.from('connections').select('id,status,needs_reauth,last_synced_at').eq('user_id', userId).eq('source', 'garmin').maybeSingle();
 if (!connection || connection.status !== 'conectado' || connection.needs_reauth) return 'sin_actualizar';
 if (!needsRefresh(connection.last_synced_at, now)) return 'al_dia';
 try {
  // A sync already under way is continued, never duplicated.
  const runId = await startSync(db, userId, connection.id, 'automatica')
   ?? (await db.from('sync_runs').select('id').eq('connection_id', connection.id).eq('user_id', userId).eq('status', 'en_curso').maybeSingle()).data?.id;
  if (!runId) return 'sin_actualizar';
  const deadline = Date.now() + REFRESH_BUDGET_MS;
  while (Date.now() < deadline) {
   const progress = await stepSync(db, userId, runId);
   if (progress.error) return 'sin_actualizar';
   if (progress.done) return 'actualizado';
  }
 } catch { /* checked with what is stored */ }
 return 'sin_actualizar';
}
