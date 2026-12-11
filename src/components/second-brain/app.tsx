import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Brain, Plus, MessageSquare, Library, Plug, ChevronRight, ArrowUp, Menu, X, ExternalLink, FileText, Pencil, Trash2, Check, Settings, CreditCard, LogOut, Target, Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { getConversations, sendMessage, createConversation, saveMessage, renameConversation, deleteConversation, groupFor, signOut, getCurrentEmail } from '@/services';
import { markConversationRead } from '@/services/chat';
import { GoalMessage } from './goal-result';
import { SourceLogo } from './source-logo';
import { SettingsView } from './settings';
import { ConnectionsView } from './connections';
import type { Conversation, Message, Citation } from '@/types/second-brain';
import { AssistantMessage, formatDate } from './message';
import { AssistantMarkdown } from './assistant-markdown';
import { LibraryView } from './library';
import { BillingView } from './billing';
import { AlertsView } from './alerts';
import { getUnreadAlerts } from '@/services/alerts';
import { SyncIndicator } from './sync-indicator';
import { ActionMessage } from './action-message';
import { interpretSaveRequest, SAVE_PATTERN } from '@/services/source-write';
import { interpretEventRequest, looksLikeEventRequest } from '@/services/event-draft';
import { actionText, type ChatAction } from '@/lib/chat-action';
import { useServerFn } from '@tanstack/react-start';
import { getBilling } from '@/services/billing';
import { useQuery } from '@tanstack/react-query';
import { useViewAs, setViewAs, viewAsLabel } from '@/lib/view-as';
import { pendingApprovalsOptions } from '@/services/approval';
import { getChatHome, getChatUserName } from '@/services/chat-home';
import type { ChatSuggestion } from '@/lib/chat-suggestions';
import { eventMoment } from '@/lib/calendar-events';
import { sourceDisplayName } from '@/lib/library-links';
import { conversationTitle, resolveLastConversationId } from '@/lib/conversation';

type ChatDestination = { kind: 'new' | 'last' } | { kind: 'conversation'; id: string };
const LAST_CONVERSATION_KEY = 'second-brain.last-conversation';
let pendingChatDestination: ChatDestination | null = null;

function readLastConversationId(): string | null {
 try { return window.localStorage.getItem(LAST_CONVERSATION_KEY); }
 catch { return null; }
}

function rememberLastConversation(id: string) {
 try { window.localStorage.setItem(LAST_CONVERSATION_KEY, id); }
 catch { /* Storage can be unavailable without blocking chat navigation. */ }
}

