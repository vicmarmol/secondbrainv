import { useState } from 'react';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Footprints, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { headline } from '@/lib/alert-chat';
import { ruleTitle } from '@/lib/alerts';
import { madridDate } from '@/lib/calendar-events';
import { weekStart } from '@/lib/goals';
import { checkAlertRule, deleteAlertRule, getAlertConversations, getAlerts, setAlertRuleActive, type AlertRule, type AlertsState } from '@/services/alerts';
import type { Conversation } from '@/types/second-brain';
import { AlertThread, CONVERSATIONS, NewAlertThread } from './alert-thread';

const lastAt = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: false });

/** One alert in the inbox: icon, name, how the week is going (from its last check), the headline of that check, when, and the unread dot. */
function AlertRow({ rule, conversation }: { rule: AlertRule; conversation: Conversation | undefined }) {
 const Icon = rule.metric === 'entrenos' ? Activity : Footprints;
 const last = [...conversation?.messages ?? []].reverse().find(message => message.alert)?.alert;
 const current = last && last.week === weekStart(madridDate(new Date())) ? last.result : null;
 const unread = conversation?.unread === true;
 return <li><Link to="/avisos" search={{ aviso: rule.conversationId }} className="alert-row" data-unread={unread}>
  <span className="alert-row-icon"><Icon size={18}/></span>
  <span className="alert-row-main">
   <span className="alert-row-name"><strong>{ruleTitle(rule)}</strong>{current && <span className="status-chip" data-state={current.onPace ? 'pace' : 'behind'}>{current.onPace ? 'A ritmo' : 'Por detrás'}</span>}</span>
   <span className="alert-row-last">{last ? headline(last.result) : 'Todavía sin comprobaciones'}</span>
  </span>
  <span className="alert-row-side">{last && conversation?.updatedAt && <time dateTime={conversation.updatedAt}>{lastAt.format(new Date(conversation.updatedAt))}</time>}{unread && <span className="alert-new" role="img" aria-label="Sin leer"/>}</span>
 </Link></li>;
}

/**
 * «Avisos»: one screen. Each alert is an agent with its own conversation; the inbox lists them and «+ Nuevo aviso»
 * opens the conversation where one is created. The open conversation lives in the URL.
 */
export function AlertsView() {
 const { open, creating } = useSearch({ strict: false, select: search => { const value = search as { nuevo?: boolean; aviso?: string }; return { open: value.aviso ?? null, creating: value.nuevo === true }; } });
 const queryClient = useQueryClient();
 const navigate = useNavigate();
 const load = useServerFn(getAlerts), toggleFn = useServerFn(setAlertRuleActive), deleteFn = useServerFn(deleteAlertRule), checkFn = useServerFn(checkAlertRule);
 const query = useQuery({ queryKey: ['alerts'], queryFn: () => load(), refetchOnWindowFocus: false });
 // Second Brain also writes on its own (scheduled checks): new messages arrive silently on returning to the tab.
 const threads = useQuery({ queryKey: CONVERSATIONS, queryFn: getAlertConversations });
 const [checking, setChecking] = useState<string | null>(null);
 const [busy, setBusy] = useState(false);
 const state = query.data;
 const setState = (next: AlertsState) => queryClient.setQueryData(['alerts'], next);
 const refresh = () => Promise.all([queryClient.refetchQueries({ queryKey: CONVERSATIONS }), queryClient.invalidateQueries({ queryKey: ['alerts-unread'] })]);

 /** «Comprobar ahora», also the first check of a new alert: its message arrives at the end of the conversation. */
 async function check(ruleId: string) {
  setChecking(ruleId);
  try { setState((await checkFn({ data: { id: ruleId } })).state); await refresh(); }
  catch (e) { toast.error((e as Error).message); }
  finally { setChecking(null); }
 }
 async function act(action: () => Promise<AlertsState>, done: string): Promise<boolean> {
  setBusy(true);
  try { setState(await action()); await refresh(); toast.success(done); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
  finally { setBusy(false); }
 }

 if (creating) return <NewAlertThread onCreated={async (next, conversationId, ruleId) => { setState(next); await refresh(); await navigate({ to: '/avisos', search: { aviso: conversationId } }); void check(ruleId); }}/>;
 if (open) {
  const rule = state?.rules.find(item => item.conversationId === open), conversation = threads.data?.find(item => item.id === open);
  if (rule && conversation && state) return <AlertThread key={open} conversation={conversation} rule={rule} state={state} checking={checking === rule.id} busy={busy}
   onCheck={() => void check(rule.id)} onAlerts={setState}
   onToggle={() => void act(() => toggleFn({ data: { id: rule.id, active: !rule.active } }), rule.active ? 'Aviso en pausa' : 'Aviso reanudado')}
   onDelete={async () => { if (window.confirm(`¿Eliminar el aviso «${ruleTitle(rule)}»? También se borra su conversación.`) && await act(() => deleteFn({ data: { id: rule.id } }), 'Aviso eliminado')) await navigate({ to: '/avisos' }); }}/>;
  if (query.isPending || threads.isPending) return <div className="w-full p-6" role="status" aria-label="Cargando aviso"><Skeleton className="mx-auto h-24 w-full max-w-3xl rounded-2xl"/></div>;
 }
 const active = state?.rules.filter(rule => rule.active) ?? [], paused = state?.rules.filter(rule => !rule.active) ?? [];
 const thread = (rule: AlertRule) => threads.data?.find(item => item.id === rule.conversationId);
 return <div className="w-full overflow-y-auto"><div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div className="min-w-0"><h1 className="text-2xl font-semibold">Avisos</h1><p className="mt-1 text-sm text-muted-foreground">Dime qué te has propuesto y te aviso de cómo vas, con tus propios datos.</p></div>
   <Button asChild><Link to="/avisos" search={{ nuevo: true }}><Plus/>Nuevo aviso</Link></Button>
  </div>
  {open && <p className="alert-warning mt-5" role="status">Ese aviso ya no existe.</p>}
  {query.isPending || threads.isPending ? <div className="mt-6 space-y-3" role="status" aria-label="Cargando avisos"><Skeleton className="h-[68px] w-full rounded-2xl"/><Skeleton className="h-[68px] w-full rounded-2xl"/></div>
  : !state ? <div className="mt-6"><p role="alert">{query.error?.message ?? 'No se han podido cargar tus avisos.'}</p><Button className="mt-4" onClick={() => query.refetch()}>Reintentar</Button></div>
  : <section className="mt-6" aria-label="Tus avisos">
   {active.length === 0 ? <p className="alert-empty">{paused.length ? 'No tienes ningún aviso activo.' : 'Todavía no tienes avisos. Pulsa «Nuevo aviso» y cuéntame qué te quieres proponer.'}</p>
   : <ul className="alert-list">{active.map(rule => <AlertRow key={rule.id} rule={rule} conversation={thread(rule)}/>)}</ul>}
   {paused.length > 0 && <p className="alerts-paused">En pausa: {paused.map((rule, index) => <span key={rule.id}>{index > 0 && ', '}<Link to="/avisos" search={{ aviso: rule.conversationId }}>{ruleTitle(rule)}</Link></span>)}</p>}
  </section>}
 </div></div>;
}
