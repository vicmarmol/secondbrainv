import { z } from 'zod';
import { TIME_ZONE, madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { alertResultSchema, expectedByToday, formatNumber, ruleInputSchema, type AlertResult, type Metric, type RuleInput } from './alerts';
import { isOpen, type ChatAction } from './chat-action';
import { madridInstant } from './chat-free';
import type { ChatVisual } from './chat-visual';
import { MAX_DRAFT_EVENTS } from './event-draft';
import { WALK_MINUTES, WEEKDAY_NAMES, weekStart, weekdayOf, type SessionRequest } from './goals';

/**
 * An alert is a message of Second Brain in the conversation of its rule, shown with the chat's own components. The
 * text, chart and every reply are built from figures worked out in code: a model may only word the opening lines and
 * say what a reply asks for, and what it writes is checked here before it is used.
 */

const slot = z.object({ start: z.string(), end: z.string() });
/** What the conversation knows after each message of Second Brain; the newest one is the state replies act on. */
export const alertStateSchema = z.object({
 result: alertResultSchema,
 /** Monday of the week the result belongs to. */
 week: z.string(),
 /** Target changed for this week only; the rule keeps its own. */
 weekTarget: z.number().nullable(),
 /** Days and hours of this week the user said they cannot train. */
 skipDays: z.array(z.string()), blocked: z.array(slot),
 /** The question Second Brain is waiting an answer to. */
 pending: z.enum(['calendar', 'target']).nullable(), pendingTarget: z.number().nullable(),
});
export type AlertState = z.infer<typeof alertStateSchema>;
export function readAlertState(metadata: unknown): AlertState | null {
 const parsed = alertStateSchema.safeParse((metadata as { alert?: unknown } | null)?.alert);
 return parsed.success ? parsed.data : null;
}

const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items.at(-1)}` : items[0] ?? '';
const unitOf = (metric: Metric) => metric;
export const amount = (metric: Metric, value: number) => metric === 'pasos' ? `${formatNumber(value)} pasos` : `${value} ${value === 1 ? 'entreno' : 'entrenos'}`;
const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const slotDay = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
const slotClock = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const slotTime = (instant: string) => slotClock.format(new Date(instant));
export const slotLine = (item: { start: string; end: string }) => `${slotDay.format(new Date(item.start))}, ${slotTime(item.start)}–${slotTime(item.end)}`;

/** The cumulative week as the chat's line chart: this week up to today, last week, and the even pace of the target. */
export function alertVisual(result: AlertResult): ChatVisual {
 const steps = result.metric === 'pasos', unit = unitOf(result.metric);
 const monday = weekStart(madridDate(new Date(result.ranAt)));
 let current = 0, previous = 0;
 const rows = result.days.map((day, index) => {
  current += day.current; previous += day.previous;
  return { label: day.label, current: index <= result.today ? current : null, previous, pace: steps ? Math.round(result.target * (index + 1) / 7) : Math.round(result.target * (index + 1) / 7 * 10) / 10 };
 });
 return {
  kind: 'line', title: `${steps ? 'Pasos acumulados' : 'Entrenos acumulados'} esta semana`,
  period: `semana del ${longDay.format(new Date(`${monday}T12:00:00Z`))} al ${longDay.format(new Date(`${addDays(monday, 6)}T12:00:00Z`))}`,
  synced: result.garminSyncedAt, ...(result.garminStale ? { syncFailed: true } : {}), zoneNote: false, unit, axis: 'Día de la semana', ...(result.days[result.today] ? { today: result.days[result.today]?.label ?? '' } : {}),
  points: rows.map(row => ({ label: row.label, value: row.current, text: row.current === null ? 'Todavía sin datos' : amount(result.metric, row.current) })),
  series: [
   { name: 'Esta semana', dashed: false, values: rows.map(row => row.current) },
   { name: 'Semana pasada', dashed: false, values: rows.map(row => row.previous) },
   { name: 'Ritmo del objetivo', dashed: true, values: rows.map(row => row.pace) },
  ],
  columns: [], rows: [], more: 0, ...(steps ? { health: true } : {}),
 };
}

const compared = (result: AlertResult) => { const gap = result.done - result.previousByNow; return gap === 0 ? 'vas igual' : `vas ${amount(result.metric, Math.abs(gap)).replace(/ (entrenos?|pasos)$/, '')} por ${gap > 0 ? 'delante' : 'detrás'}`; };
/** How far behind the pace expected today the week is, in sessions or steps; 0 when on pace. */
export const behindBy = (result: AlertResult) => Math.max(0, expectedByToday(result.target, result.today) - result.done);
/** The bold first line of every check, always worked out here: «Vas por detrás, 1 de 3», «Vas a ritmo, 4 de 6». */
export function headline(result: AlertResult): string {
 const progress = `${formatNumber(result.done)} de ${formatNumber(result.target)}`;
 if (result.done >= result.target) return `Objetivo cumplido, ${progress}`;
 return `${result.onPace ? 'Vas a ritmo' : 'Vas por detrás'}, ${progress}`;
}
/** The figures a model may use to word the lines under the headline, already written the way they must appear. */
export function alertFacts(result: AlertResult) {
 return {
  titular_ya_mostrado: headline(result), dias_que_quedan_contando_hoy: String(7 - result.today), unidad: unitOf(result.metric),
  llevas: formatNumber(result.done), objetivo_de_la_semana: formatNumber(result.target), te_faltan: formatNumber(result.remaining),
  semana_pasada_a_estas_alturas: formatNumber(result.previousByNow), frente_a_la_semana_pasada: compared(result),
  estado: result.done >= result.target ? 'objetivo cumplido' : result.onPace ? 'a ritmo' : 'por detrás',
 };
}
/** The lines under the headline when no model wrote them, or when what it wrote cannot be used. */
export function templateIntro(result: AlertResult): string {
 const last = `La semana pasada a estas alturas llevabas ${formatNumber(result.previousByNow)}`;
 if (result.done >= result.target) return `Semana hecha antes de tiempo. ${last}: ${compared(result)}.`;
 const progress = `Llevas ${formatNumber(result.done)} de ${formatNumber(result.target)} ${unitOf(result.metric)}`;
 return result.onPace ? `${progress} y ${compared(result)} respecto a la semana pasada a estas alturas. ¡Sigue así!` : `${progress}. ${last}. Todavía estás a tiempo de recuperarlo.`;
}

const NUMBER_WORDS: Record<string, number> = { cero: 0, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, cien: 100, mil: 1000 };
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/**
 * Whether the lines a model wrote under the headline can be shown: one or two short sentences that do not open by
 * saying what day it is, no questions, lists, percentages or fractions, and no figure (in digits or words) other than the ones worked out for this alert.
 */
export function introIsFaithful(text: string, result: AlertResult): boolean {
 const clean = text.trim();
 if (clean.length < 20 || clean.length > 320 || /[?¿%*]/.test(clean) || /\n\s*[-•\d]/.test(clean)) return false;
 if (/^(hoy es|ya es|es) (lunes|martes|miercoles|jueves|viernes|sabado|domingo)|^hoy es\b/.test(plain(clean))) return false;
 const sentences = plain(clean).split(/[.!…;:]+(?:\s|$)/).filter(part => part.trim());
 if (sentences.length > 4) return false;
 // It cannot contradict the state worked out in code; «por detrás/delante» is fine only when comparing with last week.
 const against = result.onPace ? /por detras|recuper|ponerte al dia|retras|apretar|vas tarde/ : /a ritmo|buen ritmo|sigue asi|vas bien|bien encaminad|por delante|objetivo cumplido|enhorabuena/;
 if (sentences.some(part => against.test(part) && !(/por (detras|delante)/.test(part) && /semana pasada/.test(part) && !against.test(part.replace(/por (detras|delante)/g, ''))))) return false;
 const allowed = new Set([result.done, result.target, result.remaining, result.previousByNow, Math.abs(result.done - result.previousByNow), 7 - result.today, behindBy(result)]);
 for (const match of clean.matchAll(/\d+(?:\.\d{3})*(,\d+)?/g)) if (match[1] || !allowed.has(Number(match[0].replace(/\./g, '')))) return false;
 const words = plain(clean).split(/[^a-z]+/);
 if (words.some(word => ['mitad', 'doble', 'triple', 'tercio', 'cuarto', 'media', 'medio'].includes(word))) return false;
 return words.every(word => NUMBER_WORDS[word] === undefined || allowed.has(NUMBER_WORDS[word]));
}

/** The gaps of a behind week that go into its event draft: the proposed sessions, or the one walk of a steps rule. */
export const proposalsOf = (result: AlertResult): { start: string; end: string }[] => result.metric === 'entrenos' ? result.proposals : result.walk ? [result.walk] : [];
/** Title of the events drafted from an alert, so they are recognisable in the calendar. */
export const draftTitle = (metric: Metric) => metric === 'entrenos' ? 'Entreno · Second Brain' : 'Paseo · Second Brain';
/**
 * What follows the model's lines in a check, always written here: nothing when on pace; for steps the daily average
 * still needed; and why there is no draft when no gap was found. The gaps themselves are never text: they are the
 * event draft shown inside the same message.
 */
export function alertNotes(result: AlertResult): string {
 if (result.onPace) return '';
 const stale = result.calendarStale ? 'No he podido actualizar tu calendario ahora mismo: los huecos salen de la última sincronización.' : '';
 if (result.metric === 'pasos') {
  const need = result.daysLeft === 1 ? `Te faltan ${formatNumber(result.remaining)} pasos y la semana acaba hoy.` : `Te faltan ${formatNumber(result.remaining)} pasos: unos ${formatNumber(result.perDay)} al día hasta el domingo.`;
  return [need, result.walk ? stale : ''].filter(Boolean).join('\n\n');
 }
 return [result.proposals.length ? '' : 'No he encontrado huecos libres dentro de tus franjas de aquí al domingo.', stale].filter(Boolean).join('\n\n');
}
/** One check, one message: the headline in bold, the model's one or two lines and the notes. */
export const alertText = (intro: string, result: AlertResult) => [`**${headline(result)}**`, intro.trim(), alertNotes(result)].filter(Boolean).join('\n\n');
/** The line over the draft prepared with a behind check. */
export function draftLabel(result: AlertResult): string {
 const count = proposalsOf(result).length;
 return result.metric === 'pasos' ? `Te he buscado un hueco para un paseo de ${WALK_MINUTES} min` : count === 1 ? 'Te he buscado 1 hueco' : `Te he buscado ${count} huecos`;
}
/** The small line under that draft: sessions still missing that found no gap this week. */
export const unplacedNote = (result: AlertResult) => result.metric === 'entrenos' && result.unplaced > 0 ? result.unplaced === 1 ? '1 entreno no cabe' : `${result.unplaced} entrenos no caben` : '';
const slotWeekday = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, weekday: 'long' });
const shortSlot = (item: { start: string }) => `${slotWeekday.format(new Date(item.start))} a las ${slotTime(item.start).replace(/^0/, '')}`;
/** The short message of a draft that replaces another: «Cambiado: domingo a las 12:00». */
export function changeText(before: { start: string }[], after: { start: string }[]): string {
 if (!after.length) return 'No he encontrado otro hueco libre dentro de tus franjas.';
 const added = after.filter(item => !before.some(other => other.start === item.start)), removed = before.filter(item => !after.some(other => other.start === item.start));
 return added.length ? `Cambiado: ${list(added.map(shortSlot))}` : removed.length ? `Quitado: ${list(removed.map(shortSlot))}` : 'Los huecos siguen igual.';
}
/** The one draft that lists every proposed gap; nothing reaches the calendar until it is confirmed. */
export function eventsDraft(metric: Metric, proposals: { start: string; end: string }[], calendars: { id: string; label: string }[]): ChatAction | null {
 const events = proposals.slice(0, MAX_DRAFT_EVENTS).map(item => ({ date: madridDate(new Date(item.start)), start: slotTime(item.start), end: slotTime(item.end) }));
 const first = events[0];
 if (!first) return null;
 return { type: 'event', status: 'pending', draft: {
  title: draftTitle(metric), date: first.date, endDate: first.date, allDay: false, start: first.start, end: first.end, endProposed: false, timeMissing: false, part: null,
  location: null, description: null, people: [], calendars, calendarId: calendars.length === 1 ? calendars[0]?.id ?? null : null, events,
 } };
}
/** A draft whose days all fall before the week starting on `week`: it can no longer be confirmed. */
export function draftExpired(action: ChatAction, week: string): boolean {
 if (action.type !== 'event') return false;
 const days = action.draft.events?.map(event => event.date) ?? (action.draft.date ? [action.draft.date] : []);
 return days.length > 0 && days.every(day => day < week);
}
/** A draft is waiting with the check: a plain «sí» then means the calendar. */
export const asksCalendar = (result: AlertResult) => !result.onPace && proposalsOf(result).length > 0;

const clock = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
/**
 * The hours of the week starting on `week` that sit in event drafts still waiting to be confirmed: a walk is never
 * proposed over drafted sessions, nor a session over a drafted walk. Drafts of other weeks, all-day or decided ones do not count.
 */
export function draftHours(actions: (ChatAction | null)[], week: string): { start: string; end: string }[] {
 const sunday = addDays(week, 6);
 return actions.flatMap(action => {
  if (!action || action.type !== 'event' || !isOpen(action)) return [];
  const { draft } = action;
  const events = draft.events ?? (draft.date && draft.start && draft.end && !draft.allDay ? [{ date: draft.date, start: draft.start, end: draft.end }] : []);
  return events.filter(event => event.date >= week && event.date <= sunday && clock(event.end) > clock(event.start))
   .map(event => ({ start: new Date(madridInstant(event.date, clock(event.start))).toISOString(), end: new Date(madridInstant(event.date, clock(event.end))).toISOString() }));
 });
}
export const overlapsAny = (item: { start: string; end: string }, taken: { start: string; end: string }[]) => taken.some(other => Date.parse(other.start) < Date.parse(item.end) && Date.parse(other.end) > Date.parse(item.start));

/** What a model read in the user's reply; the code decides what is done with it. */
const ruleChangeSchema = z.object({ target: z.number(), days: z.array(z.number()), time: z.string(), weekdaysFrom: z.string(), weekdaysTo: z.string(), weekendFrom: z.string(), weekendTo: z.string() });
export type RuleChange = z.infer<typeof ruleChangeSchema>;
export const NO_RULE_CHANGE: RuleChange = { target: 0, days: [], time: '', weekdaysFrom: '', weekdaysTo: '', weekendFrom: '', weekendTo: '' };
/** A day the user asked a session for: `offset` days from today (0 today, 1 tomorrow…) or a named `weekday` (0 = Monday); the other is -1. */
const askedDay = z.object({ offset: z.number(), weekday: z.number(), time: z.string() });
export const replyIntentSchema = z.object({ intent: z.enum(['anadir', 'cambiar', 'objetivo', 'regla', 'aclarar', 'si', 'no', 'otra']), days: z.array(z.number()), slots: z.array(z.number()), target: z.number(), rule: ruleChangeSchema, count: z.number(), asked: z.array(askedDay) });
/** Sessions asked for in one reply, at most. */
export const MAX_REQUESTED = 7;
/**
 * The sessions a reply asks for, as dates in Spain: each day named (relative or by weekday, the next one from today)
 * and, up to the number said, further ones without a day. Empty when the reply names neither days nor a number.
 */
export function requestsOf(reply: Pick<ReplyIntent, 'count' | 'asked'>, today: string): SessionRequest[] {
 const dated = reply.asked.flatMap(item => {
  const ahead = Number.isInteger(item.offset) && item.offset >= 0 ? item.offset : Number.isInteger(item.weekday) && item.weekday >= 0 && item.weekday <= 6 ? (item.weekday - weekdayOf(today) + 7) % 7 : null;
  return ahead === null ? [] : [{ date: addDays(today, ahead), time: clockOk(item.time) ? item.time : null }];
 });
 const extra = Math.max(0, Math.round(reply.count) - dated.length);
 return [...dated, ...Array.from({ length: extra }, () => ({ date: null, time: null }))].slice(0, MAX_REQUESTED);
}
export type ReplyIntent = z.infer<typeof replyIntentSchema>;
export type ReplyStep =
 | { kind: 'drafts' }
 | { kind: 'change'; skipDays: string[]; blocked: { start: string; end: string }[]; note: string }
 | { kind: 'askTarget'; target: number }
 | { kind: 'setTarget'; target: number }
 | { kind: 'rule'; rule: RuleInput }
 | { kind: 'request'; requests: SessionRequest[] }
 | { kind: 'text'; text: string };

export const onlyHere = (metric: Metric) => `Aquí solo puedo ${metric === 'entrenos' ? 'añadir los entrenos a tu calendario, cambiar o quitar huecos,' : 'bloquear un paseo en tu calendario,'} ajustar el objetivo solo para esta semana o cambiar el aviso. Para cualquier otra cosa, pregúntame en el [Chat](/chat).`;
/** Asked instead of «Aquí solo puedo…» when a reply is about this alert but cannot be acted on as written. */
export const clarifyQuestion = (metric: Metric) => metric === 'entrenos' ? '¿Qué días te vienen bien para entrenar? Dime también cuántos entrenos quieres añadir.' : '¿Qué día te viene bien para el paseo?';
function clockOk(value: string) { return /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
/** The rule with what the user asked to change applied; null when the result would not be a valid rule. Nothing is saved here. */
export function changedRule(rule: RuleInput, change: RuleChange): RuleInput | null {
 const days = [...new Set(change.days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6))].sort((a, b) => a - b);
 const base = { ...(change.target > 0 ? { target: Math.round(change.target) } : {}), ...(days.length ? { reminderDays: days } : {}), ...(clockOk(change.time) ? { reminderTime: change.time } : {}) };
 const settings = rule.metric !== 'entrenos' ? { ...rule.settings, ...base } : { ...rule.settings, ...base,
  weekdays: { from: clockOk(change.weekdaysFrom) ? change.weekdaysFrom : rule.settings.weekdays.from, to: clockOk(change.weekdaysTo) ? change.weekdaysTo : rule.settings.weekdays.to },
  weekend: { from: clockOk(change.weekendFrom) ? change.weekendFrom : rule.settings.weekend.from, to: clockOk(change.weekendTo) ? change.weekendTo : rule.settings.weekend.to } };
 const next = ruleInputSchema.safeParse({ metric: rule.metric, settings });
 return next.success ? next.data : null;
}
/** What can be done by replying, shown under the text box of the conversation. */
export const replyHelp = (metric: Metric) => `${metric === 'entrenos' ? 'Puedes añadir los entrenos a tu calendario, cambiar huecos o ajustar el objetivo de esta semana' : 'Puedes bloquear un paseo en tu calendario o ajustar el objetivo de esta semana'}. Nada se crea sin que lo confirmes.`;
export const OLD_WEEK = 'Esa comprobación es de una semana anterior. Pulsa «Comprobar ahora» para ver cómo vas esta semana.';
const TARGET_LIMITS: Record<Metric, [number, number]> = { entrenos: [1, 21], pasos: [1000, 700_000] };

/**
 * The only things a reply can do in an alert conversation: (a) draft the proposed sessions (or the walk of a steps
 * rule) as one Calendar event draft, (b) change or drop gaps, (c) change the target for this week only, after a yes,
 * (d) propose a change to the alert itself, saved only from its configuration card, (e) ask for sessions on given days
 * or a number of them, with no earlier proposal. Something about the alert that cannot be acted on gets a concrete
 * question; only what has nothing to do with it is sent to the chat.
 */
export function replyStep(state: AlertState, reply: ReplyIntent, currentWeek: string, rule?: RuleInput, today = addDays(currentWeek, state.result.today)): ReplyStep {
 const { result } = state, metric = result.metric;
 const intent = reply.intent === 'si' ? state.pending === 'target' && state.pendingTarget !== null ? 'confirmar' : state.pending === 'calendar' ? 'anadir' : 'otra' : reply.intent;
 if (intent === 'otra') return { kind: 'text', text: onlyHere(metric) };
 if (intent === 'aclarar') return { kind: 'text', text: clarifyQuestion(metric) };
 if (intent === 'no') return { kind: 'text', text: 'De acuerdo, lo dejo como está.' };
 if (intent === 'regla') {
  if (!rule) return { kind: 'text', text: onlyHere(metric) };
  const next = changedRule(rule, reply.rule);
  if (!next) return { kind: 'text', text: metric === 'entrenos' ? 'No puedo dejar el aviso así: tiene que ser entre 1 y 21 entrenos por semana, con franjas que terminen después de empezar.' : 'No puedo dejar el aviso así: tiene que ser entre 1.000 y 700.000 pasos por semana.' };
  return JSON.stringify(next) === JSON.stringify(rule) ? { kind: 'text', text: `Dime qué quieres cambiar del aviso: el objetivo, los días o la hora de aviso${metric === 'entrenos' ? ', o las franjas para entrenar' : ''}.` } : { kind: 'rule', rule: next };
 }
 // Asking for sessions needs no earlier proposal: the days and the number said are enough.
 const requests = intent === 'anadir' ? requestsOf(reply, today) : [];
 if (requests.length) return { kind: 'request', requests: metric === 'pasos' ? requests.slice(0, Math.max(1, reply.asked.length)) : requests };
 if (state.week !== currentWeek) return { kind: 'text', text: OLD_WEEK };
 if (intent === 'confirmar') return { kind: 'setTarget', target: state.pendingTarget ?? result.target };
 if (intent === 'objetivo') {
  const [min, max] = TARGET_LIMITS[metric], target = Math.round(reply.target);
  if (!(target >= min && target <= max)) return { kind: 'text', text: `Dime el objetivo de esta semana con una cifra entre ${formatNumber(min)} y ${formatNumber(max)} ${metric}.` };
  return target === result.target ? { kind: 'text', text: `El objetivo de esta semana ya es de ${amount(metric, target)}.` } : { kind: 'askTarget', target };
 }
 const proposals = proposalsOf(result), steps = metric === 'pasos';
 if (intent === 'anadir') return proposals.length ? { kind: 'drafts' } : { kind: 'text', text: steps ? `Ahora mismo no hay ningún paseo propuesto${result.onPace ? '' : `: no he encontrado un hueco libre de ${WALK_MINUTES} min hoy ni mañana`}.` : 'Ahora mismo no hay huecos propuestos que añadir a tu calendario.' };
 const days = [...new Set(reply.days.filter(day => Number.isInteger(day) && day >= result.today && day <= 6))].sort((a, b) => a - b);
 const slots = [...new Set(reply.slots)].flatMap(index => { const item = proposals[index]; return item ? [{ start: item.start, end: item.end }] : []; });
 if (steps && !proposals.length) return { kind: 'text', text: 'Ahora mismo no hay ningún paseo propuesto que cambiar.' };
 if (!days.length && !slots.length) return { kind: 'text', text: steps ? 'Dime qué día o qué hora no te va bien para el paseo y busco otro hueco.' : 'Dime qué día o qué hueco de esta semana no te va bien y busco otro.' };
 const note = days.length ? `Entendido, sin ${days.length === 1 ? 'el' : 'los'} ${list(days.map(day => WEEKDAY_NAMES[day] ?? ''))}.` : 'Entendido, busco otra hora.';
 return { kind: 'change', skipDays: [...new Set([...state.skipDays, ...days.map(day => addDays(state.week, day))])], blocked: [...state.blocked, ...slots], note };
}

const OTHER_PERIOD = /\b(ayer|anteayer|hoy|manana|mes|meses|ano|anos|trimestre|semanas|semana pasada|semana anterior|ultima semana|ultimos|ultimas|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre|20\d\d)\b/;
const PROGRESS = /\b(como voy|que tal voy|voy bien|llevo|me quedan|me faltan|objetivo)\b/;
/**
 * The metric of a chat question about this week's training sessions or steps, the only questions that get the line
 * pointing to «Avisos» under their answer; null for anything else (other periods, other data).
 */
export function weekQuestionMetric(question: string): Metric | null {
 const text = plain(question).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
 const metric: Metric | null = /\bpasos\b/.test(text) ? 'pasos' : /\bentren/.test(text) ? 'entrenos' : null;
 if (!metric || OTHER_PERIOD.test(text)) return null;
 return /\b(esta|la) semana\b/.test(text) || PROGRESS.test(text) ? metric : null;
}
/** The short line added under such an answer: where the alert of that goal is, or where to create one. */
export const alertHintLine = (conversationId: string | null, hasRule: boolean) => conversationId ? `[Tienes un aviso para este objetivo](/avisos?aviso=${conversationId})`
 : hasRule ? '[Tienes un aviso para este objetivo](/avisos)' : '¿Quieres que te avise de cómo vas? [Crea un aviso en Avisos](/avisos?nuevo=1)';

/**
 * The line of a conversation in Recibidos: the last thing Second Brain wrote in words (never a draft, what became of
 * it, or the user's reply), cut to its first paragraph and without Markdown marks.
 */
export function lastSaid(messages: { role: string; content: string; action?: unknown }[]): string {
 const message = [...messages].reverse().find(item => item.role === 'assistant' && !item.action && item.content.trim());
 return (message?.content ?? '').trim().split('\n')[0]?.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_#>`]/g, '').trim() ?? '';
}

