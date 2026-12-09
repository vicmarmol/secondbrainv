import { lazy, Suspense, useState } from 'react';
import { Brain } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import type { GoalResult } from '@/lib/goals';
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

/** One goal run as it is shown everywhere (the goal card and the week's conversation): progress, chart and gaps. */
export function GoalResultView({ result }: { result: GoalResult }) {
 return <>
  <Progress result={result}/>
  {result.calendarStale && <p className={`mt-3 ${WARNING}`}>No se ha podido actualizar Google Calendar: los huecos usan el calendario de {timeAgo(result.calendarSyncedAt, Date.parse(result.ranAt))}.</p>}
  <h3 className={`mt-5 ${HEADING}`}>Entrenos acumulados</h3>
  <Suspense fallback={<div className="answer-chart h-[240px]" aria-hidden="true"/>}><GoalChart days={result.days} target={result.target} today={result.today}/></Suspense>
  <h3 className={`mt-5 ${HEADING}`}>Huecos propuestos</h3>
  <Proposals key={result.ranAt} result={result}/>
  <p className="mt-4 text-xs text-muted-foreground">Calculado el {moment.format(new Date(result.ranAt))}. Actividades de Garmin sincronizadas {timeAgo(result.garminSyncedAt, Date.parse(result.ranAt))} y calendario {timeAgo(result.calendarSyncedAt, Date.parse(result.ranAt))}. Son propuestas: no se ha creado ningún evento.</p>
 </>;
}

/** A goal run posted by Second Brain in the week's conversation. Nothing in it is written by a model. */
export function GoalMessage({ result }: { result: GoalResult }) {
 return <article className="assistant-message" aria-label="Entreno semanal"><div className="assistant-heading"><Brain size={19} className="text-primary"/>Second Brain</div><div className="mt-3 min-w-0"><GoalResultView result={result}/></div></article>;
}
