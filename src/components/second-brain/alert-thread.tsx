import { useEffect, useRef, useState, type ReactNode } from 'react';
import { HiloLogo } from './hilo-logo';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, Loader2, MoreHorizontal, Pause, Pencil, Play, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { draftExpired, draftLabel, proposalsOf, replyHelp, threadWeeks, unplacedNote, weekLabel, type AlertState } from '@/lib/alert-chat';
import { ruleSummary, ruleTitle, type Metric, type RuleInput } from '@/lib/alerts';
import { madridDate } from '@/lib/calendar-events';
import { actionText, isOpen, type ChatAction } from '@/lib/chat-action';
import { draftEventLine } from '@/lib/event-draft';
import { weekStart } from '@/lib/goals';
import { createAlert, draftAlertRule, markConversationRead, replyToAlert, updateAlertRule, type AlertRule, type AlertsState } from '@/services/alerts';
import type { Conversation, Message } from '@/types/second-brain';
import { AnswerVisual } from './answer-visual';
import { AssistantMarkdown } from './assistant-markdown';
import { ChatComposer } from './chat-thread';
import { EventsDraftCard } from './event-draft';
import { RuleConfigCard } from './rule-card';

export const CONVERSATIONS = ['alert-conversations'] as const;
const WARNING = 'alert-warning';
const OPENING = '¿Qué te quieres proponer?';
const EXAMPLES = ['6 entrenos por semana, avísame cada dos días', '70.000 pasos por semana', '4 entrenos por semana, avísame lunes y jueves a las 7:00'];

const Bubble = ({ children, last }: { children: ReactNode; last?: boolean }) => <article className="assistant-message alert-message" {...(last ? { 'data-last': '' } : {})}><div className="assistant-heading"><HiloLogo variant="mark" size={19} decorative/>Second Brain</div>{children}</article>;
const Waiting = ({ label }: { label: string }) => <div className="assistant-message" role="status" data-last=""><div className="assistant-heading"><HiloLogo variant="mark" size={19} decorative/>{label}</div><div className="loading-dots"><span/><span/><span/></div></div>;
const Head = ({ title, summary, children }: { title: string; summary?: string; children?: ReactNode }) => <div className="thread-head alert-head">
 <Button variant="ghost" size="icon" asChild><Link to="/avisos" aria-label="Volver a Avisos" title="Volver a Avisos"><ArrowLeft/></Link></Button>
 <div className="alert-head-text"><h1 title={title}>{title}</h1>{summary && <p title={summary}>{summary}</p>}</div>
 {children}
</div>;

/**
 * The event draft of an alert, shown inside the message it came with. Only the active one has buttons: once created,
 * replaced by a newer one, discarded or out of its week it folds into one line with its label.
 */
function DraftBlock({ message, action, owner, metric, active, currentWeek, onResult }: { message: Message; action: ChatAction; owner: AlertState | undefined; metric: Metric; active: boolean; currentWeek: string; onResult: (action: ChatAction) => void }) {
 if (action.type !== 'event') return <p>{actionText(action)}</p>;
 const events = action.draft.events ?? [];
 if (active) {
  const matches = owner && proposalsOf(owner.result).length === events.length;
  const small = matches ? unplacedNote(owner.result) : '';
  return <div className="alert-draft">
   <p className="alert-draft-label">{matches ? draftLabel(owner.result) : events.length === 1 ? 'Borrador de 1 evento' : `Borrador de ${events.length} eventos`}</p>
   <EventsDraftCard messageId={message.id} action={action} onResult={onResult}/>
   {small && <p className="alert-draft-small">{small}</p>}
  </div>;
 }
 const created = action.status === 'done' ? action.result?.created?.length ?? events.length : 0;
 const noun = (count: number) => metric === 'pasos' ? count === 1 ? '1 paseo' : `${count} paseos` : count === 1 ? '1 entreno' : `${count} entrenos`;
 const [text, tag] = action.status === 'done' ? [`Hecho: ${noun(created)} en tu calendario`, 'Creado ✓']
  : action.status === 'expired' || isOpen(action) && draftExpired(action, currentWeek) ? [`Borrador de ${noun(events.length)}`, 'Caducado']
  : action.status === 'replaced' || isOpen(action) ? [`Borrador de ${noun(events.length)}`, 'Sustituido']
  : action.status === 'discarded' ? [`Borrador de ${noun(events.length)}`, 'Descartado'] : [actionText(action), 'Sin confirmar'];
 return <details className="draft-fold" data-status={action.status}>
  <summary><span>{text}</span><span className="draft-tag" data-status={action.status}>{tag}</span></summary>
  <ul className="draft-events">{events.map((event, index) => <li key={index}>{draftEventLine(event)}</li>)}</ul>
  {action.status === 'done' && action.result?.missed?.length ? <p className="draft-error">No se ha podido crear: {action.result.missed.join('; ')}.</p> : null}
  {action.status === 'done' && action.result?.url && <Button variant="outline" size="sm" asChild><a href={action.result.url} target="_blank" rel="noopener noreferrer"><ExternalLink/>Abrir en Google Calendar</a></Button>}
 </details>;
}

