import { madridDate } from './calendar-events';
import { addDays, dedupeEvents, sortEvents } from './chat-agenda';
import { agendaCalendar, indexedRange, refreshCalendar } from './chat-agenda.server';
import { madridInstant } from './chat-free';
import { DEFAULT_GOAL_SETTINGS, REQUEST_DAYS, SESSION_MINUTES, WALK_MINUTES, firstGap, requestedSessions, weekStart, weeklyTraining, type GoalResult, type GoalSettings, type SessionRequest, type TrainingAvoid } from './goals';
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
 * the answer out in code. Garmin is not called here (a check syncs it first, see refreshGarmin) and nothing is saved.
 */
export async function trainingResult(db: Db, userId: string, settings: GoalSettings, now: Date, connected: Sources, avoid: TrainingAvoid = {}): Promise<GoalResult> {
 if (!connected.garmin || !connected.calendar) throw new Error(MISSING);
 const today = madridDate(now), monday = weekStart(today);
 const from = new Date(madridInstant(addDays(monday, -7), 0)).toISOString();
 const calendar = await freshEvents(db, userId, now, connected, addDays(monday, 7));
 const { data: activities, error } = await db.from('documents').select('source_modified_at,activity').eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', from).lte('source_modified_at', now.toISOString()).limit(1000);
 if (error) throw new Error('No se han podido consultar tus actividades.');
 const done = (activities ?? []).flatMap(row => {
  if (!row.source_modified_at) return [];
  const seconds = (row.activity as { duration?: unknown } | null)?.duration;
  return [{ start: row.source_modified_at, end: typeof seconds === 'number' && seconds > 0 ? new Date(Date.parse(row.source_modified_at) + seconds * 1000).toISOString() : null }];
 });
 return weeklyTraining(settings, done, calendar.events, now, { calendar: calendar.syncedAt, garmin: connected.garminSyncedAt, calendarStale: calendar.stale }, avoid);
}

/** Google Calendar refreshed the way an agenda question does, then the indexed events from today up to (not including) `until`. */
async function freshEvents(db: Db, userId: string, now: Date, connected: Sources, until: string) {
 const calendar = await agendaCalendar(db, userId);
 const refresh = calendar ? await refreshCalendar(db, userId, calendar, now) : 'sin_actualizar';
 const bounds = { start: new Date(madridInstant(madridDate(now), 0)).toISOString(), end: new Date(madridInstant(until, 0)).toISOString() };
 return { events: sortEvents(dedupeEvents(await indexedRange(db, bounds, userId))), stale: refresh === 'sin_actualizar', syncedAt: refresh === 'actualizado' ? new Date().toISOString() : connected.calendarSyncedAt };
}

/** Hours in which a steps rule proposes a walk. Steps rules store no hours of their own: the default training hours are used. */
export const WALK_HOURS = { weekdays: DEFAULT_GOAL_SETTINGS.weekdays, weekend: DEFAULT_GOAL_SETTINGS.weekend };
/**
 * The walk a steps rule proposes when the week is behind: the first free gap today or tomorrow, with the training gap
 * rules (Calendar refreshed first; if that fails, the last synced events are used and `calendarStale` says so).
 * Without Google Calendar connected there is nothing to propose.
 */
export async function walkGap(db: Db, userId: string, now: Date, connected: Sources, avoid: TrainingAvoid = {}): Promise<{ walk: { start: string; end: string } | null; calendarStale: boolean }> {
 if (!connected.calendar) return { walk: null, calendarStale: false };
 const calendar = await freshEvents(db, userId, now, connected, addDays(madridDate(now), 2));
 const walk = firstGap(WALK_HOURS, calendar.events, now, WALK_MINUTES, avoid);
 return { walk, calendarStale: calendar.stale && walk !== null };
}

/**
 * The sessions (or, for a steps rule, the walks) a user asked for in an alert conversation, placed by the gap rules:
 * Calendar is refreshed first and today's activities count towards the daily maximum. Nothing is created here.
 */
export async function requestedGaps(db: Db, userId: string, hours: Pick<GoalSettings, 'weekdays' | 'weekend'> | null, now: Date, connected: Sources, requests: SessionRequest[], avoid: TrainingAvoid = {}) {
 if (!connected.calendar) throw new Error('Conecta Google Calendar para que pueda buscarte huecos.');
 const today = madridDate(now);
 const calendar = await freshEvents(db, userId, now, connected, addDays(today, REQUEST_DAYS));
 let done: { start: string; end: string | null }[] = [];
 if (hours) {
  const { data, error } = await db.from('documents').select('source_modified_at,activity').eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', new Date(madridInstant(today, 0)).toISOString()).lte('source_modified_at', now.toISOString()).limit(50);
  if (error) throw new Error('No se han podido consultar tus actividades.');
  done = (data ?? []).flatMap(row => {
   if (!row.source_modified_at) return [];
   const seconds = (row.activity as { duration?: unknown } | null)?.duration;
   return [{ start: row.source_modified_at, end: typeof seconds === 'number' && seconds > 0 ? new Date(Date.parse(row.source_modified_at) + seconds * 1000).toISOString() : null }];
  });
 }
 return { ...requestedSessions(hours ?? WALK_HOURS, done, calendar.events, now, requests, hours ? SESSION_MINUTES : WALK_MINUTES, avoid), calendarStale: calendar.stale };
}
