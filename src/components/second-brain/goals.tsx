import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { Activity, ChevronDown, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { getGoal, runGoalNow, saveGoalSettings, type GoalState } from '@/services/goals';
import { WEEKDAY_NAMES, WEEKDAY_SHORT, goalSettingsSchema, type GoalResult, type GoalSettings } from '@/lib/goals';
import { timeAgo } from '@/lib/relative-time';

const GoalChart = lazy(() => import('./goal-chart'));
const dayText = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' });
const clock = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
const moment = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false });
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const WARNING = 'rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200';
const HEADING = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';
const span = (slot: { start: string; end: string }) => `${clock.format(new Date(slot.start))}–${clock.format(new Date(slot.end))}`;

/** The week at a glance: sessions done over the target, a bar, and how that compares with last week at this point. */
function Progress({ result }: { result: GoalResult }) {
 const gap = result.done - result.previousByNow, fits = result.proposals.length;
 const tone = gap > 0 ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300' : gap < 0 ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200' : 'bg-muted text-muted-foreground';
 return <div>
  <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
   <p className="flex items-baseline gap-2"><span className="text-4xl font-semibold tabular-nums leading-none">{result.done} <span className="text-muted-foreground">/ {result.target}</span></span><span className="text-sm text-muted-foreground">entrenos</span></p>
   <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className={`rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums ${tone}`} data-testid="goal-delta">{gap > 0 ? `+${gap}` : gap < 0 ? `−${-gap}` : 'igual'}</span>frente a la semana pasada a estas alturas</p>
  </div>
  <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progreso de la semana" aria-valuemin={0} aria-valuemax={result.target} aria-valuenow={Math.min(result.done, result.target)}>
   <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, result.done / result.target * 100)}%` }}/>
  </div>
  <p className="mt-2 text-sm">{result.remaining === 0 ? 'Objetivo de la semana cumplido' : `Te ${result.remaining === 1 ? 'queda' : 'quedan'} ${result.remaining} · ${fits === 1 ? 'cabe' : 'caben'} ${fits} en tu calendario`}</p>
 </div>;
}

/** The proposed gaps, each with a box ticked by default; two on the same day sit under that day. Nothing is created yet. */
function Proposals({ result }: { result: GoalResult }) {
 const [off, setOff] = useState<string[]>([]);
 const days = [...new Set(result.proposals.map(slot => slot.day))].map(day => result.proposals.filter(slot => slot.day === day));
 const row = (slot: GoalResult['proposals'][number], label: string, name: string) => <label key={slot.start} className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-muted/60">
  <Checkbox aria-label={name} checked={!off.includes(slot.start)} onCheckedChange={on => setOff(on === true ? off.filter(start => start !== slot.start) : [...off, slot.start])}/>
  <span className="min-w-0 flex-1">{label}</span>
  {label !== span(slot) && <span className="shrink-0 tabular-nums text-muted-foreground">{span(slot)}</span>}
 </label>;
 return <>
  {result.proposals.length
   ? <ul className="mt-2 space-y-1">{days.map(slots => { const first = slots[0]; if (!first) return null; const day = capital(dayText.format(new Date(first.start)));
     return <li key={first.day}>{slots.length === 1 ? row(first, day, `${day}, ${span(first)}`) : <div role="group" aria-label={day}><p className="px-2 pt-1 text-sm font-medium">{day}</p><div className="ml-2 border-l border-border pl-2">{slots.map(slot => row(slot, span(slot), `${day}, ${span(slot)}`))}</div></div>}</li>; })}</ul>
   : <p className="mt-2 text-sm text-muted-foreground">{result.remaining === 0 ? 'No hace falta ninguno: ya has cumplido el objetivo de esta semana.' : 'No hay ningún hueco de una hora dentro de tu franja de aquí al domingo.'}</p>}
  {result.unplaced > 0 && <p className={`mt-3 font-medium ${WARNING}`}>{result.unplaced === 1 ? '1 entreno no cabe esta semana' : `${result.unplaced} entrenos no caben esta semana`}</p>}
  {result.proposals.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" disabled>Añadir al calendario</Button><span className="text-xs text-muted-foreground">Próximamente</span></div>}
 </>;
}

export function GoalsView() {
 const [state, setState] = useState<GoalState | null>(null);
 const [error, setError] = useState<string | null>(null);
 const [draft, setDraft] = useState<GoalSettings | null>(null);
 const [target, setTarget] = useState('');
 const [busy, setBusy] = useState<'save' | 'toggle' | 'run' | null>(null);
 const [editing, setEditing] = useState(false);
 const load = useServerFn(getGoal), save = useServerFn(saveGoalSettings), run = useServerFn(runGoalNow);
 const apply = (next: GoalState) => { setState(next); setDraft(next.settings); setTarget(String(next.settings.target)); };
 useEffect(() => { load().then(apply).catch((e: Error) => setError(e.message)); }, [load]);
 if (error) return <div className="future-page"><p>{error}</p></div>;
 if (!state || !draft) return <div className="future-page"><p>Cargando objetivos…</p></div>;

 const missing = [!state.garmin && 'Garmin Connect', !state.calendar && 'Google Calendar'].filter((name): name is string => !!name);
 const ready = missing.length === 0;
 const settings = goalSettingsSchema.safeParse({ ...draft, target: Number(target) });
 const changed = JSON.stringify(settings.success ? settings.data : null) !== JSON.stringify(state.settings);
 const patch = (part: Partial<GoalSettings>) => setDraft({ ...draft, ...part });
 async function act(kind: 'save' | 'toggle' | 'run', action: () => Promise<GoalState>, done?: string) {
  setBusy(kind);
  try { apply(await action()); if (done) toast.success(done); }
  catch (e) { toast.error((e as Error).message); }
  finally { setBusy(null); }
 }
 const hours = (key: 'weekdays' | 'weekend', label: string) => <div className="flex flex-wrap items-center gap-2 text-sm">
  <span className="w-36 shrink-0">{label}</span>
  <span className="flex items-center gap-2">
   <Input type="time" className="w-28" aria-label={`${label}: desde`} value={draft[key].from} onChange={e => patch({ [key]: { ...draft[key], from: e.target.value } })}/>
   <span className="text-muted-foreground">a</span>
   <Input type="time" className="w-28" aria-label={`${label}: hasta`} value={draft[key].to} onChange={e => patch({ [key]: { ...draft[key], to: e.target.value } })}/>
  </span>
 </div>;
 const result = state.lastRun;

 return <div className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
  <h1 className="text-2xl font-semibold">Objetivos</h1>
  <p className="mt-1 text-sm text-muted-foreground">Lo que te has propuesto y cómo vas, con tus propios datos.</p>
  <section className="mt-6 min-w-0 rounded-lg border border-border bg-card p-4" aria-labelledby="goal-weekly-title">
   <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div className="flex flex-wrap items-center gap-2 font-medium"><Activity size={17} className="text-primary"/><h2 id="goal-weekly-title">Entreno semanal</h2><span className={`rounded px-1.5 py-0.5 text-[10px] ${state.active ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>{state.active ? 'Activo' : 'Inactivo'}</span></div>
    <div className="flex flex-wrap gap-2">
     {state.active && <Button size="sm" disabled={!ready || !!busy} onClick={() => act('run', () => run())}>{busy === 'run' && <Loader2 className="animate-spin"/>}¿Cómo voy?</Button>}
     <Button size="sm" variant={state.active ? 'ghost' : 'default'} disabled={!!busy || (!state.active && !ready)} onClick={() => act('toggle', () => save({ data: { active: !state.active, settings: state.settings } }), state.active ? 'Objetivo desactivado' : 'Objetivo activado')}>{state.active ? 'Desactivar' : 'Activar'}</Button>
    </div>
   </div>
   {!result && <p className="mt-2 text-xs text-muted-foreground">Cuenta tus actividades de Garmin de lunes a domingo y busca en tu calendario cuándo puedes hacer las que faltan.</p>}
   {!ready && <div className={`mt-3 ${WARNING}`}>
    Este objetivo necesita Garmin Connect y Google Calendar conectados. {missing.length === 1 ? 'Falta' : 'Faltan'}: {missing.join(' y ')}. <Link to="/conexiones" className="font-medium underline underline-offset-2">Ir a Conexiones</Link>
   </div>}

   {result && <div className="mt-4" aria-live="polite">
    <Progress result={result}/>
    {result.calendarStale && <p className={`mt-3 ${WARNING}`}>No se ha podido actualizar Google Calendar: los huecos usan el calendario de {timeAgo(result.calendarSyncedAt, Date.parse(result.ranAt))}.</p>}
    <h3 className={`mt-5 ${HEADING}`}>Entrenos acumulados</h3>
    <Suspense fallback={<div className="answer-chart h-[240px]" aria-hidden="true"/>}><GoalChart days={result.days} target={result.target} today={result.today}/></Suspense>
    <h3 className={`mt-5 ${HEADING}`}>Huecos propuestos</h3>
    <Proposals key={result.ranAt} result={result}/>
    <p className="mt-4 text-xs text-muted-foreground">Calculado el {moment.format(new Date(result.ranAt))}. Actividades de Garmin sincronizadas {timeAgo(result.garminSyncedAt, Date.parse(result.ranAt))} y calendario {timeAgo(result.calendarSyncedAt, Date.parse(result.ranAt))}. Son propuestas: no se ha creado ningún evento.</p>
   </div>}
   {!result && state.active && <p className="mt-4 text-sm text-muted-foreground">Pulsa «¿Cómo voy?» para ver tu semana.</p>}

   <div className="mt-4 border-t border-border pt-3"><Button type="button" size="sm" variant="ghost" className="-ml-2" aria-expanded={editing} aria-controls="goal-weekly-settings" onClick={() => setEditing(!editing)}><ChevronDown className={`transition-transform ${editing ? 'rotate-180' : ''}`}/>Editar ajustes</Button></div>
   {editing && <form id="goal-weekly-settings" className="mt-2 space-y-4 rounded-md border border-border p-3" onSubmit={e => { e.preventDefault(); if (settings.success) void act('save', () => save({ data: { active: state.active, settings: settings.data } }), 'Ajustes guardados'); }}>
    <h3 className={HEADING}>Ajustes</h3>
    <label className="flex flex-wrap items-center gap-2 text-sm"><span className="w-36 shrink-0">Entrenos por semana</span><Input type="number" inputMode="numeric" min={1} max={21} className="w-20" value={target} onChange={e => setTarget(e.target.value)}/></label>
    <div>
     <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-36 shrink-0">Días de aviso</span>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Días de aviso">{WEEKDAY_SHORT.map((short, index) => { const on = draft.reminderDays.includes(index); return <Button key={short} type="button" size="sm" variant={on ? 'default' : 'outline'} className="size-8 p-0" aria-pressed={on} aria-label={WEEKDAY_NAMES[index]} title={WEEKDAY_NAMES[index]} onClick={() => patch({ reminderDays: (on ? draft.reminderDays.filter(day => day !== index) : [...draft.reminderDays, index]).sort((a, b) => a - b) })}>{short}</Button>; })}</div>
      <span className="text-muted-foreground">a las</span>
      <Input type="time" className="w-28" aria-label="Hora de aviso" value={draft.reminderTime} onChange={e => patch({ reminderTime: e.target.value })}/>
     </div>
     <p className="mt-1 text-xs text-muted-foreground">Los avisos todavía no se envían: por ahora solo se guarda cuándo los quieres.</p>
    </div>
    <div className="space-y-2">
     <div className="text-sm font-medium">Franja para entrenar</div>
     {hours('weekdays', 'De lunes a viernes')}
     {hours('weekend', 'Sábado y domingo')}
    </div>
    {!settings.success && <p className="text-xs text-destructive">Revisa los ajustes: entre 1 y 21 entrenos, y cada franja debe terminar después de empezar.</p>}
    <Button type="submit" size="sm" variant="outline" disabled={!settings.success || !changed || !!busy}>{busy === 'save' && <Loader2 className="animate-spin"/>}Guardar ajustes</Button>
   </form>}
  </section>
 </div>;
}
