import { z } from 'zod';
import { TIME_ZONE, madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { alertResultSchema, formatNumber, type AlertResult, type Metric } from './alerts';
import { isOpen, type ChatAction } from './chat-action';
import { madridInstant } from './chat-free';
import type { ChatVisual } from './chat-visual';
import { WALK_MINUTES, WEEKDAY_NAMES, weekStart } from './goals';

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
  synced: result.garminSyncedAt, ...(result.garminStale ? { syncFailed: true } : {}), zoneNote: false, unit, axis: 'Día de la semana',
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
/** The figures a model may use to word the opening lines, already written the way they must appear. */
export function alertFacts(result: AlertResult) {
 return {
  dia_de_hoy: WEEKDAY_NAMES[result.today] ?? '', dias_que_quedan_contando_hoy: String(7 - result.today), unidad: unitOf(result.metric),
  llevas: formatNumber(result.done), objetivo_de_la_semana: formatNumber(result.target), te_faltan: formatNumber(result.remaining),
  semana_pasada_a_estas_alturas: formatNumber(result.previousByNow), frente_a_la_semana_pasada: compared(result),
  estado: result.done >= result.target ? 'objetivo cumplido' : result.onPace ? 'a ritmo' : 'por detrás',
 };
}
/** The opening lines when no model wrote them, or when what it wrote cannot be used. */
export function templateIntro(result: AlertResult): string {
 const day = WEEKDAY_NAMES[result.today] ?? 'hoy', unit = unitOf(result.metric);
 const progress = `llevas ${formatNumber(result.done)} de ${formatNumber(result.target)} ${unit}`;
 const last = `La semana pasada a estas alturas llevabas ${formatNumber(result.previousByNow)}: ${compared(result)}.`;
 if (result.done >= result.target) return `¡Objetivo de la semana cumplido! Es ${day} y ${progress}. ${last}`;
 return result.onPace ? `Es ${day} y ${progress}: vas a ritmo. ${last} ¡Sigue así!` : `Es ${day} y ${progress}: vas algo por detrás. ${last} Todavía estás a tiempo de recuperarlo.`;
}

const NUMBER_WORDS: Record<string, number> = { cero: 0, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, veinte: 20, cien: 100, mil: 1000 };
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/**
 * Whether opening lines written by a model can be shown: short, no questions, lists, percentages or fractions, and no
 * figure (in digits or words) other than the ones worked out for this alert.
 */
export function introIsFaithful(text: string, result: AlertResult): boolean {
 const clean = text.trim();
 if (clean.length < 20 || clean.length > 600 || /[?¿%]/.test(clean) || /\n\s*[-*•\d]/.test(clean)) return false;
 const allowed = new Set([result.done, result.target, result.remaining, result.previousByNow, Math.abs(result.done - result.previousByNow), 7 - result.today]);
 for (const match of clean.matchAll(/\d+(?:\.\d{3})*(,\d+)?/g)) if (match[1] || !allowed.has(Number(match[0].replace(/\./g, '')))) return false;
 const words = plain(clean).split(/[^a-z]+/);
 if (words.some(word => ['mitad', 'doble', 'triple', 'tercio', 'cuarto', 'media', 'medio'].includes(word))) return false;
 return words.every(word => NUMBER_WORDS[word] === undefined || allowed.has(NUMBER_WORDS[word]));
}

export const CALENDAR_QUESTION = '¿Los añado a tu calendario?';
export const WALK_QUESTION = `¿Te bloqueo un paseo de ${WALK_MINUTES} min hoy o mañana?`;
/** The gaps a «sí» would turn into the event draft: the proposed sessions, or the one walk of a steps rule. */
export const proposalsOf = (result: AlertResult): { start: string; end: string }[] => result.metric === 'entrenos' ? result.proposals : result.walk ? [result.walk] : [];
/** Title of the events drafted from an alert, so they are recognisable in the calendar. */
export const draftTitle = (metric: Metric) => metric === 'entrenos' ? 'Entreno · Second Brain' : 'Paseo · Second Brain';
/**
 * What follows the opening lines, always written here: nothing when on pace; for sessions the proposed gaps and the
 * question; for steps the daily average and, when a free gap was found, the walk and its question as the last line.
 */
export function alertBody(result: AlertResult): string {
 if (result.onPace) return '';
 const stale = result.calendarStale ? 'No he podido actualizar tu calendario ahora mismo: los huecos salen de la última sincronización.' : '';
 if (result.metric === 'pasos') {
  const need = result.daysLeft === 1 ? `Te faltan ${formatNumber(result.remaining)} pasos y la semana acaba hoy.` : `Te faltan ${formatNumber(result.remaining)} pasos: unos ${formatNumber(result.perDay)} al día hasta el domingo.`;
  return result.walk ? [need, `El primer hueco libre para un paseo es el ${slotLine(result.walk)}.`, stale, WALK_QUESTION].filter(Boolean).join('\n\n') : need;
 }
 if (!result.proposals.length) return ['No he encontrado huecos libres dentro de tus franjas de aquí al domingo.', stale].filter(Boolean).join('\n\n');
 const unplaced = result.unplaced > 0 ? `${result.unplaced === 1 ? '1 entreno no cabe' : `${result.unplaced} entrenos no caben`} esta semana dentro de tus franjas.` : '';
 const intro = result.proposals.length === 1 ? 'Te propongo este hueco:' : 'Te propongo estos huecos:';
 const question = result.proposals.length === 1 ? '¿Lo añado a tu calendario?' : CALENDAR_QUESTION;
 return [`${intro}\n${result.proposals.map(item => `- ${slotLine(item)}`).join('\n')}`, unplaced, stale, question].filter(Boolean).join('\n\n');
}
export const alertText = (intro: string, result: AlertResult) => [intro.trim(), alertBody(result)].filter(Boolean).join('\n\n');
/** Second Brain asked whether to add the gaps: a plain «sí» then means the calendar. */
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
export const replyIntentSchema = z.object({ intent: z.enum(['anadir', 'cambiar', 'objetivo', 'si', 'no', 'otra']), days: z.array(z.number()), slots: z.array(z.number()), target: z.number() });
export type ReplyIntent = z.infer<typeof replyIntentSchema>;
export type ReplyStep =
 | { kind: 'drafts' }
 | { kind: 'change'; skipDays: string[]; blocked: { start: string; end: string }[]; note: string }
 | { kind: 'askTarget'; target: number }
 | { kind: 'setTarget'; target: number }
 | { kind: 'text'; text: string };

export const onlyHere = (metric: Metric) => `Aquí solo puedo ${metric === 'entrenos' ? 'añadir los entrenos a tu calendario, cambiar o quitar huecos,' : 'bloquear un paseo en tu calendario'} o ajustar el objetivo solo para esta semana. Para cualquier otra cosa, pregúntame en el [Chat](/chat).`;
/** What can be done by replying, shown under the text box of the conversation. */
export const replyHelp = (metric: Metric) => `${metric === 'entrenos' ? 'Puedes añadir los entrenos a tu calendario, cambiar huecos o ajustar el objetivo de esta semana' : 'Puedes bloquear un paseo en tu calendario o ajustar el objetivo de esta semana'}. Nada se crea sin que lo confirmes.`;
export const OLD_WEEK = 'Ese aviso es de una semana anterior. Pulsa «Comprobar ahora» en la regla para ver cómo vas esta semana.';
const TARGET_LIMITS: Record<Metric, [number, number]> = { entrenos: [1, 21], pasos: [1000, 700_000] };

/**
 * The only things a reply can do in an alert conversation: (a) draft the proposed sessions (or the walk of a steps
 * rule) as one Calendar event draft, (b) change or drop gaps, (c) change the target for this week only, after a yes. Anything else is sent to the chat.
 */
export function replyStep(state: AlertState, reply: ReplyIntent, currentWeek: string): ReplyStep {
 const { result } = state, metric = result.metric;
 const intent = reply.intent === 'si' ? state.pending === 'target' && state.pendingTarget !== null ? 'confirmar' : state.pending === 'calendar' ? 'anadir' : 'otra' : reply.intent;
 if (intent === 'otra') return { kind: 'text', text: onlyHere(metric) };
 if (intent === 'no') return { kind: 'text', text: 'De acuerdo, lo dejo como está.' };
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
/** The short line added under such an answer: where the alert of that goal is, or where to create its rule. */
export const alertHintLine = (conversationId: string | null, hasRule: boolean) => conversationId ? `[Tienes un aviso para este objetivo](/avisos?aviso=${conversationId})`
 : hasRule ? '[Tienes un aviso para este objetivo](/avisos?tab=reglas)' : '¿Quieres que te avise de cómo vas? [Crea una regla en Avisos](/avisos?tab=reglas)';

/**
 * The line of a conversation in Recibidos: the last thing Second Brain wrote in words (never a draft, what became of
 * it, or the user's reply), cut to its first paragraph and without Markdown marks.
 */
export function lastSaid(messages: { role: string; content: string; action?: unknown }[]): string {
 const message = [...messages].reverse().find(item => item.role === 'assistant' && !item.action && item.content.trim());
 return (message?.content ?? '').trim().split('\n')[0]?.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_#>`]/g, '').trim() ?? '';
}
