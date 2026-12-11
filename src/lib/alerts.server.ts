import type { Json } from '@/integrations/supabase/types';
import { alertHintLine, alertText, alertVisual, asksCalendar, readAlertState, type AlertState } from './alert-chat';
import { ruleInputSchema, ruleTitle, stepsAlert, trainingAlert, type AlertResult, type RuleInput } from './alerts';
import { madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { madridInstant } from './chat-free';
import { weekStart } from './goals';
import { sources, trainingResult, walkGap, type Sources } from './goals.server';
import type { Db } from './sync/types';

export type RuleView = RuleInput & { id: string; active: boolean; /** Sessions or steps so far this week. */ done: number };
export interface AlertsState { garmin: boolean; calendar: boolean; rules: RuleView[] }
/** What the user changed for this week only, carried from one message of the conversation to the next. */
export type WeekChanges = Pick<AlertState, 'weekTarget' | 'skipDays' | 'blocked'>;
export const NO_CHANGES: WeekChanges = { weekTarget: null, skipDays: [], blocked: [] };

const stepRows = async (db: Db, userId: string, from: string, to: string) => {
 const { data, error } = await db.from('garmin_daily').select('day,steps').eq('user_id', userId).gte('day', from).lte('day', to);
 if (error) throw new Error('No se han podido consultar tus pasos.');
 return data ?? [];
};

/** What the Reglas tab shows: the saved rules with this week's progress. */
export async function alertsState(db: Db, userId: string, now = new Date()): Promise<AlertsState> {
 const today = madridDate(now), monday = weekStart(today);
 const [connected, rules, sessions, steps] = await Promise.all([
  sources(db, userId),
  db.from('alert_rules').select('id,metric,settings,active').eq('user_id', userId).order('created_at', { ascending: false }),
  db.from('documents').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', new Date(madridInstant(monday, 0)).toISOString()).lte('source_modified_at', now.toISOString()),
  stepRows(db, userId, monday, today),
 ]);
 if (rules.error || sessions.error) throw new Error('No se han podido cargar tus avisos.');
 const walked = steps.reduce((sum, row) => sum + (row.steps ?? 0), 0);
 return {
  garmin: connected.garmin, calendar: connected.calendar,
  rules: (rules.data ?? []).flatMap(row => { const rule = ruleInputSchema.safeParse({ metric: row.metric, settings: row.settings }); return rule.success ? [{ ...rule.data, id: row.id, active: row.active, done: rule.data.metric === 'entrenos' ? sessions.count ?? 0 : walked }] : []; }),
 };
}

/** Saves a confirmed draft. A rule can only be saved with the sources it reads connected. */
export async function createRule(db: Db, userId: string, rule: RuleInput): Promise<void> {
 const connected = await sources(db, userId);
 if (!connected.garmin) throw new Error('Conecta Garmin Connect para guardar esta regla.');
 if (rule.metric === 'entrenos' && !connected.calendar) throw new Error('Las reglas de entrenos necesitan también Google Calendar conectado, para buscar huecos.');
 const { error } = await db.from('alert_rules').insert({ user_id: userId, metric: rule.metric, settings: rule.settings as unknown as NonNullable<Json> });
 if (error) throw new Error('No se ha podido guardar la regla.');
}
export async function setRuleActive(db: Db, userId: string, id: string, active: boolean): Promise<void> {
 const { error } = await db.from('alert_rules').update({ active, updated_at: new Date().toISOString() }).eq('id', id).eq('user_id', userId);
 if (error) throw new Error('No se ha podido cambiar la regla.');
}
/** Deleting a rule also removes its conversation (database cascade). */
export async function deleteRule(db: Db, userId: string, id: string): Promise<void> {
 const { error } = await db.from('alert_rules').delete().eq('id', id).eq('user_id', userId);
 if (error) throw new Error('No se ha podido eliminar la regla.');
}

export async function readRule(db: Db, userId: string, id: string): Promise<{ rule: RuleInput; active: boolean }> {
 const { data: row, error } = await db.from('alert_rules').select('metric,settings,active').eq('id', id).eq('user_id', userId).maybeSingle();
 const rule = ruleInputSchema.safeParse({ metric: row?.metric, settings: row?.settings });
 if (error || !row || !rule.success) throw new Error('No se ha encontrado la regla.');
 return { rule: rule.data, active: row.active };
}

/**
 * The week of a rule worked out in code from stored data, with what the user changed for this week applied. Google
 * Calendar is refreshed like an agenda question before any gap is looked for (the sessions of a training rule, the
 * walk of a steps rule that is behind). `garminStale`: the Garmin sync a check runs first did not complete.
 */
export async function ruleResult(db: Db, userId: string, rule: RuleInput, now: Date, connected: Sources, changes: WeekChanges, garminStale = false): Promise<AlertResult> {
 const title = ruleTitle(rule), avoid = { skipDays: changes.skipDays, blocked: changes.blocked };
 if (rule.metric === 'entrenos') {
  const settings = changes.weekTarget === null ? rule.settings : { ...rule.settings, target: changes.weekTarget };
  return trainingAlert(title, await trainingResult(db, userId, settings, now, connected, avoid), garminStale);
 }
 if (!connected.garmin) throw new Error('Conecta Garmin Connect para comprobar esta regla.');
 const today = madridDate(now);
 const settings = changes.weekTarget === null ? rule.settings : { ...rule.settings, target: changes.weekTarget };
 const result = stepsAlert(title, settings, await stepRows(db, userId, addDays(weekStart(today), -7), today), now, connected.garminSyncedAt, garminStale);
 return result.onPace ? result : { ...result, ...await walkGap(db, userId, now, connected, avoid) };
}

/** The one conversation of a rule, created the first time Second Brain has something to say in it. */
export async function ruleConversation(db: Db, userId: string, ruleId: string, title: string): Promise<string> {
 const find = async () => (await db.from('conversations').select('id').eq('user_id', userId).eq('rule_id', ruleId).maybeSingle()).data?.id ?? null;
 let id = await find();
 if (!id) {
  const created = await db.from('conversations').insert({ user_id: userId, title, kind: 'aviso', rule_id: ruleId }).select('id').maybeSingle();
  // Another check of the same rule got there first: one conversation per rule, so join it.
  id = created.data?.id ?? await find();
 }
 if (!id) throw new Error('No se ha podido abrir la conversación del aviso.');
 return id;
}

/** The state left by the newest message of Second Brain in the conversation. */
export async function latestState(db: Db, conversationId: string): Promise<AlertState | null> {
 const { data, error } = await db.from('messages').select('answer_metadata').eq('conversation_id', conversationId).eq('role', 'assistant').order('created_at', { ascending: false }).limit(30);
 if (error) throw new Error('No se ha podido leer la conversación del aviso.');
 for (const row of data ?? []) { const state = readAlertState(row.answer_metadata); if (state) return state; }
 return null;
}

export interface NewMessage { id?: string; role: 'user' | 'assistant'; content: string; metadata?: Record<string, unknown> }
/** Adds messages in the order given (each a millisecond after the one before, so they are read back in that order). */
export async function postMessages(db: Db, userId: string, conversationId: string, messages: NewMessage[], unread: boolean): Promise<void> {
 const base = Date.now();
 const { error } = await db.from('messages').insert(messages.map((message, index) => ({
  // Every row carries the same keys: a batch insert refuses rows of different shapes.
  id: message.id ?? crypto.randomUUID(), conversation_id: conversationId, user_id: userId, role: message.role, content: message.content, citations: [],
  created_at: new Date(base + index).toISOString(), answer_metadata: (message.metadata ?? {}) as unknown as NonNullable<Json>,
 })));
 if (error) throw new Error('No se ha podido guardar el mensaje en la conversación.');
 await db.from('conversations').update({ updated_at: new Date(base + messages.length).toISOString(), ...(unread ? { unread: true } : {}) }).eq('id', conversationId).eq('user_id', userId);
}

/** The message of Second Brain for a result: opening lines, what follows them, the week's chart and the state replies act on. */
export function alertMessage(intro: string, result: AlertResult, week: string, changes: WeekChanges): NewMessage {
 const state: AlertState = { result, week, ...changes, pending: asksCalendar(result) ? 'calendar' : null, pendingTarget: null };
 return { role: 'assistant', content: alertText(intro, result), metadata: { visual: alertVisual(result), alert: state } };
}

/**
 * One check of a rule: Second Brain writes to the rule's conversation as if asked «¿cómo voy con mi objetivo?». The
 * figures and the chart are code; a model only words the opening lines and a template replaces them when it fails.
 * What the user changed earlier in the same week (target, days they cannot train) still applies. Garmin is synced
 * first, as Calendar is before looking for gaps; when that fails the check uses what is stored and says so.
 * Returns the conversation the message was added to.
 */
export async function checkRule(db: Db, userId: string, id: string, now = new Date()): Promise<string> {
 const { rule, active } = await readRule(db, userId, id);
 if (!active) throw new Error('La regla está en pausa. Reanúdala para comprobarla.');
 const { refreshGarmin } = await import('./garmin-refresh.server');
 const garminStale = await refreshGarmin(db, userId, now) === 'sin_actualizar';
 const connected = await sources(db, userId);
 const conversationId = await ruleConversation(db, userId, id, ruleTitle(rule));
 const week = weekStart(madridDate(now)), previous = await latestState(db, conversationId);
 const changes: WeekChanges = previous?.week === week ? { weekTarget: previous.weekTarget, skipDays: previous.skipDays, blocked: previous.blocked } : NO_CHANGES;
 const result = await ruleResult(db, userId, rule, now, connected, changes, garminStale);
 const { writeIntro } = await import('./alert-text.server');
 await postMessages(db, userId, conversationId, [alertMessage(await writeIntro(result), result, week, changes)], true);
 return conversationId;
}

/** The line under a chat answer about this week's sessions or steps: the conversation of the newest rule of that metric, or the invitation to create one. */
export async function alertHint(db: Db, userId: string, metric: RuleInput['metric']): Promise<string> {
 const { data: rule } = await db.from('alert_rules').select('id').eq('user_id', userId).eq('metric', metric).order('created_at', { ascending: false }).limit(1).maybeSingle();
 const { data: conversation } = rule ? await db.from('conversations').select('id').eq('user_id', userId).eq('rule_id', rule.id).maybeSingle() : { data: null };
 return alertHintLine(conversation?.id ?? null, !!rule);
}
