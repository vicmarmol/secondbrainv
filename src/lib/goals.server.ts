import type { Json } from '@/integrations/supabase/types';
import { madridDate } from './calendar-events';
import { addDays, dedupeEvents, sortEvents } from './chat-agenda';
import { agendaCalendar, indexedRange, refreshCalendar } from './chat-agenda.server';
import { madridInstant } from './chat-free';
import { DEFAULT_GOAL_SETTINGS, WEEKLY_TRAINING, goalConversationTitle, goalMessageText, goalResultSchema, readGoalSettings, weekStart, weeklyTraining, type GoalResult, type GoalSettings } from './goals';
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

/** What started a run: the card button, the scheduled reminder or a question in the chat. */
export type GoalTrigger = 'manual' | 'automatica' | 'chat';

/**
 * Adds the result to the week's goal conversation («Entreno · semana del …»), creating it when the week has none yet,
 * so the first message there is Second Brain's. A question asked in the chat is saved just before its answer. Every
 * row names its owner: this also runs for scheduled work, without the user's session.
 */
async function postToWeek(db: Db, userId: string, result: GoalResult, options: { unread: boolean; question?: { id: string; content: string } | undefined }): Promise<string> {
 const week = weekStart(madridDate(new Date(result.ranAt)));
 const find = async () => (await db.from('conversations').select('id').eq('user_id', userId).eq('kind', 'objetivo').eq('goal_week', week).maybeSingle()).data?.id ?? null;
 let id = await find();
 if (!id) {
  const created = await db.from('conversations').insert({ user_id: userId, title: goalConversationTitle(week), kind: 'objetivo', goal_week: week, unread: options.unread }).select('id').maybeSingle();
  // Another run of the same week got there first: one conversation per week, so join it.
  id = created.data?.id ?? await find();
 }
 if (!id) throw new Error('No se ha podido abrir la conversación de la semana.');
 if (options.question) {
  const asked = await db.from('messages').insert({ id: options.question.id, conversation_id: id, user_id: userId, role: 'user', content: options.question.content, citations: [] });
  if (asked.error) throw new Error('No se ha podido guardar tu pregunta.');
 }
 const posted = await db.from('messages').insert({ conversation_id: id, user_id: userId, role: 'assistant', content: goalMessageText(result), citations: [], answer_metadata: { goal: result } as unknown as NonNullable<Json> });
 if (posted.error) throw new Error('No se ha podido guardar el aviso en la conversación.');
 await db.from('conversations').update({ updated_at: new Date().toISOString(), ...(options.unread ? { unread: true } : {}) }).eq('id', id).eq('user_id', userId);
 return id;
}

/**
 * The one calculation behind «¿Cómo voy?», the scheduled reminder and a chat question: refreshes Google Calendar the
 * way an agenda question does (normal sync, limited wait), reads the stored activities and indexed events, works the
 * answer out in code, saves it with its date and posts it to the week's goal conversation. Garmin is never called.
 */
export async function runGoal(db: Db, userId: string, now: Date, trigger: GoalTrigger = 'manual', question?: { id: string; content: string }): Promise<{ result: GoalResult; conversationId: string }> {
 const [connected, goal] = await Promise.all([sources(db, userId), db.from('goals').select('active,settings').eq('user_id', userId).eq('kind', WEEKLY_TRAINING).maybeSingle()]);
 if (!connected.garmin || !connected.calendar) throw new Error(MISSING);
 if (goal.error || !goal.data?.active) throw new Error('Activa el objetivo antes de calcular.');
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
 const result = weeklyTraining(readGoalSettings(goal.data.settings), done, events, now, { calendar: calendarSyncedAt, garmin: connected.garminSyncedAt, calendarStale: refresh === 'sin_actualizar' });
 const saved = await db.from('goal_runs').insert({ user_id: userId, kind: WEEKLY_TRAINING, ran_at: result.ranAt, trigger, result: result as unknown as NonNullable<Json> });
 if (saved.error) throw new Error('No se ha podido guardar el cálculo.');
 // Asked in the chat, the conversation is opened at once; any other run waits there with its unread mark.
 const conversationId = await postToWeek(db, userId, result, { unread: trigger !== 'chat', question });
 return { result, conversationId };
}
