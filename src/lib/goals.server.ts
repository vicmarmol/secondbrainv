import { madridDate } from './calendar-events';
import { addDays, dedupeEvents, sortEvents } from './chat-agenda';
import { agendaCalendar, indexedRange, refreshCalendar } from './chat-agenda.server';
import { madridInstant } from './chat-free';
import { weekStart, weeklyTraining, type GoalResult, type GoalSettings, type TrainingAvoid } from './goals';
import type { Db } from './sync/types';

const MISSING = 'Para comprobar los entrenos, Garmin Connect y Google Calendar tienen que estar conectados.';

export async function sources(db: Db, userId: string) {
 const { data, error } = await db.from('connections').select('source,status,last_synced_at').eq('user_id', userId).in('source', ['garmin', 'calendar']);
 if (error) throw new Error('No se han podido consultar tus conexiones.');
 const of = (source: string) => (data ?? []).find(row => row.source === source);
 const garmin = of('garmin'), calendar = of('calendar');
 return { garmin: garmin?.status === 'conectado', calendar: calendar?.status === 'conectado', garminSyncedAt: garmin?.last_synced_at ?? null, calendarSyncedAt: calendar?.last_synced_at ?? null };
}

export type Sources = Awaited<ReturnType<typeof sources>>;

/**
 * The one training calculation, behind every check and reply of a training rule in «Avisos»: refreshes Google Calendar the
 * way an agenda question does (normal sync, limited wait), reads the stored activities and indexed events and works
 * the answer out in code. Garmin is never called and nothing is saved here.
 */
export async function trainingResult(db: Db, userId: string, settings: GoalSettings, now: Date, connected: Sources, avoid: TrainingAvoid = {}): Promise<GoalResult> {
 if (!connected.garmin || !connected.calendar) throw new Error(MISSING);
 const calendar = await agendaCalendar(db, userId);
 const refresh = calendar ? await refreshCalendar(db, userId, calendar, now) : 'sin_actualizar';
 const calendarSyncedAt = refresh === 'actualizado' ? new Date().toISOString() : connected.calendarSyncedAt;
 const today = madridDate(now), monday = weekStart(today);
 const from = new Date(madridInstant(addDays(monday, -7), 0)).toISOString();
 const { data: activities, error } = await db.from('documents').select('source_modified_at,activity').eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', from).lte('source_modified_at', now.toISOString()).limit(1000);
 if (error) throw new Error('No se han podido consultar tus actividades.');
 const bounds = { start: new Date(madridInstant(today, 0)).toISOString(), end: new Date(madridInstant(addDays(monday, 7), 0)).toISOString() };
 const events = sortEvents(dedupeEvents(await indexedRange(db, bounds, userId)));
 const done = (activities ?? []).flatMap(row => {
  if (!row.source_modified_at) return [];
  const seconds = (row.activity as { duration?: unknown } | null)?.duration;
  return [{ start: row.source_modified_at, end: typeof seconds === 'number' && seconds > 0 ? new Date(Date.parse(row.source_modified_at) + seconds * 1000).toISOString() : null }];
 });
 return weeklyTraining(settings, done, events, now, { calendar: calendarSyncedAt, garmin: connected.garminSyncedAt, calendarStale: refresh === 'sin_actualizar' }, avoid);
}
