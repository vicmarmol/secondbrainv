import { z } from 'zod';
import { MAX_DRAFT_EVENTS, draftEventLine, draftWhen } from './event-draft';

/**
 * A request to create something (a Google Calendar event, a note in a source) lives in the conversation as an assistant
 * message: first the draft, then what became of it. It is stored in the message's answer_metadata.action, and the
 * message text is always the plain reading of it, so the history and follow-up questions see the same thing.
 */
const candidate = z.object({ email: z.string(), name: z.string().nullable(), events: z.number() });
const option = z.object({ id: z.string(), label: z.string() });
const eventDraft = z.object({
 title: z.string(), date: z.string().nullable(), endDate: z.string().nullable(), allDay: z.boolean(), start: z.string().nullable(), end: z.string().nullable(),
 endProposed: z.boolean(), timeMissing: z.boolean(), part: z.string().nullable(), location: z.string().nullable(), description: z.string().nullable(),
 people: z.array(z.object({ name: z.string(), email: z.string().nullable(), candidates: z.array(candidate) })), calendars: z.array(option), calendarId: z.string().nullable(),
 /** Several events created together from this one draft; absent for a single event. */
 events: z.array(z.object({ date: z.string(), start: z.string(), end: z.string() })).min(1).max(MAX_DRAFT_EVENTS).optional(),
});
const sourceId = z.enum(['notion', 'drive']);
const noteDraft = z.object({
 title: z.string(), content: z.string(), source: sourceId.nullable(), destinationId: z.string().nullable(),
 options: z.array(z.object({ source: sourceId, name: z.string(), destinations: z.array(option) })),
});
/** `saving` is only ever read back when a save never reported its end: whether it was created is then unknown. */
/** `replaced` and `expired` only happen in alert conversations: a newer draft took its place, or its week ended unconfirmed. */
const status = z.enum(['pending', 'saving', 'done', 'discarded', 'failed', 'replaced', 'expired']);
const link = z.string().regex(/^https:\/\//);
export const chatActionSchema = z.discriminatedUnion('type', [
 z.object({ type: z.literal('event'), status, draft: eventDraft, error: z.string().optional(), result: z.object({ url: link, calendar: z.string(), title: z.string(), when: z.string(), guests: z.array(z.string()), indexed: z.boolean(),
  /** A draft of several events: the ones Google created and, if any, the ones it did not. */
  created: z.array(z.string()).optional(), missed: z.array(z.string()).optional() }).optional() }),
 z.object({ type: z.literal('note'), status, draft: noteDraft, error: z.string().optional(), result: z.object({ url: link, source: z.string(), title: z.string() }).optional() }),
]);
export type ChatAction = z.infer<typeof chatActionSchema>;
export type EventAction = Extract<ChatAction, { type: 'event' }>;
export type NoteAction = Extract<ChatAction, { type: 'note' }>;
/** A draft can be saved or discarded while it is pending, also after a failed attempt. */
export const OPEN_STATUSES = ['pending', 'failed'] as const;
export const isOpen = (action: ChatAction) => action.status === 'pending' || action.status === 'failed';

/** The action stored with a message; null for ordinary answers and for anything that is not a valid action. */
export function readAction(metadata: unknown): ChatAction | null {
 if (!metadata || typeof metadata !== 'object' || !('action' in metadata)) return null;
 const parsed = chatActionSchema.safeParse((metadata as { action: unknown }).action);
 return parsed.success ? parsed.data : null;
}

export const DISCARDED_TEXT = 'Borrador descartado.';
const serviceOf = (action: ChatAction) => action.type === 'event' ? 'Google Calendar' : action.draft.options.find(o => o.source === action.draft.source)?.name ?? 'tu fuente';
/** The message text for each state of an action. */
export function actionText(action: ChatAction): string {
 if (action.status === 'discarded') return DISCARDED_TEXT;
 if (action.status === 'replaced') return 'Borrador sustituido por otro más reciente. No se ha creado nada.';
 if (action.status === 'expired') return 'Borrador caducado: su semana terminó sin confirmarlo. No se ha creado nada.';
 if (action.status === 'done' && action.result) {
  if (action.type === 'note') return `Guardado en ${action.result.source}: «${action.result.title}». Ya aparece en tu Biblioteca.`;
  const r = action.result;
  if (r.created) return `${r.created.length === 1 ? 'Evento creado' : `${r.created.length} eventos creados`} en ${r.calendar}: «${r.title}» · ${r.created.join('; ')}.${r.missed?.length ? ` No se ha podido crear: ${r.missed.join('; ')}.` : ''} ${r.indexed ? 'Ya aparece en tu Biblioteca y en el chat.' : 'Aparecerá en tu Biblioteca en la próxima sincronización.'}`;
  return `Evento creado en ${r.calendar}: «${r.title}» · ${r.when}.${r.guests.length ? ` Google ha enviado la invitación a: ${r.guests.join(', ')}.` : ''} ${r.indexed ? 'Ya aparece en tu Biblioteca y en el chat.' : 'No se ha podido añadir a tu Biblioteca ahora mismo; aparecerá en la próxima sincronización.'}`;
 }
 if (action.status === 'failed') return action.error ?? (action.type === 'event' ? 'No se ha podido crear el evento. No se ha creado nada.' : 'No se ha podido guardar. No se ha guardado nada.');
 if (action.status === 'saving' || action.status === 'done') return `No he podido confirmar si se llegó a ${action.type === 'event' ? 'crear' : 'guardar'}. Compruébalo en ${serviceOf(action)} antes de pedirlo otra vez.`;
 if (action.type === 'event' && action.draft.events) return `Borrador de ${action.draft.events.length === 1 ? 'evento' : `${action.draft.events.length} eventos`}: «${action.draft.title || 'Sin título'}» · ${action.draft.events.map(draftEventLine).join('; ')}. Pendiente de confirmar.`;
 return action.type === 'event'
  ? `Borrador de evento: «${action.draft.title || 'Sin título'}» · ${draftWhen(action.draft)}. Pendiente de confirmar.`
  : `Borrador para guardar: «${action.draft.title}». Pendiente de confirmar.`;
}
