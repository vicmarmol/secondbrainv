import { lazy, Suspense, useState } from 'react';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { alertMessage, deltaLabel, formatNumber, type AlertResult, type TrainingAlert } from '@/lib/alerts';
import { WEEKDAY_NAMES, weekdayOf } from '@/lib/goals';
import { timeAgo } from '@/lib/relative-time';

const GoalChart = lazy(() => import('./goal-chart'));
const zone = { timeZone: 'Europe/Madrid' } as const;
const dayText = new Intl.DateTimeFormat('es-ES', { ...zone, weekday: 'long', day: 'numeric', month: 'long' });
const clock = new Intl.DateTimeFormat('es-ES', { ...zone, hour: '2-digit', minute: '2-digit', hour12: false });
const moment = new Intl.DateTimeFormat('es-ES', { ...zone, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false });
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const span = (slot: { start: string; end: string }) => `${clock.format(new Date(slot.start))}–${clock.format(new Date(slot.end))}`;
const HEADING = 'text-xs font-medium uppercase tracking-wide text-muted-foreground';
export const ALERT_WARNING = 'rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200';
const TONES = { ahead: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300', behind: 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200', same: 'bg-muted text-muted-foreground' };

/** Seven boxes, Monday to Sunday: what was done each day and, on the days left, what is proposed (sessions) or needed (steps). */
function WeekStrip({ result }: { result: AlertResult }) {
 return <ol className="week-strip" aria-label="La semana, de lunes a domingo">{result.days.map((day, index) => {
  const slots = result.metric === 'entrenos' ? result.proposals.filter(slot => weekdayOf(slot.day) === index) : [];
  const needed = result.metric === 'pasos' && !result.onPace && index > result.today;
  const shown = index <= result.today;
  return <li key={day.label} data-today={index === result.today} aria-label={WEEKDAY_NAMES[index]}>
   <span className="week-strip-day">{day.label}</span>
   {result.metric === 'entrenos'
    ? <>{day.current > 0 && <span className="week-strip-done" title={`${day.current} ${day.current === 1 ? 'entreno hecho' : 'entrenos hechos'}`}><Check size={12} aria-hidden="true"/>{day.current}</span>}
     {slots.map(slot => <span key={slot.start} className="week-strip-slot" title={`Hueco propuesto: ${span(slot)}`}>{clock.format(new Date(slot.start))}</span>)}
     {day.current === 0 && slots.length === 0 && <span className="week-strip-empty" aria-label="Sin entrenos">–</span>}</>
    : shown ? <span className="week-strip-steps" title={`${formatNumber(day.current)} pasos`}>{formatNumber(day.current)}</span>
     : needed ? <span className="week-strip-slot" title={`Media diaria necesaria: ${formatNumber(result.perDay)} pasos`}>{formatNumber(result.perDay)}</span>
     : <span className="week-strip-empty" aria-hidden="true">–</span>}
  </li>;
 })}</ol>;
}

