import { ExternalLink } from 'lucide-react';
import { HiloLogo } from './hilo-logo';
import { Button } from '@/components/ui/button';
import type { Message } from '@/types/second-brain';
import { actionText, isOpen, type ChatAction } from '@/lib/chat-action';
import { EventDraftCard, EventsDraftCard } from './event-draft';
import { SaveDraftCard } from './save-draft';

/** The assistant's turn for a request to create something: the draft while it waits, then what became of it. */
export function ActionMessage({ message, action, onResult }: { message: Message; action: ChatAction; onResult: (action: ChatAction) => void }) {
 const url = action.status === 'done' ? action.result?.url : undefined;
 const service = action.type === 'event' ? 'Google Calendar' : action.result?.source ?? '';
 return <article className="assistant-message"><div className="assistant-heading"><HiloLogo variant="mark" size={19} decorative/>Second Brain</div>
  {isOpen(action)
   ? action.type === 'event' ? action.draft.events ? <EventsDraftCard messageId={message.id} action={action} onResult={onResult}/> : <EventDraftCard messageId={message.id} action={action} onResult={onResult}/> : <SaveDraftCard messageId={message.id} action={action} onResult={onResult}/>
   : <div className="action-result" data-status={action.status}>
    <p>{actionText(action)}</p>
    {url && <Button variant="outline" size="sm" asChild><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>{`Abrir en ${service}`.trim()}</a></Button>}
   </div>}
 </article>;
}