/** The configuration card of an alert in its conversation: proposed when it is created or changed, saved only from its buttons. */
export const ruleDraftSchema = z.object({ rule: ruleInputSchema, status: z.enum(['pending', 'created', 'saved', 'replaced']) });
export type RuleDraftState = z.infer<typeof ruleDraftSchema>;
export function readRuleDraft(metadata: unknown): RuleDraftState | null {
 const parsed = ruleDraftSchema.safeParse((metadata as { ruleDraft?: unknown } | null)?.ruleDraft);
 return parsed.success ? parsed.data : null;
}

const weekDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
/** «Semana del 30 nov». */
export const weekLabel = (week: string) => `Semana del ${weekDay.format(new Date(`${week}T12:00:00Z`)).replace('.', '')}`;
/**
 * The conversation split by Monday–Sunday weeks, oldest first. Each week carries the result of its last check
 * («5 de 6») for the one line a finished week folds into; a message without a date belongs to the current week.
 */
export function threadWeeks<T extends { createdAt?: string | undefined; alert?: AlertState | undefined }>(messages: T[], currentWeek: string): { week: string; current: boolean; result: string; messages: T[] }[] {
 const weeks: { week: string; current: boolean; result: string; messages: T[] }[] = [];
 for (const message of messages) {
  const week = message.createdAt ? weekStart(madridDate(new Date(message.createdAt))) : currentWeek;
  let group = weeks.at(-1);
  if (!group || group.week !== week) { group = { week, current: week >= currentWeek, result: '', messages: [] }; weeks.push(group); }
  group.messages.push(message);
  if (message.alert && message.alert.week === week) group.result = `${formatNumber(message.alert.result.done)} de ${formatNumber(message.alert.result.target)}`;
 }
 return weeks;
}
