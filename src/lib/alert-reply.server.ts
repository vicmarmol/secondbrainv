import { alertBody, amount, draftTitle, overlapsAny, proposalsOf, replyStep, slotTime, templateIntro, type AlertState } from './alert-chat';
import { alertMessage, draftedHours, latestState, postMessages, readRule, ruleResult, type NewMessage } from './alerts.server';
import { ruleTitle } from './alerts';
import { madridDate } from './calendar-events';
import { actionText, OPEN_STATUSES, type ChatAction } from './chat-action';
import { weekStart } from './goals';
import { sources } from './goals.server';
import type { Db } from './sync/types';

/**
 * A reply in an alert conversation. It can only draft the proposed sessions (or the walk of a steps rule) as one
 * Calendar event draft listing them all (created only when it is confirmed, through the chat's own event path), change or drop gaps with the same gap rules,
 * or change the target for this week after a yes. The user's message is saved together with the answer.
 */
export async function replyToAlert(db: Db, userId: string, input: { conversationId: string; message: string; messageId: string }, now = new Date()): Promise<void> {
 const { data: conversation } = await db.from('conversations').select('id,rule_id').eq('id', input.conversationId).eq('user_id', userId).eq('kind', 'aviso').maybeSingle();
 if (!conversation?.rule_id) throw new Error('No se ha encontrado la conversación de este aviso.');
 const [{ rule }, state] = await Promise.all([readRule(db, userId, conversation.rule_id), latestState(db, conversation.id)]);
 if (!state) throw new Error('Todavía no hay ningún aviso en esta conversación. Pulsa «Comprobar ahora» en la regla.');
 const { readReply } = await import('./alert-text.server');
 const step = replyStep(state, await readReply(input.message, state), weekStart(madridDate(now)));
 const say = (content: string, next: AlertState): NewMessage => ({ role: 'assistant', content, metadata: { alert: next } });
 const settled: AlertState = { ...state, pending: null, pendingTarget: null };
 let answers: NewMessage[];
 if (step.kind === 'text') answers = [say(step.text, settled)];
 else if (step.kind === 'askTarget') {
  answers = [say(`¿Cambio el objetivo solo para esta semana a ${amount(rule.metric, step.target)}? Tu regla seguirá siendo «${ruleTitle(rule)}».`, { ...state, pending: 'target', pendingTarget: step.target })];
 } else if (step.kind === 'drafts') {
  const { count } = await db.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conversation.id).in('answer_metadata->action->>status', [...OPEN_STATUSES]);
  const proposals = proposalsOf(state.result);
  const week = weekStart(madridDate(now));
  const taken = count ? [] : await draftedHours(db, userId, conversation.id, week);
  if (count) answers = [say('Ya tienes el borrador más arriba. Confírmalo o descártalo antes de pedirme otro.', settled)];
  else if (proposals.some(item => overlapsAny(item, taken))) {
   // Those hours went into a draft of another alert since they were proposed: look again instead of drafting over it.
   const changes = { weekTarget: state.weekTarget, skipDays: state.skipDays, blocked: state.blocked };
   const result = await ruleResult(db, userId, rule, now, await sources(db, userId), changes, conversation.id);
   const answer = alertMessage(templateIntro(result), result, state.week, changes);
   answers = [{ role: 'assistant', content: ['Algunas de esas horas ya están en otro borrador pendiente de confirmar, así que he vuelto a buscar.', alertBody(result) || 'No he encontrado otro hueco libre.'].join('\n\n'), metadata: { alert: (answer.metadata as { alert: AlertState }).alert } }];
  } else {
   const { draftCalendars } = await import('./event-draft.server');
   const found = await draftCalendars(db, userId);
   const events = proposals.map(item => ({ date: madridDate(new Date(item.start)), start: slotTime(item.start), end: slotTime(item.end) }));
   const first = events[0];
   if ('problem' in found) answers = [say(found.problem, state)];
   else if (!first) answers = [say('Ahora mismo no hay huecos propuestos que añadir a tu calendario.', settled)];
   else {
    // One draft for all of them: nothing reaches the calendar until it is confirmed.
    const action: ChatAction = { type: 'event', status: 'pending', draft: {
     title: draftTitle(rule.metric), date: first.date, endDate: first.date, allDay: false, start: first.start, end: first.end, endProposed: false, timeMissing: false, part: null,
     location: null, description: null, people: [], calendars: found.calendars, calendarId: found.calendars.length === 1 ? found.calendars[0]?.id ?? null : null, events,
    } };
    const what = rule.metric === 'pasos' ? 'el borrador del paseo' : events.length === 1 ? 'el borrador del entreno' : `el borrador con los ${events.length} entrenos`;
    answers = [say(`Aquí tienes ${what}. No se crea nada en tu calendario hasta que pulses «${events.length === 1 ? 'Crear 1 evento' : `Crear ${events.length} eventos`}»; también puedes editarlo o descartarlo.`, settled), { role: 'assistant', content: actionText(action), metadata: { action } }];
   }
  }
 } else {
  const changes = step.kind === 'change' ? { weekTarget: state.weekTarget, skipDays: step.skipDays, blocked: step.blocked } : { weekTarget: step.target === rule.settings.target ? null : step.target, skipDays: state.skipDays, blocked: state.blocked };
  const result = await ruleResult(db, userId, rule, now, await sources(db, userId), changes, conversation.id);
  const answer = alertMessage(templateIntro(result), result, state.week, changes);
  if (step.kind === 'change') answers = [{ role: 'assistant', content: [step.note, alertBody(result) || templateIntro(result)].join('\n\n'), metadata: { alert: (answer.metadata as { alert: AlertState }).alert } }];
  else answers = [{ ...answer, content: `Hecho: solo esta semana, el objetivo es de ${amount(rule.metric, step.target)}. Tu regla sigue siendo «${ruleTitle(rule)}».\n\n${answer.content}` }];
 }
 await postMessages(db, userId, conversation.id, [{ id: input.messageId, role: 'user', content: input.message }, ...answers], false);
}
