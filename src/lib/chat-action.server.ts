import type { Json } from '@/integrations/supabase/types';
import type { Db } from './sync/types';
import { actionText, OPEN_STATUSES, readAction, type ChatAction } from './chat-action';

/** A failure whose message is already written for the user. */
export class ActionError extends Error {}

/** Moves the stored draft to its next state, only from the states it may come from. False when it was no longer there. */
async function move(db: Db, messageId: string, next: ChatAction, from: readonly string[]): Promise<boolean> {
 const { data, error } = await db.from('messages').update({ content: actionText(next), answer_metadata: { action: next } as unknown as NonNullable<Json> })
  .eq('id', messageId).in('answer_metadata->action->>status', [...from]).select('id');
 return !error && (data?.length ?? 0) > 0;
}

/**
 * Saves the draft of a conversation message exactly once: the message is claimed before anything is created, so a second
 * click or a second tab cannot create it twice, and it ends as the confirmation or as the error. `perform` returns the
 * finished action and throws ActionError with the user's message when nothing was created.
 */
export async function runAction<T extends ChatAction['type']>(db: Db, messageId: string, type: T, fallback: string, perform: (stored: Extract<ChatAction, { type: T }>) => Promise<ChatAction>): Promise<ChatAction> {
 const { data: row } = await db.from('messages').select('answer_metadata').eq('id', messageId).eq('role', 'assistant').maybeSingle();
 const stored = readAction(row?.answer_metadata);
 if (!stored || stored.type !== type) throw new ActionError('No se ha encontrado ese borrador en tu conversación. No se ha guardado nada.');
 const { error: _previous, ...claimed } = stored;
 if (!(await move(db, messageId, { ...claimed, status: 'saving' } as ChatAction, OPEN_STATUSES))) throw new ActionError('Este borrador ya se había guardado o descartado. No se ha creado nada nuevo.');
 let next: ChatAction;
 try { next = await perform(stored as Extract<ChatAction, { type: T }>); }
 catch (error) { next = { ...claimed, status: 'failed', error: error instanceof ActionError ? error.message : fallback } as ChatAction; }
 if (!(await move(db, messageId, next, ['saving']))) console.error('Chat action result could not be stored');
 return next;
}