export function SecondBrainApp({ view = 'chat' }: { view?: 'chat' | 'library' | 'connections' | 'settings' | 'billing' | 'alerts' }) {
 const [dark, setDark] = useState(false);
 const [mobile, setMobile] = useState(false);
 const [conversations, setConversations] = useState<Conversation[]>([]);
 const [loading, setLoading] = useState(true);
 const [active, setActive] = useState<string | null>(null);
 const sentTurnVersion = useRef(0);
 const [input, setInput] = useState('');
 const [pending, setPending] = useState<string | null>(null);
 const [animatedIds] = useState<string[]>([]);
 const [partial, setPartial] = useState('');
 const [citation, setCitation] = useState<Citation | null>(null);
 const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
 const [email, setEmail] = useState<string | null>(null);
 const navigate = useNavigate();
 const interpret = useServerFn(interpretSaveRequest);
 const interpretEvent = useServerFn(interpretEventRequest);
 const [reading, setReading] = useState(false);
 const queryClient = useQueryClient();
 const billingQuery = useQuery({ queryKey: ['billing'], queryFn: getBilling, refetchInterval: 10000 });
 const isAdmin = billingQuery.data?.freeAccess === true;
 const rawViewAs = useViewAs();
 const viewAs = isAdmin ? rawViewAs : null;
 const approvals = useQuery({ ...pendingApprovalsOptions, enabled: isAdmin && !viewAs });
 useEffect(() => { if (viewAs?.kind === 'expired' && view !== 'billing') navigate({ to: '/suscripcion', replace: true }); }, [viewAs, view, navigate]);
 useEffect(() => { getCurrentEmail().then(setEmail); }, []);
 async function logout() { setViewAs(null); await queryClient.cancelQueries(); queryClient.clear(); await signOut(); navigate({ to: '/', replace: true }); }
 const bodyRef = useRef<HTMLDivElement>(null);
 const textareaRef = useRef<HTMLTextAreaElement>(null);
 const messages = conversations.find(c => c.id === active)?.messages ?? [];
 const homeQuery = useQuery({ queryKey: ['chat-home'], queryFn: getChatHome, enabled: view === 'chat' && !active, refetchOnWindowFocus: false });
 const unreadAlerts = useQuery({ queryKey: ['alerts-unread'], queryFn: getUnreadAlerts, refetchOnWindowFocus: false });
 const nameQuery = useQuery({ queryKey: ['chat-user-name'], queryFn: getChatUserName, enabled: view === 'chat', staleTime: Infinity });
 const home = homeQuery.data;
 const homeLoading = !home && !homeQuery.isError;
 const userName = home?.userName ?? nameQuery.data;
 const noDocuments = home?.hasDocuments === false && !messages.length;
 function pickSuggestion(s: ChatSuggestion) {
  setInput(s.input);
  requestAnimationFrame(() => { const el = textareaRef.current; if (el) { el.focus(); el.setSelectionRange(s.input.length, s.input.length); } });
 }
 useEffect(() => {
  let alive = true;
  if (view === 'billing') { setLoading(false); return; }
  const versionAtLoad = sentTurnVersion.current;
  getConversations().then(data => {
   if (!alive) return;
   // A snapshot requested before a send must not replace that turn or its selection.
   if (sentTurnVersion.current !== versionAtLoad) {
    setConversations(current => [...current, ...data.filter(c => !current.some(existing => existing.id === c.id))]);
    return;
   }
   setConversations(data);
   if (view === 'chat') {
    const destination: ChatDestination = pendingChatDestination ?? { kind: 'new' };
    pendingChatDestination = null;
    const id = destination.kind === 'new' ? null : destination.kind === 'conversation'
     ? data.some(conversation => conversation.id === destination.id) ? destination.id : null
     : resolveLastConversationId(data, readLastConversationId());
    setActive(id);
    if (id) rememberLastConversation(id);
   }
  }).catch((e: Error) => toast.error(e.message)).finally(() => { if (alive) setLoading(false); });
  return () => { alive = false; };
 }, [view]);
 useEffect(() => { if (view === 'billing') return; const timer = window.setInterval(() => { getBilling().then(state => { if (!state.freeAccess && state.approvalStatus !== 'aprobado') navigate({ to: '/aprobacion', replace: true }); else if (!state.hasAccess) navigate({ to: '/suscripcion', replace: true }); }).catch(() => {}); }, 15000); return () => window.clearInterval(timer); }, [view, navigate]);
 useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
 // A goal conversation loses its unread dot as soon as it is the one open in the chat.
 const unreadOpen = view === 'chat' && active && conversations.some(c => c.id === active && c.unread) ? active : null;
 useEffect(() => {
  if (!unreadOpen) return;
  setConversations(prev => prev.map(c => c.id === unreadOpen ? { ...c, unread: false } : c));
  markConversationRead(unreadOpen).catch(() => {});
 }, [unreadOpen]);
 useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight; }, [messages.length, pending]);
 function activateConversation(id: string | null) {
  setActive(id); setCitation(null); setMobile(false);
  if (id) rememberLastConversation(id);
 }
 function openConversation(id: string) {
  pendingChatDestination = { kind: 'conversation', id };
  if (view === 'chat' && !loading) pendingChatDestination = null;
  activateConversation(id);
 }
 function openLastChat() {
  pendingChatDestination = { kind: 'last' };
  if (view === 'chat' && !loading) pendingChatDestination = null;
  activateConversation(resolveLastConversationId(conversations, readLastConversationId()));
 }
 function newChat() {
  pendingChatDestination = { kind: 'new' };
  if (view === 'chat' && !loading) pendingChatDestination = null;
  setActive(null); setCitation(null); setInput(''); setMobile(false); textareaRef.current?.focus();
 }
 const touch = (id: string, extra: Message) => setConversations(prev => { const c = prev.find(x => x.id === id); return c ? [{ ...c, updatedAt: new Date().toISOString(), messages: [...c.messages, extra] }, ...prev.filter(x => x.id !== id)] : prev; });
 const setAction = (conversationId: string, messageId: string, action: ChatAction) => setConversations(prev => prev.map(c => c.id === conversationId ? { ...c, messages: c.messages.map(m => m.id === messageId ? { ...m, action, content: actionText(action) } : m) } : c));
 async function send(text: string) {
  if (!text.trim() || pending) return;
  const isNew = !active;
  const id = active ?? crypto.randomUUID();
  sentTurnVersion.current += 1;
  pendingChatDestination = null;
  const user: Message = { id: crypto.randomUUID(), role: 'user', content: text.trim(), citations: [] };
  if (isNew) setConversations(prev => [{ id, title: conversationTitle(text), group: 'Hoy', updatedAt: new Date().toISOString(), messages: [user] }, ...prev]); else touch(id, user);
  setActive(id); rememberLastConversation(id); setInput(''); setPending(id); setCitation(null);
  // A request that cannot be served leaves no trace: the message goes back to the composer.
  const takeBack = (reason: string) => {
   toast.error(reason); setInput(text);
   setConversations(prev => isNew ? prev.filter(c => c.id !== id) : prev.map(c => c.id === id ? { ...c, messages: c.messages.filter(m => m.id !== user.id) } : c));
   if (isNew) setActive(null);
  };
  try {
   // A request to create an event or a note is answered with its draft, inside the conversation; anything else
   // (also without Google Calendar) follows its usual path.
   let action: ChatAction | null = null;
   const asksEvent = looksLikeEventRequest(text, new Date());
   if (asksEvent || SAVE_PATTERN.test(text)) {
    setReading(true);
    try {
     if (asksEvent) {
      const intent = await interpretEvent({ data: { message: text.trim() } });
      if (intent.kind === 'unsupported') { takeBack(intent.message); return; }
      if (intent.kind === 'draft') action = { type: 'event', status: 'pending', draft: intent.draft };
     }
     if (!action && SAVE_PATTERN.test(text)) {
      const intent = await interpret({ data: { message: text.trim() } });
      if (intent.kind === 'unsupported') { takeBack(intent.message); return; }
      if (intent.kind === 'draft') { const { kind: _kind, ...draft } = intent; action = { type: 'note', status: 'pending', draft }; }
     }
    } catch (e) { takeBack((e as Error).message); return; }
    finally { setReading(false); }
   }
   if (isNew) await createConversation(id, text.trim());
   if (action) {
    const reply: Message = { id: crypto.randomUUID(), role: 'assistant', content: actionText(action), citations: [], action };
    await saveMessage(id, user);
    await saveMessage(id, reply);
    touch(id, reply);
    return;
   }
   const opened = await sendMessage(id, text.trim(), user.id, setPartial);
   const latest = await getConversations();
   setConversations(latest);
   // A question about the training goal is answered in the week's goal conversation: open it.
   if (opened && latest.some(c => c.id === opened)) { setActive(opened); rememberLastConversation(opened); }
  } catch (e) { toast.error((e as Error).message); setInput(text); try { setConversations(await getConversations()); } catch { /* Keep visible state if refresh fails. */ } }
  finally { setPending(null); setPartial(''); }
 }
 async function rename() {
  if (!editing) return;
  const { id, title: t } = editing; setEditing(null);
  if (!t.trim()) return;
  try { await renameConversation(id, t); setConversations(prev => prev.map(c => c.id === id ? { ...c, title: t.trim() } : c)); }
  catch (e) { toast.error((e as Error).message); }
 }
 async function remove(c: Conversation) {
  if (!window.confirm(`¿Borrar «${c.title}»? Esta acción no se puede deshacer.`)) return;
  try { await deleteConversation(c.id); setConversations(prev => prev.filter(x => x.id !== c.id)); if (active === c.id) newChat(); }
  catch (e) { toast.error((e as Error).message); }
 }
 const title = view === 'chat' ? 'Chat' : view === 'library' ? 'Biblioteca' : view === 'settings' ? 'Ajustes' : view === 'billing' ? 'Suscripción' : view === 'alerts' ? 'Avisos' : 'Conexiones';
 const historyRow = (c: Conversation) => {
  const goal = c.kind === 'objetivo';
  const mark = goal ? <Target size={13}/> : <MessageSquare size={13}/>;
  const dot = goal && c.unread ? <span className="history-unread" role="img" aria-label="Sin abrir"/> : null;
  return editing?.id === c.id ? <form key={c.id} className="history-row" onSubmit={e => { e.preventDefault(); rename(); }}>
     <input autoFocus aria-label="Nuevo título" className="history-rename" value={editing.title} onChange={e => setEditing({ id: c.id, title: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }}/>
     <Button type="submit" variant="ghost" size="icon" aria-label="Guardar título"><Check/></Button>
    </form> : <div key={c.id} className="history-row">
     <Button variant="ghost" className="history-item" aria-pressed={active === c.id} title={c.title} onClick={() => openConversation(c.id)} asChild={view !== 'chat'}>
      {view !== 'chat' ? <Link to="/chat">{mark}<span>{c.title}</span>{dot}</Link> : <>{mark}<span>{c.title}</span>{dot}</>}
     </Button>
     <span className="history-actions"><Button variant="ghost" size="icon" aria-label={`Renombrar ${c.title}`} onClick={() => setEditing({ id: c.id, title: c.title })}><Pencil/></Button><Button variant="ghost" size="icon" aria-label={`Borrar ${c.title}`} onClick={() => remove(c)}><Trash2/></Button></span>
    </div>;
 };
 const goalHistory = conversations.filter(c => c.kind === 'objetivo');
 const groupedHistory = (['Hoy', 'Ayer', 'Anteriores'] as const)
  .map(group => ({ group, items: conversations.filter(c => c.kind !== 'objetivo' && (c.updatedAt ? groupFor(c.updatedAt) : c.group) === group) }))
  .filter(group => group.items.length > 0);
 const connectedSources = home?.connectedSources ?? [];
 const sourceTopics = [{ source: 'notion', label: 'notas' }, { source: 'drive', label: 'documentos' }, { source: 'calendar', label: 'agenda' }, { source: 'garmin', label: 'entrenos' }].filter(item => connectedSources.includes(item.source)).map(item => item.label);
 const topicList = sourceTopics.length > 1 ? `${sourceTopics.slice(0, -1).join(', ')} y ${sourceTopics.at(-1)}` : sourceTopics[0];
 const welcomeSubtitle = topicList ? `Busco en tus ${topicList}, y te digo de dónde sale cada dato` : 'Conecta una herramienta para empezar a preguntar';
 const suggestions = homeLoading ? <div className="suggestions suggestions-loading" aria-hidden="true">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="chat-suggestion-skeleton"/>)}</div> : <div className="suggestions">{home?.suggestions.map(s => <Button key={s.label} variant="ghost" className="suggestion" aria-label={s.label} disabled={!!pending} onClick={() => pickSuggestion(s)}><span className="suggestion-sources" aria-hidden="true">{s.kind === 'GUARDA' ? <Plus size={16}/> : s.sources.map(source => <SourceLogo key={source} source={source} size="sm"/>)}</span><span>{s.label}</span></Button>)}</div>;
 const composer = <form className="composer" onSubmit={event => { event.preventDefault(); send(input); }}><textarea ref={textareaRef} aria-label="Pregunta a Second Brain" placeholder={messages.length ? 'Pregunta a tu Second Brain…' : 'Pregunta lo que quieras o pide que guarde algo…'} value={input} rows={2} onChange={e => setInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(input); } }}/><div className="composer-tools"><Button className="ml-auto" size="icon" type="submit" disabled={!input.trim() || !!pending || noDocuments} aria-label="Enviar mensaje" title="Enviar mensaje"><ArrowUp/></Button></div></form>;
 return <div className="app-frame">
 {viewAs && <div className="view-as-banner" role="status"><span>Estás viendo la app como: <strong>{viewAsLabel(viewAs)}</strong></span><Button size="sm" variant="outline" onClick={() => setViewAs(null)}>Volver a mi vista</Button></div>}
 <div className="app-shell">
 {mobile && <div className="mobile-overlay" onClick={() => setMobile(false)}/>}
 <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
  <Link to="/chat" className="brand" aria-label="Second Brain: abrir Chat" onClick={openLastChat}><span className="brand-mark"><Brain size={21}/></span>Second Brain</Link>
  <Button variant="ghost" className="new-chat" onClick={newChat} asChild={view !== 'chat'}>{view === 'chat' ? <><Plus/>Nueva conversación</> : <Link to="/chat"><Plus/>Nueva conversación</Link>}</Button>
  <nav aria-label="Navegación principal"><Button variant="ghost" className="nav-item" data-active={view === 'chat'} asChild><Link to="/chat" onClick={openLastChat}><MessageSquare/>Chat{view === 'chat' && <span className="nav-tail"/>}</Link></Button><Button variant="ghost" className="nav-item" data-active={view === 'alerts'} asChild><Link to="/avisos" onClick={() => setMobile(false)}><Bell/>Avisos{(unreadAlerts.data ?? 0) > 0 && <span className="nav-unread" role="img" aria-label="Hay avisos sin leer"/>}</Link></Button><Button variant="ghost" className="nav-item" data-active={view === 'library'} asChild><Link to="/biblioteca" onClick={() => setMobile(false)}><Library/>Biblioteca</Link></Button><Button variant="ghost" className="nav-item" data-active={view === 'connections'} asChild><Link to="/conexiones" onClick={() => setMobile(false)}><Plug/>Conexiones</Link></Button><Button variant="ghost" className="nav-item" data-active={view === 'settings'} asChild><Link to="/ajustes" onClick={() => setMobile(false)}><Settings/>Ajustes{isAdmin && !viewAs && !!approvals.data?.length && <span className="ml-auto text-xs font-semibold text-primary" aria-label={`${approvals.data.length} solicitudes pendientes`}>{approvals.data.length}</span>}</Link></Button></nav>
  <div className="history">
   {!loading && goalHistory.length > 0 && <div className="history-goals" role="group" aria-label="Conversaciones de objetivos"><div className="history-label">Objetivos</div>{goalHistory.map(historyRow)}</div>}
   <div className="history-label">Conversaciones recientes</div>
   {loading ? <p className="px-3 text-xs text-muted-foreground">Cargando conversaciones…</p> : groupedHistory.map(({ group, items }) => <div key={group}>
    <div className="history-group">{group}</div>
    {items.map(historyRow)}
   </div>)}
  </div>
  <div className="sidebar-bottom"><Button variant="ghost" className="nav-item" data-active={view === 'billing'} asChild><Link to="/suscripcion" onClick={() => setMobile(false)}><CreditCard/>Suscripción</Link></Button><div className="profile"><div className="avatar">{(email ?? '?').slice(0, 2).toUpperCase()}</div><div className="min-w-0 flex-1"><div className="truncate text-xs font-medium" title={email ?? undefined}>{email ?? '…'}</div><div className="text-[10px] text-muted-foreground mt-1">Espacio personal</div></div><Button variant="ghost" size="icon" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={logout}><LogOut/></Button></div></div>
 </aside>
 <main className={`workspace ${citation ? 'preview-open' : ''}`}><header className="topbar"><div className="breadcrumb"><Button variant="ghost" size="icon" className="mobile-menu" aria-label="Abrir menú" onClick={() => setMobile(!mobile)}>{mobile ? <X/> : <Menu/>}</Button><span>Mi espacio</span><ChevronRight size={12}/><span className="text-foreground font-medium">{title}</span></div><div className="top-status"><SyncIndicator loading={view === 'chat' && !messages.length && homeLoading}/></div></header>
 {view === 'billing' ? <BillingView/> : view === 'alerts' ? <AlertsView/> : view === 'library' ? <LibraryView/> : view === 'settings' ? <SettingsView admin={isAdmin && !viewAs} dark={dark} onDarkChange={setDark} pendingCount={approvals.data?.length ?? 0}/> : view === 'connections' ? <ConnectionsView/> : view !== 'chat' ? <div className="future-page"><div className="empty-symbol"><Plug size={26}/></div><h1>{title}</h1><p>Tus fuentes de información, en un solo lugar.</p><span className="text-xs text-muted-foreground">Disponible en la siguiente etapa del prototipo</span><div className="mt-7"><Button variant="outline" asChild><Link to="/">Volver al chat</Link></Button></div></div> : <>
 <div className="chat-body" ref={bodyRef}>
 {!messages.length ? <section className="empty-chat" aria-busy={homeLoading}><div className="empty-chat-center"><h1>{userName ? `¿Qué quieres saber hoy, ${userName}?` : '¿Qué quieres saber hoy?'}</h1><div className="intro">{homeLoading ? <Skeleton className="chat-subtitle-skeleton" role="status" aria-label="Cargando tus fuentes"/> : homeQuery.isError && !home ? <span role="alert">No se han podido cargar tus fuentes.</span> : welcomeSubtitle}</div>{composer}{suggestions}</div></section> : <div className="messages">{messages.map(m => m.role === 'user' ? <div key={m.id} className="user-message">{m.content}</div> : m.goal ? <GoalMessage key={m.id} result={m.goal}/> : m.action ? <ActionMessage key={m.id} message={m} action={m.action} onResult={action => { if (active) setAction(active, m.id, action); }}/> : <AssistantMessage key={m.id} message={m} animate={animatedIds.includes(m.id)} onCitation={setCitation} onFeedback={value => setConversations(prev => prev.map(c => c.id === active ? { ...c, messages: c.messages.map(item => item.id === m.id ? { ...item, feedback: item.feedback === value ? undefined : value } : item) } : c))}/>)}{pending === active && <div className="assistant-message" role="status"><div className="assistant-heading"><Brain size={19} className="text-primary"/>{reading ? 'Un momento…' : 'Buscando en tus fuentes…'}</div><AssistantMarkdown content={partial}/><div className="loading-dots"><span/><span/><span/></div></div>}</div>}
 </div>
 {!messages.length ? <footer className="empty-chat-footer"><div className="source-row"><span>Conectado con</span><div className="source-logos" aria-label={connectedSources.map(sourceDisplayName).join(', ')}>{homeLoading ? <Skeleton className="chat-logos-skeleton" aria-hidden="true"/> : connectedSources.map(source => <SourceLogo key={source} source={source} size="sm"/>)}</div><Button variant="link" size="sm" asChild><Link to="/conexiones">Gestionar</Link></Button></div><p className="composer-note">Las respuestas se basan en tus fuentes. Revisa las citas para comprobar la información.</p></footer> : !noDocuments && <div className="composer-wrap">{composer}<p className="composer-note">Las respuestas se basan en tus fuentes. Revisa las citas para comprobar la información.</p></div>}
 </>}
 {citation && <aside className="preview-panel" aria-label="Vista previa del documento"><div className="preview-header"><span className="flex items-center gap-2"><FileText size={15}/>Fuente original</span><Button variant="ghost" size="icon" aria-label="Cerrar vista previa" onClick={() => setCitation(null)}><X/></Button></div><div className="preview-content"><SourceLogo source={citation.document.source} size="sm"/><h2>{citation.document.title}</h2><div className="preview-metadata"><div><span>Fuente</span>{sourceDisplayName(citation.document.source)}</div>{citation.document.event ? <><div><span>Inicio</span>{eventMoment(citation.document.event, 'start')}</div><div><span>Fin</span>{eventMoment(citation.document.event, 'end')}</div><div><span>Calendario</span><span className="break-words">{citation.document.event.calendar}</span></div>{citation.document.event.location && <div><span>Lugar</span><span className="break-words">{citation.document.event.location}</span></div>}</> : <div><span>Modificado</span>{formatDate(citation.document.date)}</div>}<div><span>Tipo</span>{citation.document.type}</div><div><span>Estado</span>{citation.document.status}</div></div><h3>Fragmento relevante</h3><p>{citation.document.chunks.map(chunk => <span key={chunk.id}>{chunk.id === citation.chunkId ? <mark>{chunk.text}</mark> : chunk.text}</span>)}</p><h3>Resumen</h3><p className="text-muted-foreground">{citation.document.summary}</p><div className="flex flex-wrap gap-2 mt-5">{citation.document.tags.map(tag => <span key={tag} className="bg-muted text-muted-foreground text-[10px] px-2 py-1 rounded">{tag}</span>)}</div><Button variant="outline" className="w-full mt-8" disabled={!citation.document.externalUrl} asChild={!!citation.document.externalUrl}>{citation.document.externalUrl ? <a href={citation.document.externalUrl} target="_blank" rel="noopener noreferrer"><ExternalLink/>{citation.document.event ? 'Abrir en Google Calendar' : 'Abrir original'}</a> : <><ExternalLink/>Abrir original</>}</Button></div></aside>}
 </main></div></div>;
}
