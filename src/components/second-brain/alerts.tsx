import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowLeft, ArrowUp, Footprints, Loader2, Pause, Pencil, Play, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { lastSaid, replyHelp } from '@/lib/alert-chat';
import { formatNumber, nextCheck, ruleInputSchema, ruleSchedule, ruleTitle, ruleWindows, type RuleInput } from '@/lib/alerts';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '@/lib/goals';
import { actionText, type ChatAction } from '@/lib/chat-action';
import { checkAlertRule, deleteAlertRule, draftAlertRule, getAlertConversations, getAlerts, markConversationRead, replyToAlert, saveAlertRule, setAlertRuleActive, type AlertRule, type AlertsState } from '@/services/alerts';
import type { Conversation, Message } from '@/types/second-brain';
import { ChatComposer, ChatThread } from './chat-thread';

const ALERT_WARNING = 'rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200';
const CONVERSATIONS = ['alert-conversations'] as const;
const lastAt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: false });
const nextText = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: false });
const EXAMPLE = 'Quiero hacer 6 entrenamientos por semana, avísame cada dos días de cómo voy';

/** A drafted rule: shown as text, editable, and saved only with Guardar, like the Notion and Calendar drafts of the chat. */
function RuleDraftCard({ rule, busy, onSave, onDiscard }: { rule: RuleInput; busy: boolean; onSave: (rule: RuleInput) => void; onDiscard: () => void }) {
 const [draft, setDraft] = useState(rule);
 const [target, setTarget] = useState(String(rule.settings.target));
 const [editing, setEditing] = useState(false);
 const checked = ruleInputSchema.safeParse({ ...draft, settings: { ...draft.settings, target: Number(target) } });
 const shown = checked.success ? checked.data : draft;
 const patch = (part: Partial<RuleInput['settings']>) => setDraft({ ...draft, settings: { ...draft.settings, ...part } } as RuleInput);
 const days = draft.settings.reminderDays;
 const hours = (key: 'weekdays' | 'weekend', label: string) => draft.metric === 'entrenos' && <div className="flex flex-wrap items-center gap-2 text-sm">
  <span className="w-36 shrink-0">{label}</span>
  <span className="flex items-center gap-2">
   <Input type="time" className="w-28" aria-label={`${label}: desde`} value={draft.settings[key].from} onChange={e => patch({ [key]: { ...draft.settings[key], from: e.target.value } })}/>
   <span className="text-muted-foreground">a</span>
   <Input type="time" className="w-28" aria-label={`${label}: hasta`} value={draft.settings[key].to} onChange={e => patch({ [key]: { ...draft.settings[key], to: e.target.value } })}/>
  </span>
 </div>;
 return <section className="save-draft" aria-label="Borrador de regla">
  <div className="save-draft-head"><strong>Borrador</strong><span className="text-xs text-muted-foreground">No se guarda nada hasta que pulses Guardar.</span></div>
  {editing ? <div className="space-y-3">
   <label className="flex flex-wrap items-center gap-2 text-sm"><span className="w-36 shrink-0">{draft.metric === 'entrenos' ? 'Entrenos por semana' : 'Pasos por semana'}</span><Input type="number" inputMode="numeric" className="w-28" min={1} value={target} onChange={e => setTarget(e.target.value)}/></label>
   <div className="flex flex-wrap items-center gap-2 text-sm">
    <span className="w-36 shrink-0">Días de aviso</span>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Días de aviso">{WEEKDAY_SHORT.map((short, index) => { const on = days.includes(index); return <Button key={short} type="button" size="sm" variant={on ? 'default' : 'outline'} className="size-8 p-0" aria-pressed={on} aria-label={WEEKDAY_NAMES[index]} title={WEEKDAY_NAMES[index]} onClick={() => patch({ reminderDays: (on ? days.filter(day => day !== index) : [...days, index]).sort((a, b) => a - b) })}>{short}</Button>; })}</div>
    <span className="text-muted-foreground">a las</span>
    <Input type="time" className="w-28" aria-label="Hora de aviso" value={draft.settings.reminderTime} onChange={e => patch({ reminderTime: e.target.value })}/>
   </div>
   {draft.metric === 'entrenos' && <div className="space-y-2"><div className="text-sm font-medium">Franjas para entrenar</div>{hours('weekdays', 'De lunes a viernes')}{hours('weekend', 'Sábado y domingo')}</div>}
  </div> : <div className="save-preview">
   <p className="font-medium">{ruleTitle(shown)}</p>
   <p className="text-sm">{ruleSchedule(shown)}</p>
   {shown.metric === 'entrenos' && <p className="text-sm">{ruleWindows(shown.settings)}</p>}
   <p className="text-xs text-muted-foreground">{shown.metric === 'entrenos' ? 'Cada actividad de Garmin cuenta como 1 entreno.' : 'Suma los pasos diarios de Garmin.'} Semana de lunes a domingo, en horario de Madrid.</p>
  </div>}
  {!checked.success && <p className="draft-error" role="alert">{draft.metric === 'entrenos' ? 'Revisa la regla: entre 1 y 21 entrenos, al menos un día de aviso y franjas que terminen después de empezar.' : 'Revisa la regla: entre 1.000 y 700.000 pasos por semana y al menos un día de aviso.'}</p>}
  <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!checked.success || busy} onClick={() => { if (checked.success) onSave(checked.data); }}><Save/>{busy ? 'Guardando…' : 'Guardar'}</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(value => !value)}><Pencil/>{editing ? 'Ver borrador' : 'Editar'}</Button><Button size="sm" variant="ghost" disabled={busy} onClick={onDiscard}><X/>Descartar</Button></div>
 </section>;
}

