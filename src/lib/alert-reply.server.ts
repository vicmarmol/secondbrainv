import { alertText, amount, changeText, proposalsOf, replyStep, templateIntro, type AlertState } from './alert-chat';
import { closeDrafts, closeRuleCards, latestState, postMessages, readRule, resultMessages, ruleResult, type NewMessage } from './alerts.server';
import { ruleSummary, ruleTitle } from './alerts';
import { madridDate } from './calendar-events';
import { OPEN_STATUSES } from './chat-action';
import { weekStart } from './goals';
import { sources } from './goals.server';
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
 const step = replyStep(state, await readReply(input.message, state, rule), week, rule);
 const say = (content: string, next: AlertState): NewMessage => ({ role: 'assistant', content, metadata: { alert: next } });
 const settled: AlertState = { ...state, pending: state.pending === 'calendar' ? 'calendar' : null, pendingTarget: null };
 let answers: NewMessage[];
 if (step.kind === 'text') answers = [say(step.text, settled)];
 else if (step.kind === 'askTarget') {
  answers = [say(`¿Cambio el objetivo solo para esta semana a ${amount(rule.metric, step.target)}? Tu aviso seguirá siendo «${ruleTitle(rule)}».`, { ...state, pending: 'target', pendingTarget: step.target })];
 } else if (step.kind === 'rule') {
  await closeRuleCards(db, userId, conversation.id);
  answers = [{ role: 'assistant', content: `Propuesta de cambio del aviso: ${ruleTitle(step.rule)} · ${ruleSummary(step.rule)}. Pendiente de confirmar.`, metadata: { ruleDraft: { rule: step.rule, status: 'pending' } } }];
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
