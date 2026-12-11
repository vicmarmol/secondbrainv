import type { Json } from '@/integrations/supabase/types';
import { madridDate } from './calendar-events';
import { addDays, dedupeEvents, sortEvents } from './chat-agenda';
import { agendaCalendar, indexedRange, refreshCalendar } from './chat-agenda.server';
import { madridInstant } from './chat-free';
import { WEEKLY_TRAINING, goalConversationTitle, goalMessageText, readGoalSettings, weekStart, weeklyTraining, type GoalResult, type GoalSettings } from './goals';
import type { Db } from './sync/types';

const MISSING = 'Para comprobar los entrenos, Garmin Connect y Google Calendar tienen que estar conectados.';

export async function sources(db: Db, userId: string) {
 const { data, error } = await db.from('connections').select('source,status,last_synced_at').eq('user_id', userId).in('source', ['garmin', 'calendar']);
 if (error) throw new Error('No se han podido consultar tus conexiones.');
 const of = (source: string) => (data ?? []).find(row => row.source === source);
 const garmin = of('garmin'), calendar = of('calendar');
 return { garmin: garmin?.status === 'conectado', calendar: calendar?.status === 'conectado', garminSyncedAt: garmin?.last_synced_at ?? null, calendarSyncedAt: calendar?.last_synced_at ?? null };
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

export type Sources = Awaited<ReturnType<typeof sources>>;

/**
 * The one training calculation, behind a rule's check in «Avisos» and a chat question: refreshes Google Calendar the
 * way an agenda question does (normal sync, limited wait), reads the stored activities and indexed events and works
 * the answer out in code. Garmin is never called and nothing is saved here.
 */
export async function trainingResult(db: Db, userId: string, settings: GoalSettings, now: Date, connected: Sources): Promise<GoalResult> {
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
 return weeklyTraining(settings, done, events, now, { calendar: calendarSyncedAt, garmin: connected.garminSyncedAt, calendarStale: refresh === 'sin_actualizar' });
}

/** The training rule a chat question is answered with: the newest one that is not paused. */
export async function activeTrainingRule(db: Db, userId: string): Promise<GoalSettings | null> {
 const { data } = await db.from('alert_rules').select('settings').eq('user_id', userId).eq('metric', 'entrenos').eq('active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
 return data ? readGoalSettings(data.settings) : null;
}

/** A question about this week's training asked in the chat: the calculation is saved with its date and posted, with the question, to the week's goal conversation. */
export async function runGoal(db: Db, userId: string, now: Date, trigger: GoalTrigger = 'chat', question?: { id: string; content: string }): Promise<{ result: GoalResult; conversationId: string }> {
 const [connected, settings] = await Promise.all([sources(db, userId), activeTrainingRule(db, userId)]);
 if (!settings) throw new Error('Crea una regla de entrenos en Avisos antes de calcular.');
 const result = await trainingResult(db, userId, settings, now, connected);
 const saved = await db.from('goal_runs').insert({ user_id: userId, kind: WEEKLY_TRAINING, ran_at: result.ranAt, trigger, result: result as unknown as NonNullable<Json> });
 if (saved.error) throw new Error('No se ha podido guardar el cálculo.');
 const conversationId = await postToWeek(db, userId, result, { unread: trigger !== 'chat', question });
 return { result, conversationId };
}
