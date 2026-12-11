import { alertText, amount, changeText, clarifyQuestion, onlyHere, proposalsOf, replyStep, templateIntro, type AlertState } from './alert-chat';
import { NO_CHANGES, closeDrafts, closeRuleCards, draftedHours, latestState, postMessages, readRule, resultMessages, ruleResult, type NewMessage } from './alerts.server';
import { ruleSummary, ruleTitle } from './alerts';
import { madridDate } from './calendar-events';
import { OPEN_STATUSES } from './chat-action';
import { weekStart } from './goals';
import { requestedGaps, sources } from './goals.server';
import type { Db } from './sync/types';

/**
 * A reply in an alert conversation. It can change or drop gaps with the same gap rules (the draft in place is
 * replaced by a new one), change the target for this week after a yes, ask for the draft again, or propose a change
 * to the alert itself as a configuration card that saves nothing until it is confirmed. Events are only ever created
 * from a draft's own button. The user's message is saved together with the answer.
 */
export async function replyToAlert(db: Db, userId: string, input: { conversationId: string; message: string; messageId: string }, now = new Date()): Promise<void> {
 const { data: conversation } = await db.from('conversations').select('id,rule_id').eq('id', input.conversationId).eq('user_id', userId).eq('kind', 'aviso').maybeSingle();
 if (!conversation?.rule_id) throw new Error('No se ha encontrado la conversación de este aviso.');
 const [{ rule }, state] = await Promise.all([readRule(db, userId, conversation.rule_id), latestState(db, conversation.id)]);
 if (!state) throw new Error('Todavía no he comprobado este aviso. Pulsa «Comprobar ahora» y después dime qué quieres cambiar.');
 const { readReply } = await import('./alert-text.server');
 const week = weekStart(madridDate(now));
 // Each reply is read with the last messages of the thread, so «mañana y pasado» or «sí» answer what came before.
 const { data: recent } = await db.from('messages').select('role,content').eq('conversation_id', conversation.id).order('created_at', { ascending: false }).limit(6);
 const history = [...recent ?? []].reverse();
 let step = replyStep(state, await readReply(input.message, state, rule, history), week, rule, madridDate(now));
 // «Aquí solo puedo…» is never said twice in a row: the second time it asks something concrete instead.
 if (step.kind === 'text' && step.text === onlyHere(rule.metric) && history.at(-1)?.role === 'assistant' && history.at(-1)?.content === step.text) step = { kind: 'text', text: clarifyQuestion(rule.metric) };
 const say = (content: string, next: AlertState): NewMessage => ({ role: 'assistant', content, metadata: { alert: next } });
 const settled: AlertState = { ...state, pending: state.pending === 'calendar' ? 'calendar' : null, pendingTarget: null };
 let answers: NewMessage[];
 if (step.kind === 'text') answers = [say(step.text, settled)];
 else if (step.kind === 'askTarget') {
  answers = [say(`¿Cambio el objetivo solo para esta semana a ${amount(rule.metric, step.target)}? Tu aviso seguirá siendo «${ruleTitle(rule)}».`, { ...state, pending: 'target', pendingTarget: step.target })];
 } else if (step.kind === 'rule') {
  await closeRuleCards(db, userId, conversation.id);
  answers = [{ role: 'assistant', content: `Propuesta de cambio del aviso: ${ruleTitle(step.rule)} · ${ruleSummary(step.rule)}. Pendiente de confirmar.`, metadata: { ruleDraft: { rule: step.rule, status: 'pending' } } }];
 } else if (step.kind === 'request') {
  // Sessions asked for by day or by number, with no earlier proposal needed: placed by the gap rules and drafted.
  const changes = state.week === week ? { weekTarget: state.weekTarget, skipDays: state.skipDays, blocked: state.blocked } : NO_CHANGES;
  const connected = await sources(db, userId);
  const base = await ruleResult(db, userId, rule, now, connected, changes, conversation.id);
  const found = await requestedGaps(db, userId, rule.metric === 'entrenos' ? rule.settings : null, now, connected, step.requests, { skipDays: changes.skipDays, blocked: [...changes.blocked, ...await draftedHours(db, userId, conversation.id, week)] });
  const result = base.metric === 'entrenos' ? { ...base, proposals: found.placed, unplaced: found.unplaced, calendarStale: found.calendarStale } : { ...base, walk: found.placed[0] ?? null, calendarStale: found.calendarStale };
  const count = found.placed.length, what = rule.metric === 'pasos' ? 'el paseo' : count === 1 ? '1 entreno' : `${count} entrenos`;
  const lead = count ? `Aquí tienes el borrador con ${what}. No se crea nada en tu calendario hasta que lo confirmes.` : 'No he encontrado ningún hueco libre para eso.';
  answers = await resultMessages(db, userId, rule, result, week, changes, [lead, ...found.notes, found.calendarStale ? 'No he podido actualizar tu calendario ahora mismo: los huecos salen de la última sincronización.' : ''].filter(Boolean).join('\n\n'), false);
  await closeDrafts(db, userId, conversation.id, week);
 } else {
  const open = step.kind === 'drafts' ? (await db.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversation.id).in('answer_metadata->action->>status', [...OPEN_STATUSES])).count ?? 0 : 0;
  if (open) answers = [say('El borrador ya está preparado más arriba: confírmalo con su botón «Crear», o edítalo o descártalo. No se crea nada hasta entonces.', settled)];
  else {
   // Every other step looks for gaps again with what the user has changed this week, and its draft takes the place of the one before.
   const changes = step.kind === 'change' ? { weekTarget: state.weekTarget, skipDays: step.skipDays, blocked: step.blocked }
    : step.kind === 'setTarget' ? { weekTarget: step.target === rule.settings.target ? null : step.target, skipDays: state.skipDays, blocked: state.blocked }
    : { weekTarget: state.weekTarget, skipDays: state.skipDays, blocked: state.blocked };
   const result = await ruleResult(db, userId, rule, now, await sources(db, userId), changes, conversation.id);
   const content = step.kind === 'change' ? changeText(proposalsOf(state.result), proposalsOf(result))
    : step.kind === 'setTarget' ? `Hecho: solo esta semana, el objetivo es de ${amount(rule.metric, step.target)}. Tu aviso sigue siendo «${ruleTitle(rule)}».\n\n${alertText(templateIntro(result), result)}`
    : proposalsOf(result).length ? 'Aquí lo tienes otra vez. No se crea nada en tu calendario hasta que lo confirmes.' : 'Ahora mismo no encuentro ningún hueco libre que proponerte.';
   answers = await resultMessages(db, userId, rule, result, state.week, changes, content, step.kind === 'setTarget');
   await closeDrafts(db, userId, conversation.id, week);
  }
 }
 await postMessages(db, userId, conversation.id, [{ id: input.messageId, role: 'user', content: input.message }, ...answers], false);
}