/**
 * The conversation of one alert: its rule in the header (check now, edit, pause, delete), every check as one message
 * of Second Brain with headline, chart and the draft already prepared, and replies that can only act on this alert.
 * Old on top and new at the bottom, split by weeks; finished weeks fold into one line with their result.
 */
export function AlertThread({ conversation, rule, state, checking, busy, onCheck, onToggle, onDelete, onAlerts }: {
 conversation: Conversation; rule: AlertRule; state: AlertsState; checking: boolean; busy: boolean;
 onCheck: () => void; onToggle: () => void; onDelete: () => void; onAlerts: (state: AlertsState) => void;
}) {
 const queryClient = useQueryClient();
 const reply = useServerFn(replyToAlert), update = useServerFn(updateAlertRule);
 const [input, setInput] = useState('');
 const [sending, setSending] = useState<Message | null>(null);
 const [editing, setEditing] = useState(false);
 const [saving, setSaving] = useState(false);
 const bodyRef = useRef<HTMLDivElement>(null);
 const { id, unread } = conversation;
 const messages = sending && !conversation.messages.some(message => message.id === sending.id) ? [...conversation.messages, sending] : conversation.messages;
 const currentWeek = weekStart(madridDate(new Date()));
 const weeks = threadWeeks(messages, currentWeek);
 // Never two «Crear» buttons: only the newest draft still waiting, and of this week, can be confirmed.
 const activeDraft = [...messages].reverse().find(message => message.action && isOpen(message.action) && !draftExpired(message.action, currentWeek))?.id;
 const activeCard = [...messages].reverse().find(message => message.ruleDraft?.status === 'pending')?.id;
 const lastId = messages.at(-1)?.id;
 const waiting = checking ? 'Comprobando cómo vas…' : sending ? 'Un momento…' : null;

 // Opens on the newest message: at the bottom, or at its first line when it is taller than the screen.
 useEffect(() => {
  const body = bodyRef.current, last = body?.querySelector('[data-last]');
  if (!body) return;
  const top = last ? body.scrollTop + last.getBoundingClientRect().top - body.getBoundingClientRect().top - 12 : 0;
  body.scrollTop = last && last.getBoundingClientRect().height > body.clientHeight ? top : body.scrollHeight;
 }, [messages.length, waiting, editing]);
 useEffect(() => {
  if (!unread) return;
  markConversationRead(id).then(() => Promise.all([queryClient.invalidateQueries({ queryKey: CONVERSATIONS }), queryClient.invalidateQueries({ queryKey: ['alerts-unread'] })])).catch(() => undefined);
 }, [id, unread, queryClient]);

 async function send() {
  const text = input.trim();
  if (!text || sending || checking) return;
  const message: Message = { id: crypto.randomUUID(), role: 'user', content: text, citations: [] };
  setSending(message); setInput('');
  try { await reply({ data: { conversationId: id, message: text, messageId: message.id } }); await queryClient.refetchQueries({ queryKey: CONVERSATIONS }); }
  catch (e) { toast.error((e as Error).message); setInput(text); }
  finally { setSending(null); }
 }
 async function save(next: RuleInput, messageId?: string) {
  setSaving(true);
  try {
   onAlerts(await update({ data: { id: rule.id, rule: next, ...(messageId ? { messageId } : {}) } }));
   await queryClient.refetchQueries({ queryKey: CONVERSATIONS });
   setEditing(false); toast.success('Aviso actualizado');
  } catch (e) { toast.error((e as Error).message); }
  finally { setSaving(false); }
 }
 const setAction = (messageId: string, action: ChatAction) => queryClient.setQueryData<Conversation[]>(CONVERSATIONS, current => current?.map(c => c.id === id ? { ...c, messages: c.messages.map(m => m.id === messageId ? { ...m, action, content: actionText(action) } : m) } : c));

 function units(list: Message[]) {
  const out: ReactNode[] = [];
  for (let at = 0; at < list.length; at++) {
   const message = list[at], next = list[at + 1];
   if (!message) continue;
   if (message.role === 'user') { out.push(<div key={message.id} className="user-message" {...(message.id === lastId ? { 'data-last': '' } : {})}>{message.content}</div>); continue; }
   // A check and the draft prepared with it are one message.
   const draft = !message.action && next?.role === 'assistant' && next.action ? next : message.action ? message : null;
   if (draft && draft !== message) at++;
   out.push(<Bubble key={message.id} last={(draft ?? message).id === lastId}>
    {message.ruleDraft ? <RuleConfigCard key={`${message.id}:${message.ruleDraft.status}`} rule={message.ruleDraft.rule} status={message.ruleDraft.status === 'pending' && message.id !== activeCard ? 'replaced' : message.ruleDraft.status} confirmLabel="Guardar cambios" busy={saving} onConfirm={next => void save(next, message.id)}/>
     : !message.action && <AssistantMarkdown content={message.content}/>}
    {message.visual && <AnswerVisual visual={message.visual}/>}
    {draft?.action && <DraftBlock message={draft} action={draft.action} owner={message.alert} metric={rule.metric} active={draft.id === activeDraft} currentWeek={currentWeek} onResult={action => setAction(draft.id, action)}/>}
   </Bubble>);
  }
  return out;
 }

 const missing = [!state.garmin && 'Garmin Connect', rule.metric === 'entrenos' && !state.calendar && 'Google Calendar'].filter((name): name is string => !!name);
 const locked = checking || busy || !!sending;
 return <>
  <Head title={ruleTitle(rule)} summary={`${rule.active ? '' : 'En pausa · '}${ruleSummary(rule)}`}>
   <Button size="sm" variant="outline" className="alert-check" disabled={!rule.active || missing.length > 0 || locked} onClick={onCheck} aria-label="Comprobar ahora" title={rule.active ? 'Comprobar ahora' : 'El aviso está en pausa'}>{checking ? <Loader2 className="animate-spin"/> : <RefreshCw/>}<span>Comprobar ahora</span></Button>
   <DropdownMenu>
    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label="Más opciones del aviso" title="Más opciones" disabled={locked}><MoreHorizontal/></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end">
     <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil/>Editar</DropdownMenuItem>
     <DropdownMenuItem onSelect={onToggle}>{rule.active ? <><Pause/>Pausar</> : <><Play/>Reanudar</>}</DropdownMenuItem>
     <DropdownMenuSeparator/>
     <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}><Trash2/>Eliminar</DropdownMenuItem>
    </DropdownMenuContent>
   </DropdownMenu>
  </Head>
  <div className="chat-body" ref={bodyRef}><div className="messages alert-messages">
   {missing.length > 0 && <p className={WARNING}>Para comprobar este aviso {missing.length === 1 ? 'falta conectar' : 'faltan por conectar'} {missing.join(' y ')}. <Link to="/conexiones" className="font-medium underline underline-offset-2">Ir a Conexiones</Link></p>}
   {messages.length === 0 && !waiting && !editing && <p className="alert-empty">Todavía no hay ninguna comprobación. {rule.active ? 'Llegará sola en el próximo día de aviso, o pulsa «Comprobar ahora».' : 'El aviso está en pausa: reanúdalo desde el menú ⋯ para recibirlas.'}</p>}
   {weeks.map(group => group.current
    ? <section key={group.week} aria-label={weekLabel(group.week)}><div className="week-mark"><span>{weekLabel(group.week)}</span></div>{units(group.messages)}</section>
    : <details key={group.week} className="week-fold"><summary>{weekLabel(group.week)}{group.result && ` · ${group.result}`}</summary>{units(group.messages)}</details>)}
   {editing && <Bubble last><RuleConfigCard rule={rule} status="pending" confirmLabel="Guardar cambios" busy={saving} startEditing onConfirm={next => void save(next)} onCancel={() => setEditing(false)}/></Bubble>}
   {waiting && <Waiting label={waiting}/>}
  </div></div>
  <div className="composer-wrap"><ChatComposer value={input} onChange={setInput} onSend={() => void send()} placeholder="Responde a tu Second Brain…" label="Responde a Second Brain" disabled={locked}/><p className="composer-note">{replyHelp(rule.metric)}</p></div>
 </>;
}

