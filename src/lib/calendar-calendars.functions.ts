import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { CALENDAR_ID_PATTERN, MAX_CALENDARS } from './calendar-calendars';
import type { Db } from './sync/types';

/** Same gates as connecting: active access and a connected Google Calendar. */
async function calendarConnection(db: Db, userId: string) {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(db);
 const { data: row, error } = await db.from('connections').select('id,status').eq('user_id', userId).eq('source', 'calendar').single();
 if (error || !row || row.status !== 'conectado') throw new Error('Conecta tu cuenta de Google Calendar.');
 return row;
}

/** The connected account's calendars, for the picker. Reads the calendar list only, never events. */
export const listCalendars = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 await calendarConnection(context.supabase, context.userId);
 const { calendarList } = await import('./calendar.server');
 return { calendars: await calendarList(context.supabase, context.userId) };
});

export const saveCalendars = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
 .inputValidator(z.object({ ids: z.array(z.string().regex(CALENDAR_ID_PATTERN)).max(MAX_CALENDARS) }))
 .handler(async ({ context, data }) => {
  const connection = await calendarConnection(context.supabase, context.userId);
  const { calendarList } = await import('./calendar.server');
  // Only calendars the connected account really has are saved, with the name Google gives them.
  const available = await calendarList(context.supabase, context.userId);
  const wanted = new Set(data.ids);
  const calendars = available.filter(item => wanted.has(item.id)).map(item => ({ id: item.id, name: item.name }));
  // The same store of "qué indexar" as Drive's folders: a calendar has no route, so its name is its path.
  const { error } = await context.supabase.rpc('replace_connection_folders', { _connection_id: connection.id, _folders: calendars.map(c => ({ ...c, path: c.name })) });
  if (error) throw new Error('No se han podido guardar los calendarios.');
  return { calendars };
 });
