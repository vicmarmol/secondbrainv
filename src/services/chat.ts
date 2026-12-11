import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import type { Citation, Conversation, Document, Message } from '@/types/second-brain';
import { removedDocument, toDocument, type RemovedSnapshot } from './library';
import { conversationTitle } from '@/lib/conversation';
import { readVisual } from '@/lib/chat-visual';
import { actionText, OPEN_STATUSES, readAction, type ChatAction } from '@/lib/chat-action';
import { readAlertState, readRuleDraft } from '@/lib/alert-chat';

const madridDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/** Groups by calendar day in Europe/Madrid. */
export function groupFor(updatedAt: string, now = new Date()): Conversation['group'] {
 const day = madridDay(new Date(updatedAt));
 if (day === madridDay(now)) return 'Hoy';
 const yesterday = new Date(`${madridDay(now)}T12:00:00Z`); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
 return day === yesterday.toISOString().slice(0, 10) ? 'Ayer' : 'Anteriores';
}

type StoredCitation = { document_id: string; chunk_id?: string; removed?: RemovedSnapshot };

/** A citation shows the live document when it exists; otherwise the snapshot saved when it left the library. */
export function resolveCitation(stored: StoredCitation, live: Map<string, Document>): Citation[] {
 const document = live.get(stored.document_id);
 if (document) return [{ document, chunkId: stored.chunk_id ?? document.chunks[0]?.id ?? '' }];
 return stored.removed ? [{ document: removedDocument(stored.document_id, stored.removed), chunkId: '', removed: true }] : [];
}

/** The chat's conversations. Alert conversations are started by Second Brain and listed only in Avisos. */
export const getConversations = () => loadConversations('chat');
export const getAlertConversations = () => loadConversations('aviso');

async function loadConversations(kind: 'chat' | 'aviso'): Promise<Conversation[]> {
 const convs = await supabase.from('conversations').select('*').eq('kind', kind).order('updated_at', { ascending: false });
 const owned = (convs.data ?? []).map(c => c.id);
 const msgs = kind === 'chat' ? await supabase.from('messages').select('*').order('created_at') : owned.length ? await supabase.from('messages').select('*').in('conversation_id', owned).order('created_at') : { data: [], error: null };
 const rules = kind === 'aviso' && owned.length ? await supabase.from('alert_rules').select('id,metric') : { data: [], error: null };
 if (convs.error || msgs.error || rules.error) throw new Error('No se han podido cargar las conversaciones.');
 const metricOf = (ruleId: string | null) => { const metric = (rules.data ?? []).find(rule => rule.id === ruleId)?.metric; return metric === 'entrenos' || metric === 'pasos' ? { metric } as const : {}; };
 const ids = [...new Set((msgs.data ?? []).flatMap(m => ((m.citations as unknown as StoredCitation[] | null) ?? []).map(c => c.document_id)))];
 const docs = ids.length ? (await supabase.from('documents').select('*').or(`id.in.(${ids.join(',')}),external_id.in.(${ids.join(',')})`)).data ?? [] : [];
 const byId = new Map(docs.flatMap(d => [[d.id, toDocument(d)], [d.external_id, toDocument(d)]] as const));
 return (convs.data ?? []).map(c => ({ id: c.id, title: c.title, group: groupFor(c.updated_at), updatedAt: c.updated_at, kind, unread: c.unread, ...metricOf(c.rule_id), ...(c.rule_id ? { ruleId: c.rule_id } : {}), messages: (msgs.data ?? []).filter(m => m.conversation_id === c.id).map(m => ({ id: m.id, role: m.role, content: m.content, createdAt: m.created_at, ...readMetadata(m.answer_metadata), ...(kind === 'aviso' ? { alert: readAlertState(m.answer_metadata) ?? undefined, ruleDraft: readRuleDraft(m.answer_metadata) ?? undefined } : {}), citations: ((m.citations as unknown as StoredCitation[] | null) ?? []).flatMap(s => resolveCitation(s, byId)) })) }));
}

export async function createConversation(id: string, title: string) {
 const { error } = await supabase.from('conversations').insert({ id, title: conversationTitle(title) });
 if (error) throw new Error('No se ha podido guardar la conversación.');
}

export async function saveMessage(conversationId: string, message: Message) {
 const citations: StoredCitation[] = message.citations.map(c => ({ document_id: c.document.id, chunk_id: c.chunkId }));
 const { error } = await supabase.from('messages').insert({ id: message.id, conversation_id: conversationId, role: message.role, content: message.content, citations: citations as unknown as NonNullable<Json>, ...(message.action ? { answer_metadata: { action: message.action } as unknown as NonNullable<Json> } : {}) });
 if (error) throw new Error('No se ha podido guardar el mensaje.');
}

/** Leaves a draft in the conversation as discarded; only a draft still waiting can be discarded. */
export async function discardDraft(messageId: string, action: ChatAction): Promise<ChatAction> {
 const { error: _previous, ...rest } = action;
 const next = { ...rest, status: 'discarded' } as ChatAction;
 const { data, error } = await supabase.from('messages').update({ content: actionText(next), answer_metadata: { action: next } as unknown as NonNullable<Json> }).eq('id', messageId).in('answer_metadata->action->>status', [...OPEN_STATUSES]).select('id');
 if (error || !data?.length) throw new Error('No se ha podido descartar el borrador.');
 return next;
}

export async function renameConversation(id: string, title: string) {
 const clean = title.trim();
 if (!clean) throw new Error('El título no puede estar vacío.');
 const { error } = await supabase.from('conversations').update({ title: clean }).eq('id', id);
 if (error) throw new Error('No se ha podido renombrar la conversación.');
}

export async function deleteConversation(id: string) {
 const { error } = await supabase.from('conversations').delete().eq('id', id);
 if (error) throw new Error('No se ha podido borrar la conversación.');
}

function readMetadata(value: Json): Pick<Message, 'retrieved' | 'conflicts' | 'difference' | 'kind' | 'action' | 'visual'> {
 const meta = value as { retrieved?: Message['retrieved']; conflicts?: Message['conflicts']; difference?: string };
 return { retrieved: meta?.retrieved ?? [], conflicts: meta?.conflicts ?? [], difference: meta?.difference ?? '', kind: (meta?.conflicts?.length ?? 0) >= 2 ? 'conflict' : undefined, action: readAction(value) ?? undefined, visual: readVisual(value) ?? undefined };
}
/** Opening an alert conversation clears its unread mark. */
export async function markConversationRead(id: string) {
 const { error } = await supabase.from('conversations').update({ unread: false }).eq('id', id);
 if (error) throw new Error('No se ha podido marcar la conversación como leída.');
}