type Line = { key: number; role: 'user' | 'assistant'; text: string } | { key: number; role: 'card'; rule: RuleInput };
/**
 * «+ Nuevo aviso»: creating an alert is a conversation. Second Brain asks what the user wants to aim for, reads the
 * answer into a configuration card and saves nothing until «Crear aviso»; this thread then becomes the alert's own.
 */
export function NewAlertThread({ onCreated }: { onCreated: (state: AlertsState, conversationId: string, ruleId: string) => void }) {
 const draftFn = useServerFn(draftAlertRule), createFn = useServerFn(createAlert);
 const [lines, setLines] = useState<Line[]>([]);
 const [input, setInput] = useState('');
 const [busy, setBusy] = useState<'draft' | 'create' | null>(null);
 const bodyRef = useRef<HTMLDivElement>(null);
 useEffect(() => { const body = bodyRef.current; if (body) body.scrollTop = body.scrollHeight; }, [lines.length, busy]);
 const lastCard = [...lines].reverse().find(line => line.role === 'card')?.key;

 async function ask(sentence: string) {
  const text = sentence.trim();
  if (text.length < 3 || busy) return;
  setLines(current => [...current, { key: Date.now(), role: 'user', text }]); setInput(''); setBusy('draft');
  try {
   const result = await draftFn({ data: { text } });
   setLines(current => [...current, result.kind === 'draft' ? { key: Date.now() + 1, role: 'card', rule: result.rule } : { key: Date.now() + 1, role: 'assistant', text: result.message }]);
  } catch (e) { toast.error((e as Error).message); setInput(text); }
  finally { setBusy(null); }
 }
 async function create(rule: RuleInput) {
  setBusy('create');
  try {
   const transcript = [{ role: 'assistant' as const, content: OPENING }, ...lines.flatMap(line => line.role === 'card' ? [] : [{ role: line.role, content: line.text.slice(0, 1000) }])].slice(-20);
   const created = await createFn({ data: { rule, transcript } });
   onCreated(created.state, created.conversationId, created.id);
  } catch (e) { toast.error((e as Error).message); setBusy(null); }
 }
 return <>
  <Head title="Nuevo aviso" summary="Cuéntame tu objetivo y te aviso de cómo vas"/>
  <div className="chat-body" ref={bodyRef}><div className="messages alert-messages">
   <Bubble><AssistantMarkdown content={OPENING}/>{lines.length === 0 && <div className="alert-examples" role="group" aria-label="Ejemplos">{EXAMPLES.map(example => <Button key={example} variant="outline" size="sm" disabled={!!busy} onClick={() => void ask(example)}>{example}</Button>)}</div>}</Bubble>
   {lines.map(line => line.role === 'user' ? <div key={line.key} className="user-message">{line.text}</div>
    : <Bubble key={line.key}>{line.role === 'card' ? <RuleConfigCard rule={line.rule} status={line.key === lastCard ? 'pending' : 'replaced'} confirmLabel="Crear aviso" busy={busy === 'create'} onConfirm={rule => void create(rule)}/> : <AssistantMarkdown content={line.text}/>}</Bubble>)}
   {busy && <Waiting label={busy === 'create' ? 'Creando el aviso…' : 'Un momento…'}/>}
  </div></div>
  <div className="composer-wrap"><ChatComposer value={input} onChange={setInput} onSend={() => void ask(input)} placeholder="Por ejemplo: 6 entrenos por semana, avísame cada dos días…" label="Escribe lo que te quieres proponer" disabled={!!busy}/><p className="composer-note">Por ahora se pueden medir entrenos y pasos, por semana. Nada se guarda hasta que pulses «Crear aviso».</p></div>
 </>;
}
