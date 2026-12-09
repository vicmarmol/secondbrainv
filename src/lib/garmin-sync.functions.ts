import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { manualBlockText, manualSyncBlockedUntil } from './garmin-activities';

// "Sincronizar ahora" for Garmin Connect runs the same generic engine as the scheduled job, at most once per hour and user.
export const beginGarminSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { supabase: db, userId } = context;
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(db);
 const { data: connection, error } = await db.from('connections').select('id').eq('user_id', userId).eq('source', 'garmin').single();
 if (error || !connection) throw new Error('No se ha encontrado tu conexión de Garmin Connect.');
 const { data: runs, error: runsError } = await db.from('sync_runs').select('status,started_at,error_message').eq('connection_id', connection.id).eq('user_id', userId).eq('trigger', 'manual').order('started_at', { ascending: false }).limit(10);
 if (runsError) throw new Error('No se ha podido iniciar la sincronización.');
 // A run still under way is resumed, never counted against the limit.
 if (!(runs ?? []).some(run => run.status === 'en_curso')) {
  const until = manualSyncBlockedUntil((runs ?? []).map(run => ({ status: run.status, startedAt: run.started_at, error: run.error_message })), new Date());
  if (until) throw new Error(manualBlockText(until));
 }
 const { startSync } = await import('./sync/engine.server');
 const runId = await startSync(db, userId, connection.id, 'manual');
 if (!runId) throw new Error('No se ha podido iniciar la sincronización.');
 return runId;
});
export const stepGarminSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ runId: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { stepSync } = await import('./sync/engine.server');
 return stepSync(context.supabase, context.userId, data.runId);
});
