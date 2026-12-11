import type { Ref } from 'react';
import { HiloLogo } from './hilo-logo';
import { ArrowUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ChatAction } from '@/lib/chat-action';
import type { Citation, Message } from '@/types/second-brain';
import { ActionMessage } from './action-message';
import { AssistantMarkdown } from './assistant-markdown';
import { AssistantMessage } from './message';

/** The messages of a conversation, as the chat shows them; the alert conversations of «Avisos» render through it too. */
export function ChatThread({ messages, pending, pendingLabel = 'Buscando en tus fuentes…', partial = '', animatedIds = [], onCitation, onFeedback, onAction }: {
 messages: Message[]; pending: boolean; pendingLabel?: string; partial?: string; animatedIds?: string[];
 onCitation: (citation: Citation) => void; onFeedback: (messageId: string, value: 'helpful' | 'unhelpful') => void; onAction: (messageId: string, action: ChatAction) => void;
}) {
 return <div className="messages">
  {messages.map(m => m.role === 'user' ? <div key={m.id} className="user-message">{m.content}</div>
   : m.action ? <ActionMessage key={m.id} message={m} action={m.action} onResult={action => onAction(m.id, action)}/>
   : <AssistantMessage key={m.id} message={m} animate={animatedIds.includes(m.id)} onCitation={onCitation} onFeedback={value => onFeedback(m.id, value)}/>)}
  {pending && <div className="assistant-message" role="status"><div className="assistant-heading"><HiloLogo variant="mark" size={19} decorative/>{pendingLabel}</div><AssistantMarkdown content={partial}/><div className="loading-dots"><span/><span/><span/></div></div>}
 </div>;
}

/** The chat's text box: Enter sends, Shift+Enter adds a line. */
export function ChatComposer({ textareaRef, value, onChange, onSend, placeholder, disabled, label = 'Pregunta a Second Brain' }: {
 textareaRef?: Ref<HTMLTextAreaElement>; value: string; onChange: (value: string) => void; onSend: () => void; placeholder: string; disabled: boolean; label?: string;
}) {
 return <form className="composer" onSubmit={event => { event.preventDefault(); onSend(); }}>
  <textarea ref={textareaRef} aria-label={label} placeholder={placeholder} value={value} rows={2} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend(); } }}/>
  <div className="composer-tools"><Button className="ml-auto" size="icon" type="submit" disabled={!value.trim() || disabled} aria-label="Enviar mensaje" title="Enviar mensaje"><ArrowUp/></Button></div>
 </form>;
}
