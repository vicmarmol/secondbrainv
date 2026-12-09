import type { Json } from '@/integrations/supabase/types';
import { madridDate } from './calendar-events';
import { addDays, dedupeEvents, sortEvents } from './chat-agenda';
import { agendaCalendar, indexedRange, refreshCalendar } from './chat-agenda.server';
import { madridInstant } from './chat-free';
import { DEFAULT_GOAL_SETTINGS, WEEKLY_TRAINING, goalResultSchema, readGoalSettings, weekStart, weeklyTraining, type GoalResult, type GoalSettings } from './goals';
import type { Db } from './sync/types';

export interface GoalState { garmin: boolean; calendar: boolean; active: boolean; settings: GoalSettings; lastRun: GoalResult | null }
const MISSING = 'Para usar este objetivo, Garmin Connect y Google Calendar tienen que estar conectados.';

async function sources(db: Db, userId: string) {
 const { data, error } = await db.from('connections').select('source,status,last_synced_at').eq('user_id', userId).in('source', ['garmin', 'calendar']);
 if (error) throw new Error('No se han podido consultar tus conexiones.');
 const of = (source: string) => (data ?? []).find(row => row.source === source);
 const garmin = of('garmin'), calendar = of('calendar');
 return { garmin: garmin?.status === 'conectado', calendar: calendar?.status === 'conectado', garminSyncedAt: garmin?.last_synced_at ?? null, calendarSyncedAt: calendar?.last_synced_at ?? null };
}

/** The weekly training goal of the signed-in user: what it needs, its settings and the last calculation saved. */
export async function goalState(db: Db, userId: string): Promise<GoalState> {
 const [connected, goal, run] = await Promise.all([
  sources(db, userId),
  db.from('goals').select('active,settings').eq('user_id', userId).eq('kind', WEEKLY_TRAINING).maybeSingle(),
  db.from('goal_runs').select('result').eq('user_id', userId).eq('kind', WEEKLY_TRAINING).order('ran_at', { ascending: false }).limit(1).maybeSingle(),
 ]);
 if (goal.error || run.error) throw new Error('No se ha podido cargar tu objetivo.');
 const last = goalResultSchema.safeParse(run.data?.result);
 return { garmin: connected.garmin, calendar: connected.calendar, active: goal.data?.active === true, settings: goal.data ? readGoalSettings(goal.data.settings) : DEFAULT_GOAL_SETTINGS, lastRun: last.success ? last.data : null };
}

/** Saves the settings; the goal can only be switched on while both sources are connected. */
export async function saveGoal(db: Db, userId: string, input: { active: boolean; settings: GoalSettings }): Promise<GoalState> {
 if (input.active) { const connected = await sources(db, userId); if (!connected.garmin || !connected.calendar) throw new Error(MISSING); }
 const { error } = await db.from('goals').upsert({ user_id: userId, kind: WEEKLY_TRAINING, active: input.active, settings: input.settings as unknown as NonNullable<Json>, updated_at: new Date().toISOString() }, { onConflict: 'user_id,kind' });
 if (error) throw new Error('No se han podido guardar los ajustes.');
 return goalState(db, userId);
}

/**
 * «¿Cómo voy?»: refreshes Google Calendar the way an agenda question does (normal sync, limited wait), reads the stored
 * activities and indexed events, works the answer out in code and saves it with its date. Garmin is never called.
 */
export async function runGoal(db: Db, userId: string, now: Date): Promise<GoalState> {
 const [connected, goal] = await Promise.all([sources(db, userId), db.from('goals').select('active,settings').eq('user_id', userId).eq('kind', WEEKLY_TRAINING).maybeSingle()]);
 if (!connected.garmin || !connected.calendar) throw new Error(MISSING);
 if (goal.error || !goal.data?.active) throw new Error('Activa el objetivo antes de calcular.');
 const calendar = await agendaCalendar(db, userId);
 const refresh = calendar ? await refreshCalendar(db, userId, calendar, now) : 'sin_actualizar';
 const calendarSyncedAt = refresh === 'actualizado' ? new Date().toISOString() : connected.calendarSyncedAt;
 const today = madridDate(now), monday = weekStart(today);
 const from = new Date(madridInstant(addDays(monday, -7), 0)).toISOString();
 const { data: activities, error } = await db.from('documents').select('source_modified_at').eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', from).lte('source_modified_at', now.toISOString()).limit(1000);
 if (error) throw new Error('No se han podido consultar tus actividades.');
 const bounds = { start: new Date(madridInstant(today, 0)).toISOString(), end: new Date(madridInstant(addDays(monday, 7), 0)).toISOString() };
 const events = sortEvents(dedupeEvents(await indexedRange(db, bounds)));
 const result = weeklyTraining(readGoalSettings(goal.data.settings), (activities ?? []).flatMap(row => row.source_modified_at ? [row.source_modified_at] : []), events, now, { calendar: calendarSyncedAt, garmin: connected.garminSyncedAt, calendarStale: refresh === 'sin_actualizar' });
 const saved = await db.from('goal_runs').insert({ user_id: userId, kind: WEEKLY_TRAINING, ran_at: result.ranAt, result: result as unknown as NonNullable<Json> });
 if (saved.error) throw new Error('No se ha podido guardar el cálculo.');
 return goalState(db, userId);
}
