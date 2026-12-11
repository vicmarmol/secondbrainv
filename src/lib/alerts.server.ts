import type { Json } from '@/integrations/supabase/types';
import { alertHintLine, alertText, alertVisual, draftExpired, draftHours, eventsDraft, proposalsOf, readAlertState, type AlertState, type RuleDraftState } from './alert-chat';
import { nextCheck, ruleInputSchema, ruleSummary, ruleTitle, scheduleAfter, stepsAlert, trainingAlert, type AlertResult, type RuleInput } from './alerts';
import { actionText, OPEN_STATUSES, readAction, type ChatAction } from './chat-action';
import { madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { madridInstant } from './chat-free';
import { weekStart } from './goals';
import { sources, trainingResult, walkGap, type Sources } from './goals.server';
import type { Db } from './sync/types';

export type RuleView = RuleInput & { id: string; active: boolean; /** Sessions or steps so far this week. */ done: number; /** When the hourly job next checks it; null before it was first worked out. */ nextCheckAt: string | null; /** The conversation of this alert. */ conversationId: string };
export interface AlertsState { garmin: boolean; calendar: boolean; rules: RuleView[] }
/** What the user changed for this week only, carried from one message of the conversation to the next. */
export type WeekChanges = Pick<AlertState, 'weekTarget' | 'skipDays' | 'blocked'>;
export const NO_CHANGES: WeekChanges = { weekTarget: null, skipDays: [], blocked: [] };

const stepRows = async (db: Db, userId: string, from: string, to: string) => {
 const { data, error } = await db.from('garmin_daily').select('day,steps').eq('user_id', userId).gte('day', from).lte('day', to);
 if (error) throw new Error('No se han podido consultar tus pasos.');
 return data ?? [];
};

/** What Avisos shows: every alert (rule) with this week's progress and the conversation it lives in. */
export async function alertsState(db: Db, userId: string, now = new Date()): Promise<AlertsState> {
 const today = madridDate(now), monday = weekStart(today);
 const [connected, rules, sessions, steps] = await Promise.all([
  sources(db, userId),
  db.from('alert_rules').select('id,metric,settings,active,next_check_at').eq('user_id', userId).order('created_at', { ascending: false }),
  db.from('documents').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('source', 'garmin').eq('type', 'actividad').gte('source_modified_at', new Date(madridInstant(monday, 0)).toISOString()).lte('source_modified_at', now.toISOString()),
  stepRows(db, userId, monday, today),
 ]);
 if (rules.error || sessions.error) throw new Error('No se han podido cargar tus avisos.');
 const walked = steps.reduce((sum, row) => sum + (row.steps ?? 0), 0);
 const { data: threads } = await db.from('conversations').select('id,rule_id').eq('user_id', userId).eq('kind', 'aviso');
 const views: RuleView[] = [];
 for (const row of rules.data ?? []) {
  const rule = ruleInputSchema.safeParse({ metric: row.metric, settings: row.settings });
  if (!rule.success) continue;
  // Every alert has its conversation, also one saved before conversations existed or never checked.
  const conversationId = (threads ?? []).find(thread => thread.rule_id === row.id)?.id ?? await ruleConversation(db, userId, row.id, ruleTitle(rule.data));
  views.push({ ...rule.data, id: row.id, active: row.active, nextCheckAt: row.next_check_at, conversationId, done: rule.data.metric === 'entrenos' ? sessions.count ?? 0 : walked });
 }
 return { garmin: connected.garmin, calendar: connected.calendar, rules: views };
}

export interface TranscriptLine { role: 'user' | 'assistant'; content: string }
const ruleCard = (rule: RuleInput, status: RuleDraftState['status'], lead: string): NewMessage => ({ role: 'assistant', content: `${lead}: ${ruleTitle(rule)} · ${ruleSummary(rule)}.`, metadata: { ruleDraft: { rule, status } } });
/**
 * Creates the alert a configuration card was confirmed for. The thread it was drafted in becomes its conversation:
 * what was said there is kept, ending in the card as created. An alert needs the sources it reads connected.
 */
export async function createAlert(db: Db, userId: string, rule: RuleInput, transcript: TranscriptLine[]): Promise<{ id: string; conversationId: string }> {
 const connected = await sources(db, userId);
 if (!connected.garmin) throw new Error('Conecta Garmin Connect para crear este aviso.');
 if (rule.metric === 'entrenos' && !connected.calendar) throw new Error('Los avisos de entrenos necesitan también Google Calendar conectado, para buscar huecos.');
 const { data, error } = await db.from('alert_rules').insert({ user_id: userId, metric: rule.metric, settings: rule.settings as unknown as NonNullable<Json>, next_check_at: nextCheck(rule.settings, new Date()) }).select('id').maybeSingle();
 if (error || !data) throw new Error('No se ha podido crear el aviso.');
 const conversationId = await ruleConversation(db, userId, data.id, ruleTitle(rule));
 await postMessages(db, userId, conversationId, [...transcript, ruleCard(rule, 'created', 'Aviso creado')], false);
 return { id: data.id, conversationId };
}
/**
 * Saves a change to an alert, confirmed from its configuration card: the card proposed in the conversation
 * (`messageId`) becomes «saved», or one is added when the change comes from the menu. What it measures never changes.
 */
export async function updateRule(db: Db, userId: string, id: string, rule: RuleInput, messageId?: string): Promise<void> {
 const now = new Date(), current = await readRule(db, userId, id);
 if (current.rule.metric !== rule.metric) throw new Error('No se puede cambiar lo que mide un aviso. Crea otro aviso.');
 const { error } = await db.from('alert_rules').update({ settings: rule.settings as unknown as NonNullable<Json>, updated_at: now.toISOString(), ...(current.active ? scheduleAfter(rule.settings, now) : {}) }).eq('id', id).eq('user_id', userId);
 if (error) throw new Error('No se ha podido guardar el cambio.');
 const conversationId = await ruleConversation(db, userId, id, ruleTitle(rule));
 await db.from('conversations').update({ title: ruleTitle(rule) }).eq('id', conversationId).eq('user_id', userId);
 const card = ruleCard(rule, 'saved', 'Aviso actualizado');
 const marked = messageId ? await db.from('messages').update({ content: card.content, answer_metadata: card.metadata as unknown as NonNullable<Json> }).eq('id', messageId).eq('conversation_id', conversationId).eq('user_id', userId).eq('answer_metadata->ruleDraft->>status', 'pending').select('id') : null;
 if (!marked?.data?.length) { await closeRuleCards(db, userId, conversationId); await postMessages(db, userId, conversationId, [card], false); }
}
/** Only the newest configuration card can be confirmed: earlier ones still waiting become «replaced». */
export async function closeRuleCards(db: Db, userId: string, conversationId: string): Promise<void> {
 const { data } = await db.from('messages').select('id,answer_metadata').eq('conversation_id', conversationId).eq('user_id', userId).eq('answer_metadata->ruleDraft->>status', 'pending');
 for (const row of data ?? []) {
  const meta = row.answer_metadata as { ruleDraft: RuleDraftState };
  await db.from('messages').update({ answer_metadata: { ruleDraft: { ...meta.ruleDraft, status: 'replaced' } } as unknown as NonNullable<Json> }).eq('id', row.id);
 }
}
/**
 * One active event draft per alert: before a newer draft or a new check is posted, the drafts still waiting in the
 * conversation become «replaced», or «expired» when their week is over. There are never two drafts that can be confirmed.
 */
export async function closeDrafts(db: Db, userId: string, conversationId: string, week: string): Promise<void> {
 const { data, error } = await db.from('messages').select('id,answer_metadata').eq('conversation_id', conversationId).eq('user_id', userId).in('answer_metadata->action->>status', [...OPEN_STATUSES]);
 if (error) throw new Error('No se han podido consultar tus borradores pendientes.');
 for (const row of data ?? []) {
  const action = readAction(row.answer_metadata);
  if (!action) continue;
  const { error: _previous, ...rest } = action;
  const next = { ...rest, status: draftExpired(action, week) ? 'expired' : 'replaced' } as ChatAction;
  await db.from('messages').update({ content: actionText(next), answer_metadata: { action: next } as unknown as NonNullable<Json> }).eq('id', row.id).in('answer_metadata->action->>status', [...OPEN_STATUSES]);
 }
}
/** A paused rule is never checked; resuming it starts again from its next date, so a check missed while paused does not fire. */
export async function setRuleActive(db: Db, userId: string, id: string, active: boolean): Promise<void> {
 const now = new Date();
 const schedule = active ? scheduleAfter((await readRule(db, userId, id)).rule.settings, now) : {};
 const { error } = await db.from('alert_rules').update({ active, updated_at: now.toISOString(), ...schedule }).eq('id', id).eq('user_id', userId);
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
 * Hours sitting in a pending event draft of the user's other alert conversations are never proposed again.
 */
export async function ruleResult(db: Db, userId: string, rule: RuleInput, now: Date, connected: Sources, changes: WeekChanges, conversationId: string, garminStale = false): Promise<AlertResult> {
 const drafted = await draftedHours(db, userId, conversationId, weekStart(madridDate(now)));
 const title = ruleTitle(rule), avoid = { skipDays: changes.skipDays, blocked: [...changes.blocked, ...drafted] };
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

/** Hours of this week in event drafts awaiting confirmation in the user's alert conversations other than this one. */
export async function draftedHours(db: Db, userId: string, conversationId: string, week: string): Promise<{ start: string; end: string }[]> {
 const { data: others, error } = await db.from('conversations').select('id').eq('user_id', userId).eq('kind', 'aviso').neq('id', conversationId);
 if (error) throw new Error('No se han podido consultar tus avisos.');
 if (!others?.length) return [];
 const drafts = await db.from('messages').select('answer_metadata').eq('user_id', userId).in('conversation_id', others.map(item => item.id)).in('answer_metadata->action->>status', [...OPEN_STATUSES]);
 if (drafts.error) throw new Error('No se han podido consultar tus borradores pendientes.');
 return draftHours((drafts.data ?? []).map(row => readAction(row.answer_metadata)), week);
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

/**
 * What Second Brain posts for a result: one message with its text, optionally the week's chart, and the state replies
 * act on; and, when the week is behind and a gap was found, the event draft that is shown inside that same message.
 * The draft is its own row so the chat's confirm and discard paths act on it unchanged.
 */
export async function resultMessages(db: Db, userId: string, rule: RuleInput, result: AlertResult, week: string, changes: WeekChanges, content: string, chart: boolean): Promise<NewMessage[]> {
 const proposals = proposalsOf(result);
 let draft: ChatAction | null = null, problem = '';
 if (proposals.length) {
  const { draftCalendars } = await import('./event-draft.server');
  const found = await draftCalendars(db, userId);
  if ('problem' in found) problem = found.problem; else draft = eventsDraft(rule.metric, proposals, found.calendars);
 }
 const state: AlertState = { result, week, ...changes, pending: draft ? 'calendar' : null, pendingTarget: null };
 return [
  { role: 'assistant', content: [content, problem].filter(Boolean).join('\n\n'), metadata: { ...(chart ? { visual: alertVisual(result) } : {}), alert: state } },
  ...(draft ? [{ role: 'assistant' as const, content: actionText(draft), metadata: { action: draft } }] : []),
 ];
}

/**
 * One check of a rule is one message of Second Brain in the rule's conversation: a headline, the chart and, when the
 * week is behind, the event draft already prepared (the draft of an earlier check is closed first). The figures, the
 * headline and the chart are code; a model only words one or two lines and a template replaces them when it fails.
 * What the user changed earlier in the same week (target, days they cannot train) still applies. Garmin is synced
 * first, as Calendar is before looking for gaps; when that fails the check uses what is stored and says so.
 * «Comprobar ahora» and the hourly job both end here; the job, whose invocations are short, runs the Garmin sync in
 * an earlier one and passes its outcome as `garminStale`. A check never creates events. It leaves the conversation
 * unread and moves the rule to its next date. Returns the conversation the message was added to.
 */
export async function checkRule(db: Db, userId: string, id: string, now = new Date(), synced?: { garminStale: boolean }): Promise<string> {
 const { rule, active } = await readRule(db, userId, id);
 if (!active) throw new Error('La regla está en pausa. Reanúdala para comprobarla.');
 const garminStale = synced ? synced.garminStale : await (await import('./garmin-refresh.server')).refreshGarmin(db, userId, now) === 'sin_actualizar';
 const connected = await sources(db, userId);
 const conversationId = await ruleConversation(db, userId, id, ruleTitle(rule));
 const week = weekStart(madridDate(now)), previous = await latestState(db, conversationId);
 const changes: WeekChanges = previous?.week === week ? { weekTarget: previous.weekTarget, skipDays: previous.skipDays, blocked: previous.blocked } : NO_CHANGES;
 const result = await ruleResult(db, userId, rule, now, connected, changes, conversationId, garminStale);
 const { writeIntro } = await import('./alert-text.server');
 const messages = await resultMessages(db, userId, rule, result, week, changes, alertText(await writeIntro(result), result), true);
 await closeDrafts(db, userId, conversationId, week);
 await postMessages(db, userId, conversationId, messages, true);
 await db.from('alert_rules').update(scheduleAfter(rule.settings, new Date())).eq('id', id).eq('user_id', userId);
 return conversationId;
}

/** The line under a chat answer about this week's sessions or steps: the conversation of the newest rule of that metric, or the invitation to create one. */
export async function alertHint(db: Db, userId: string, metric: RuleInput['metric']): Promise<string> {
 const { data: rule } = await db.from('alert_rules').select('id').eq('user_id', userId).eq('metric', metric).order('created_at', { ascending: false }).limit(1).maybeSingle();
 const { data: conversation } = rule ? await db.from('conversations').select('id').eq('user_id', userId).eq('rule_id', rule.id).maybeSingle() : { data: null };
 return alertHintLine(conversation?.id ?? null, !!rule);
}