function RuleCard({ rule, state, busy, onCheck, onToggle, onDelete }: { rule: AlertRule; state: AlertsState; busy: string | null; onCheck: () => void; onToggle: () => void; onDelete: () => void }) {
 const missing = [!state.garmin && 'Garmin Connect', rule.metric === 'entrenos' && !state.calendar && 'Google Calendar'].filter((name): name is string => !!name);
 // The date the hourly job works with; one already past is checked on its next round.
 const next = rule.active ? rule.nextCheckAt ?? nextCheck(rule.settings, new Date()) : null;
 const overdue = !!next && Date.parse(next) <= Date.now();
 const Icon = rule.metric === 'entrenos' ? Activity : Footprints;
 return <li className="alert-card" aria-label={ruleTitle(rule)}>
  <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
   <div className="min-w-0"><h3 className="flex flex-wrap items-center gap-2 font-medium"><Icon size={17} className="text-primary"/>{ruleTitle(rule)}{!rule.active && <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">En pausa</span>}</h3>
    <p className="mt-1 text-sm text-muted-foreground">{ruleSchedule(rule)}</p>
    {rule.metric === 'entrenos' && <p className="text-sm text-muted-foreground">{ruleWindows(rule.settings)}</p>}</div>
   <Button variant="ghost" size="icon" aria-label={`Eliminar la regla «${ruleTitle(rule)}»`} title="Eliminar regla" disabled={!!busy} onClick={onDelete}><Trash2/></Button>
  </div>
  <div className="mt-4 flex items-baseline justify-between gap-3 text-sm"><span>Esta semana</span><span className="tabular-nums"><strong>{formatNumber(rule.done)}</strong> <span className="text-muted-foreground">/ {formatNumber(rule.settings.target)} {rule.metric}</span></span></div>
  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progreso de la semana en curso" aria-valuemin={0} aria-valuemax={rule.settings.target} aria-valuenow={Math.min(rule.done, rule.settings.target)}>
   <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, rule.done / rule.settings.target * 100)}%` }}/>
  </div>
  {missing.length > 0 && <p className={`mt-3 ${ALERT_WARNING}`}>Para comprobar esta regla {missing.length === 1 ? 'falta conectar' : 'faltan por conectar'} {missing.join(' y ')}. <Link to="/conexiones" className="font-medium underline underline-offset-2">Ir a Conexiones</Link></p>}
  <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
   <p className="text-xs text-muted-foreground">{rule.active ? overdue ? 'Próxima comprobación: en menos de una hora' : next ? `Próxima comprobación: ${nextText.format(new Date(next))}` : 'Sin días de aviso' : 'En pausa: no se comprueba'}</p>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" disabled={!rule.active || missing.length > 0 || !!busy} onClick={onCheck}>{busy === `check:${rule.id}` && <Loader2 className="animate-spin"/>}Comprobar ahora</Button>
    <Button size="sm" variant="outline" disabled={!!busy} onClick={onToggle}>{rule.active ? <><Pause/>Pausar</> : <><Play/>Reanudar</>}</Button>
   </div>
  </div>
 </li>;
}

/**
 * The conversation of one rule, shown exactly like a chat conversation (same messages, chart, event drafts and text
 * box). Second Brain starts it with every check; a reply can only act on that alert.
 */
function AlertThread({ conversation }: { conversation: Conversation }) {
 const queryClient = useQueryClient();
 const reply = useServerFn(replyToAlert);
 const [input, setInput] = useState('');
 const [sending, setSending] = useState<Message | null>(null);
 const [feedback, setFeedback] = useState<Record<string, 'helpful' | 'unhelpful' | undefined>>({});
 const bodyRef = useRef<HTMLDivElement>(null);
 const stored = conversation.messages.map(message => feedback[message.id] ? { ...message, feedback: feedback[message.id] } : message);
 const messages = sending && !stored.some(message => message.id === sending.id) ? [...stored, sending] : stored;
 // The newest message ends at the bottom; one taller than the screen starts at the top instead, so it is read from its first line.
 useEffect(() => {
  const body = bodyRef.current, last = body?.querySelector('.messages > :last-child');
  if (!body) return;
  const top = last ? body.scrollTop + last.getBoundingClientRect().top - body.getBoundingClientRect().top - 12 : 0;
  body.scrollTop = last && last.getBoundingClientRect().height > body.clientHeight ? top : body.scrollHeight;
 }, [messages.length, sending]);
 const { id, unread } = conversation;
 useEffect(() => {
  if (!unread) return;
  markConversationRead(id).then(() => Promise.all([queryClient.invalidateQueries({ queryKey: CONVERSATIONS }), queryClient.invalidateQueries({ queryKey: ['alerts-unread'] })])).catch(() => undefined);
 }, [id, unread, queryClient]);
 async function send() {
  const text = input.trim();
  if (!text || sending) return;
  const message: Message = { id: crypto.randomUUID(), role: 'user', content: text, citations: [] };
  setSending(message); setInput('');
  try { await reply({ data: { conversationId: id, message: text, messageId: message.id } }); await queryClient.invalidateQueries({ queryKey: CONVERSATIONS }); }
  catch (e) { toast.error((e as Error).message); setInput(text); }
  finally { setSending(null); }
 }
 const setAction = (messageId: string, action: ChatAction) => queryClient.setQueryData<Conversation[]>(CONVERSATIONS, current => current?.map(c => c.id === id ? { ...c, messages: c.messages.map(m => m.id === messageId ? { ...m, action, content: actionText(action) } : m) } : c));
 return <>
  <div className="thread-head"><Button variant="ghost" size="sm" asChild><Link to="/avisos"><ArrowLeft/>Avisos</Link></Button><h1 title={conversation.title}>{conversation.title}</h1></div>
  <div className="chat-body" ref={bodyRef}><ChatThread messages={messages} pending={!!sending} pendingLabel="Un momento…" onCitation={() => undefined} onAction={setAction} onFeedback={(messageId, value) => setFeedback(current => ({ ...current, [messageId]: current[messageId] === value ? undefined : value }))}/></div>
  <div className="composer-wrap"><ChatComposer value={input} onChange={setInput} onSend={() => void send()} placeholder="Responde a tu Second Brain…" label="Responde a Second Brain" disabled={!!sending}/><p className="composer-note">{conversation.metric ? replyHelp(conversation.metric) : 'Nada se crea sin que lo confirmes.'}</p></div>
 </>;
}

/** «Avisos»: the conversations Second Brain starts, one per rule (Recibidos), and the rules behind them (Reglas). The tab and the open conversation live in the URL. */
export function AlertsView() {
 const { tab, open } = useSearch({ strict: false, select: search => { const value = search as { tab?: string; aviso?: string }; return { tab: value.tab === 'reglas' ? 'reglas' as const : 'recibidos' as const, open: value.aviso ?? null }; } });
 const queryClient = useQueryClient();
 const navigate = useNavigate();
 const load = useServerFn(getAlerts), draftFn = useServerFn(draftAlertRule), saveFn = useServerFn(saveAlertRule), toggleFn = useServerFn(setAlertRuleActive), deleteFn = useServerFn(deleteAlertRule), checkFn = useServerFn(checkAlertRule);
 const query = useQuery({ queryKey: ['alerts'], queryFn: () => load(), refetchOnWindowFocus: false });
 // Second Brain also writes on its own (scheduled checks): new messages arrive silently on returning to the tab.
 const threads = useQuery({ queryKey: CONVERSATIONS, queryFn: getAlertConversations });
 const [text, setText] = useState('');
 const [draft, setDraft] = useState<{ key: number; rule: RuleInput } | null>(null);
 const [notice, setNotice] = useState<string | null>(null);
 const [busy, setBusy] = useState<string | null>(null);
 const state = query.data;
 const conversations = (threads.data ?? []).filter(conversation => conversation.messages.length > 0);
 const unread = conversations.some(conversation => conversation.unread);
 const opened = open ? conversations.find(conversation => conversation.id === open) : undefined;

 async function act(kind: string, action: () => Promise<AlertsState>, done?: string): Promise<boolean> {
  setBusy(kind);
  try { queryClient.setQueryData(['alerts'], await action()); void queryClient.invalidateQueries({ queryKey: CONVERSATIONS }); void queryClient.invalidateQueries({ queryKey: ['alerts-unread'] }); if (done) toast.success(done); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
  finally { setBusy(null); }
 }
 /** «Comprobar ahora»: runs the check and opens that rule's conversation, with the new message at the end. */
 async function check(ruleId: string) {
  setBusy(`check:${ruleId}`);
  try {
   const result = await checkFn({ data: { id: ruleId } });
   queryClient.setQueryData(['alerts'], result.state);
   await queryClient.refetchQueries({ queryKey: CONVERSATIONS });
   void queryClient.invalidateQueries({ queryKey: ['alerts-unread'] });
   await navigate({ to: '/avisos', search: { aviso: result.conversationId } });
  } catch (e) { toast.error((e as Error).message); }
  finally { setBusy(null); }
 }
 async function interpret() {
  const sentence = text.trim();
  if (sentence.length < 3 || busy) return;
  setBusy('draft'); setNotice(null);
  try {
   const result = await draftFn({ data: { text: sentence } });
   if (result.kind === 'draft') { setDraft({ key: Date.now(), rule: result.rule }); setText(''); } else { setDraft(null); setNotice(result.message); }
  } catch (e) { toast.error((e as Error).message); }
  finally { setBusy(null); }
 }

 if (opened) return <AlertThread key={opened.id} conversation={opened}/>;
 const tabs = <div className="alerts-tabs" role="tablist" aria-label="Avisos">
  <Link to="/avisos" role="tab" aria-selected={tab === 'recibidos'}>Recibidos{tab !== 'recibidos' && unread && <span className="alerts-tab-dot" role="img" aria-label="Hay avisos sin leer"/>}</Link>
  <Link to="/avisos" search={{ tab: 'reglas' }} role="tab" aria-selected={tab === 'reglas'}>Reglas</Link>
 </div>;
 const pending = tab === 'recibidos' ? threads.isPending : query.isPending;
 return <div className="w-full overflow-y-auto"><div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
  <h1 className="text-2xl font-semibold">Avisos</h1>
  <p className="mt-1 text-sm text-muted-foreground">Dime qué te has propuesto y te aviso de cómo vas, con tus propios datos.</p>
  <div className="mt-5">{tabs}</div>
  {pending ? <div className="mt-6 space-y-4" role="status" aria-label="Cargando avisos"><Skeleton className="h-20 w-full rounded-2xl"/><Skeleton className="h-20 w-full rounded-2xl"/></div>
  : tab === 'recibidos' ? <section className="mt-6" aria-label="Avisos recibidos">
   {threads.isError && !threads.data ? <div><p role="alert">No se han podido cargar tus avisos.</p><Button className="mt-4" onClick={() => threads.refetch()}>Reintentar</Button></div>
   : conversations.length === 0 ? <div className="alert-card text-sm text-muted-foreground">Todavía no tienes avisos. {state?.rules.length ? 'Llegarán solos en los días de aviso de tus reglas, o pulsa «Comprobar ahora» para recibir el primero.' : 'Crea tu primera regla para empezar.'} <Link to="/avisos" search={{ tab: 'reglas' }} className="font-medium text-primary underline underline-offset-2">Ir a Reglas</Link></div>
   : <ul className="alert-threads">{conversations.map(conversation => <li key={conversation.id}>
     <Link to="/avisos" search={{ aviso: conversation.id }} className="alert-thread" data-unread={conversation.unread === true}>
      <span className="alert-thread-title">{conversation.title}</span>
      <span className="alert-thread-last">{lastSaid(conversation.messages)}</span>
      {conversation.updatedAt && <time dateTime={conversation.updatedAt}>{lastAt.format(new Date(conversation.updatedAt))}</time>}
      <span className="alert-thread-dot">{conversation.unread && <span className="alert-new" role="img" aria-label="Sin leer"/>}</span>
     </Link></li>)}</ul>}
  </section>
  : !state ? <div className="mt-6"><p role="alert">{query.error?.message ?? 'No se han podido cargar tus avisos.'}</p><Button className="mt-4" onClick={() => query.refetch()}>Reintentar</Button></div>
  : <section className="mt-6" aria-label="Reglas">
   <form className="rule-composer" onSubmit={event => { event.preventDefault(); void interpret(); }}>
    <textarea aria-label="Escribe una regla" rows={2} maxLength={500} placeholder={`${EXAMPLE}…`} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void interpret(); } }}/>
    <Button type="submit" size="icon" disabled={text.trim().length < 3 || !!busy} aria-label="Crear regla" title="Crear regla">{busy === 'draft' ? <Loader2 className="animate-spin"/> : <ArrowUp/>}</Button>
   </form>
   <p className="mt-2 px-1 text-xs text-muted-foreground">Por ahora se pueden medir entrenos y pasos, por semana. Verás un borrador antes de guardar nada.</p>
   {notice && <p className={`mt-4 ${ALERT_WARNING}`} role="status">{notice}</p>}
   {draft && <div className="mt-4"><RuleDraftCard key={draft.key} rule={draft.rule} busy={busy === 'save'} onDiscard={() => setDraft(null)} onSave={async rule => { if (await act('save', () => saveFn({ data: rule }), 'Regla guardada')) setDraft(null); }}/></div>}
   <h2 className="mt-8 text-xs font-medium uppercase tracking-wide text-muted-foreground">Tus reglas</h2>
   {state.rules.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Todavía no has guardado ninguna regla.</p>
   : <ul className="mt-3 space-y-4">{state.rules.map(rule => <RuleCard key={rule.id} rule={rule} state={state} busy={busy}
     onCheck={() => void check(rule.id)}
     onToggle={() => void act(`toggle:${rule.id}`, () => toggleFn({ data: { id: rule.id, active: !rule.active } }), rule.active ? 'Regla en pausa' : 'Regla reanudada')}
     onDelete={() => { if (window.confirm(`¿Eliminar la regla «${ruleTitle(rule)}»? También se borran sus avisos.`)) void act(`delete:${rule.id}`, () => deleteFn({ data: { id: rule.id } }), 'Regla eliminada'); }}/>)}</ul>}
  </section>}
 </div></div>;
}