/** The proposed gaps, each with a box ticked by default; two on the same day sit under that day. Nothing is created yet. */
function Gaps({ result }: { result: TrainingAlert }) {
 const [off, setOff] = useState<string[]>([]);
 const days = [...new Set(result.proposals.map(slot => slot.day))].map(day => result.proposals.filter(slot => slot.day === day));
 const row = (slot: TrainingAlert['proposals'][number], label: string, name: string) => <label key={slot.start} className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-muted/60">
  <Checkbox aria-label={name} checked={!off.includes(slot.start)} onCheckedChange={on => setOff(on === true ? off.filter(start => start !== slot.start) : [...off, slot.start])}/>
  <span className="min-w-0 flex-1">{label}</span>
  {label !== span(slot) && <span className="shrink-0 tabular-nums text-muted-foreground">{span(slot)}</span>}
 </label>;
 return <>
  {result.proposals.length > 0
   ? <><h4 className={`mt-4 ${HEADING}`}>Huecos propuestos</h4><ul className="mt-2 space-y-1">{days.map(slots => { const first = slots[0]; if (!first) return null; const day = capital(dayText.format(new Date(first.start)));
     return <li key={first.day}>{slots.length === 1 ? row(first, day, `${day}, ${span(first)}`) : <div role="group" aria-label={day}><p className="px-2 pt-1 text-sm font-medium">{day}</p><div className="ml-2 border-l border-border pl-2">{slots.map(slot => row(slot, span(slot), `${day}, ${span(slot)}`))}</div></div>}</li>; })}</ul></>
   : <p className="mt-2 text-sm text-muted-foreground">No hay ningún hueco de una hora dentro de tus franjas de aquí al domingo.</p>}
  {result.unplaced > 0 && <p className={`mt-3 font-medium ${ALERT_WARNING}`}>{result.unplaced === 1 ? '1 entreno no cabe esta semana' : `${result.unplaced} entrenos no caben esta semana`}</p>}
  <div className="mt-3 flex flex-wrap items-center gap-3"><Button size="sm" disabled>Añadir al calendario</Button><span className="text-xs text-muted-foreground">Próximamente</span></div>
 </>;
}

/** One received alert, visual before text: header, cumulative chart, the week in seven boxes, the short message and its footer. No figure comes from a model. */
export function AlertCard({ createdAt, result, fresh = false }: { createdAt: string; result: AlertResult; fresh?: boolean }) {
 const delta = deltaLabel(result), unit = result.metric, at = Date.parse(result.ranAt);
 return <article className="alert-card" aria-label={`Aviso: ${result.title}`}>
  <header>
   <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">{fresh && <span className="alert-new" role="img" aria-label="Sin leer"/>}<time dateTime={createdAt}>{capital(moment.format(new Date(createdAt)))}</time><span aria-hidden="true">·</span><span className="font-medium text-foreground">{result.title}</span></p>
   <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
    <p className="flex items-baseline gap-2"><span className="text-4xl font-semibold tabular-nums leading-none" data-testid="alert-progress">{formatNumber(result.done)} <span className="text-muted-foreground">/ {formatNumber(result.target)}</span></span><span className="text-sm text-muted-foreground">{unit}</span></p>
    <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className={`rounded-full px-2 py-0.5 text-sm font-semibold tabular-nums ${TONES[delta.tone]}`} data-testid="alert-delta">{delta.text}</span>frente a la semana pasada a estas alturas</p>
   </div>
   <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Progreso de la semana" aria-valuemin={0} aria-valuemax={result.target} aria-valuenow={Math.min(result.done, result.target)}>
    <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, result.done / result.target * 100)}%` }}/>
   </div>
  </header>
  <div className="mt-4"><Suspense fallback={<div className="answer-chart h-[246px]" aria-hidden="true"/>}><GoalChart days={result.days} target={result.target} today={result.today} unit={unit}/></Suspense></div>
  <WeekStrip result={result}/>
  <p className={`mt-4 text-sm font-semibold ${result.onPace ? 'text-emerald-700 dark:text-emerald-400' : ''}`} data-testid="alert-message">{alertMessage(result)}</p>
  {result.metric === 'entrenos' && result.calendarStale && <p className={`mt-3 ${ALERT_WARNING}`}>No se ha podido actualizar Google Calendar: los huecos usan el calendario de {timeAgo(result.calendarSyncedAt, at)}.</p>}
  {result.metric === 'entrenos' && !result.onPace && <Gaps result={result}/>}
  <footer className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">{result.metric === 'entrenos'
   ? `Actividades de Garmin sincronizadas ${timeAgo(result.garminSyncedAt, at)} · calendario ${timeAgo(result.calendarSyncedAt, at)}`
   : `Pasos de Garmin sincronizados ${timeAgo(result.garminSyncedAt, at)}`}</footer>
 </article>;
}
