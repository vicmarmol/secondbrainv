import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

// "Sincronizar ahora" for Google Calendar runs the same generic engine as the hourly job, started from the client.
export const beginCalendarSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { supabase: db, userId } = context;
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(db);
 const { data: connection, error } = await db.from('connections').select('id').eq('user_id', userId).eq('source', 'calendar').single();
 if (error || !connection) throw new Error('No se ha encontrado tu conexión de Google Calendar.');
 const { startSync } = await import('./sync/engine.server');
 const runId = await startSync(db, userId, connection.id, 'manual');
 if (!runId) throw new Error('No se ha podido iniciar la sincronización.');
 return runId;
});
export const stepCalendarSync = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ runId: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { stepSync } = await import('./sync/engine.server');
 return stepSync(context.supabase, context.userId, data.runId);
});
