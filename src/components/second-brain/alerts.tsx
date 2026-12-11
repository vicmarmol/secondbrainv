import { useEffect, useRef, useState } from 'react';
import { Link, useSearch } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowUp, Footprints, Loader2, Pause, Pencil, Play, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatNumber, nextCheck, ruleInputSchema, ruleSchedule, ruleTitle, ruleWindows, type RuleInput } from '@/lib/alerts';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '@/lib/goals';
import { checkAlertRule, deleteAlertRule, draftAlertRule, getAlerts, readAlerts, saveAlertRule, setAlertRuleActive, type AlertRule, type AlertsState } from '@/services/alerts';
import { ALERT_WARNING, AlertCard } from './alert-card';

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
 const next = rule.active ? nextCheck(rule.settings, new Date()) : null;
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
   <p className="text-xs text-muted-foreground">{rule.active ? next ? `Próxima comprobación: ${nextText.format(new Date(next))}` : 'Sin días de aviso' : 'En pausa: no se comprueba'}</p>
   <div className="flex flex-wrap gap-2">
    <Button size="sm" disabled={!rule.active || missing.length > 0 || !!busy} onClick={onCheck}>{busy === `check:${rule.id}` && <Loader2 className="animate-spin"/>}Comprobar ahora</Button>
    <Button size="sm" variant="outline" disabled={!!busy} onClick={onToggle}>{rule.active ? <><Pause/>Pausar</> : <><Play/>Reanudar</>}</Button>
   </div>
  </div>
 </li>;
}

/** «Avisos»: the alerts received (Recibidos) and the rules that produce them (Reglas). The tab lives in the URL. */
export function AlertsView() {
 const tab = useSearch({ strict: false, select: search => (search as { tab?: string }).tab === 'reglas' ? 'reglas' : 'recibidos' });
 const queryClient = useQueryClient();
 const load = useServerFn(getAlerts), draftFn = useServerFn(draftAlertRule), saveFn = useServerFn(saveAlertRule), toggleFn = useServerFn(setAlertRuleActive), deleteFn = useServerFn(deleteAlertRule), checkFn = useServerFn(checkAlertRule), readFn = useServerFn(readAlerts);
 const query = useQuery({ queryKey: ['alerts'], queryFn: () => load(), refetchOnWindowFocus: false });
 const [text, setText] = useState('');
 const [draft, setDraft] = useState<{ key: number; rule: RuleInput } | null>(null);
 const [notice, setNotice] = useState<string | null>(null);
 const [busy, setBusy] = useState<string | null>(null);
 // Alerts that were unread when Recibidos was opened keep their dot during this visit.
 const [fresh, setFresh] = useState<string[]>([]);
 const marking = useRef(false);
 const state = query.data;
 const unread = state?.alerts.filter(alert => !alert.read) ?? [];
 const unreadKey = unread.map(alert => alert.id).join(',');
 useEffect(() => {
  if (tab !== 'recibidos' || !unreadKey || marking.current) return;
  marking.current = true;
  const ids = unreadKey.split(',');
  setFresh(previous => [...new Set([...previous, ...ids])]);
  readFn().then(() => {
   queryClient.setQueryData<AlertsState>(['alerts'], current => current && { ...current, alerts: current.alerts.map(alert => ({ ...alert, read: true })) });
   return queryClient.invalidateQueries({ queryKey: ['alerts-unread'] });
  }).catch(() => undefined).finally(() => { marking.current = false; });
 }, [tab, unreadKey, readFn, queryClient]);

 async function act(kind: string, action: () => Promise<AlertsState>, done?: string): Promise<boolean> {
  setBusy(kind);
  try { queryClient.setQueryData(['alerts'], await action()); void queryClient.invalidateQueries({ queryKey: ['alerts-unread'] }); if (done) toast.success(done); return true; }
  catch (e) { toast.error((e as Error).message); return false; }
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

 const tabs = <div className="alerts-tabs" role="tablist" aria-label="Avisos">
  <Link to="/avisos" role="tab" aria-selected={tab === 'recibidos'}>Recibidos{tab !== 'recibidos' && unread.length > 0 && <span className="alerts-tab-dot" role="img" aria-label="Hay avisos sin leer"/>}</Link>
  <Link to="/avisos" search={{ tab: 'reglas' }} role="tab" aria-selected={tab === 'reglas'}>Reglas</Link>
 </div>;
 return <div className="w-full overflow-y-auto"><div className="mx-auto w-full max-w-3xl p-4 sm:p-6">
  <h1 className="text-2xl font-semibold">Avisos</h1>
  <p className="mt-1 text-sm text-muted-foreground">Dime qué te has propuesto y te aviso de cómo vas, con tus propios datos.</p>
  <div className="mt-5">{tabs}</div>
  {query.isPending ? <div className="mt-6 space-y-4" role="status" aria-label="Cargando avisos"><Skeleton className="h-40 w-full rounded-2xl"/><Skeleton className="h-40 w-full rounded-2xl"/></div>
  : !state ? <div className="mt-6"><p role="alert">{query.error?.message ?? 'No se han podido cargar tus avisos.'}</p><Button className="mt-4" onClick={() => query.refetch()}>Reintentar</Button></div>
  : tab === 'recibidos' ? <section className="mt-6 space-y-4" aria-label="Avisos recibidos">
   {state.alerts.length === 0 && <div className="alert-card text-sm text-muted-foreground">Todavía no tienes avisos. {state.rules.length ? 'Pulsa «Comprobar ahora» en una regla para recibir el primero.' : 'Crea tu primera regla para empezar.'} <Link to="/avisos" search={{ tab: 'reglas' }} className="font-medium text-primary underline underline-offset-2">Ir a Reglas</Link></div>}
   {state.alerts.map(alert => <AlertCard key={alert.id} createdAt={alert.createdAt} result={alert.result} fresh={fresh.includes(alert.id)}/>)}
  </section>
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
     onCheck={() => void act(`check:${rule.id}`, () => checkFn({ data: { id: rule.id } }), 'Aviso creado: está en Recibidos')}
     onToggle={() => void act(`toggle:${rule.id}`, () => toggleFn({ data: { id: rule.id, active: !rule.active } }), rule.active ? 'Regla en pausa' : 'Regla reanudada')}
     onDelete={() => { if (window.confirm(`¿Eliminar la regla «${ruleTitle(rule)}»? También se borran sus avisos.`)) void act(`delete:${rule.id}`, () => deleteFn({ data: { id: rule.id } }), 'Regla eliminada'); }}/>)}</ul>}
   {state.rules.length > 0 && <p className="mt-4 text-xs text-muted-foreground">Las comprobaciones automáticas todavía no están activas: por ahora, usa «Comprobar ahora».</p>}
  </section>}
 </div></div>;
}
