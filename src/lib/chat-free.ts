import { TIME_ZONE, madridDate, type EventDetails } from './calendar-events';
import { DEFAULT_DAYS_AHEAD, LIVE_NOTE, addDays, dayLabel, eventTime, staleNote, type AgendaEvent, type AgendaPlan, type AgendaRange } from './chat-agenda';

/** Free time in the agenda ("¿tengo hueco mañana por la tarde?"): pure rules. The app works the gaps out; the model never does. */

/** Hours looked at when the question names none: 8:00 to 22:00, every day. */
export const DEFAULT_WINDOW = { from: 8 * 60, to: 22 * 60 };
/** Parts of the day, in minutes from midnight in Spain. */
export const DAY_PARTS = {
 manana: { from: 8 * 60, to: 13 * 60, label: 'por la mañana' },
 mediodia: { from: 13 * 60, to: 16 * 60, label: 'a mediodía' },
 tarde: { from: 16 * 60, to: 20 * 60, label: 'por la tarde' },
 noche: { from: 20 * 60, to: 24 * 60, label: 'por la noche' },
} as const;
/** A gap shorter than this is not offered unless the question asks for a duration. */
export const MIN_FREE_MINUTES = 15;
/** Days looked at for one question. */
export const MAX_FREE_DAYS = 14;
/** Gaps listed in one answer. */
export const MAX_FREE_SLOTS = 40;
const MAX_NAMED_PER_DAY = 6;
/** Events named per day to explain what takes the rest of the hours. */
const MAX_BUSY_PER_DAY = 12;

export interface DayWindow { from: number; to: number }
export interface FreeRequest { windows: DayWindow[]; label: string; /** Shortest gap asked for ("una hora libre"), or null. */ minutes: number | null }
export interface FreeSlot { start: number; end: number; minutes: number; /** Event that ends where the gap starts. */ after: AgendaEvent | null; /** Event that starts where the gap ends. */ before: AgendaEvent | null }
export interface FreeDay {
 day: string; slots: FreeSlot[];
 /** Gaps left between events that are too short to offer: they explain why there are no more. */
 discarded: FreeSlot[];
 /** Events that take time inside the hours looked at. */
 busy: AgendaEvent[];
 /** All-day events of that day (also those spanning several days): they never block and are always named. */
 passive: AgendaEvent[];
 /** The hours looked at are already gone (today, later than them). */
 elapsed: boolean;
}

export const clean = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}:.,\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const hm = (minutes: number) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
const WORDS: Record<string, number> = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

/** "una hora", "hora y media", "media hora", "45 minutos", "2 h"… in minutes; null when no duration is asked for. */
export function freeDuration(question: string): number | null {
 const text = clean(question);
 if (/\btres cuartos de hora\b/.test(text)) return 45;
 if (/\bcuarto de hora\b/.test(text)) return 15;
 let total = 0;
 // "a las 10 horas" or "de 10 a 12h" are clock times, not durations.
 const hours = /(?<!\blas? )(?<![\d:.,])\b(\d{1,2}(?:[.,]\d)?|un|una|dos|tres|cuatro|cinco|seis) horas?\b( y media| y cuarto)?/.exec(text)
  ?? /(?<!\b(?:las?|a|y|de|desde|hasta) )(?<![\d:.,])\b(\d{1,2}(?:[.,]\d)?) ?h\b( y media| y cuarto)?/.exec(text);
 if (hours) total += (WORDS[hours[1] ?? ''] ?? Number((hours[1] ?? '0').replace(',', '.'))) * 60 + (hours[2] === ' y media' ? 30 : hours[2] === ' y cuarto' ? 15 : 0);
 else if (/\bhora y media\b/.test(text)) total += 90;
 else if (/\bmedia hora\b/.test(text)) total += 30;
 const minutes = /\b(\d{1,3}) ?(?:minutos?|mins?)\b/.exec(text);
 if (minutes) total += Number(minutes[1]);
 return total >= 5 ? Math.min(Math.round(total), 24 * 60) : null;
}

export const HOUR = '(\\d{1,2})(?:[:.](\\d{2}))?(?: ?h\\b)?';
export const NOT_A_CLOCK = '(?! (?:horas?|dias?|semanas?|meses|minutos?|mins?|de (?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre))\\b)';
const PART_PREFIX = '(?:por|en|durante|a) las? ';
const DAY_WORD = '(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|hoy|manana) ';
const PART_PATTERNS: [keyof typeof DAY_PARTS, RegExp][] = [
 ['manana', new RegExp(`\\b${PART_PREFIX}mananas?\\b|\\besta manana\\b|\\blas mananas\\b`)],
 ['mediodia', /\bmediodia\b/],
 ['tarde', new RegExp(`\\b${PART_PREFIX}tardes?\\b|\\besta tarde\\b|\\blas tardes\\b|\\b${DAY_WORD}tarde\\b`)],
 ['noche', new RegExp(`\\b${PART_PREFIX}noches?\\b|\\besta noche\\b|\\blas noches\\b|\\b${DAY_WORD}noche\\b`)],
];
/** Parts of the day a text names («por la tarde», «esta noche»…), in the order of the day. */
export const dayPartsIn = (cleanText: string) => PART_PATTERNS.filter(([, pattern]) => pattern.test(cleanText)).map(([key]) => DAY_PARTS[key]);
function mergeWindows(windows: DayWindow[]): DayWindow[] {
 const merged: DayWindow[] = [];
 for (const window of [...windows].sort((a, b) => a.from - b.from)) {
  const last = merged[merged.length - 1];
  if (last && window.from <= last.to) last.to = Math.max(last.to, window.to);
  else merged.push({ ...window });
 }
 return merged;
}
const between = (windows: DayWindow[]) => windows.map(w => `entre las ${hm(w.from)} y las ${hm(w.to)}`).join(' y ');

/**
 * The hours a question asks about: explicit ones ("entre las 10 y las 12", "a partir de las 17"), parts of the day
 * (mañana, mediodía, tarde, noche) or, when it names none, 8:00–22:00. Hours from 1 to 7 are taken as afternoon.
 */
export function freeRequest(question: string): FreeRequest {
 const text = clean(question);
 const minutes = freeDuration(question);
 const early = /\bde la (manana|madrugada)\b/.test(text);
 const at = (hour: string | undefined, minute: string | undefined) => {
  const h = Number(hour), m = Number(minute ?? 0);
  if (!Number.isInteger(h) || h > 24 || m > 59) return null;
  return (h >= 1 && h <= 7 && !early ? h + 12 : h) * 60 + m;
 };
 const span = new RegExp(`\\bentre (?:las? )?${HOUR} y (?:las? )?${HOUR}${NOT_A_CLOCK}`).exec(text) ?? new RegExp(`\\b(?:de|desde) (?:las? )?${HOUR} (?:a|hasta) (?:las? )?${HOUR}${NOT_A_CLOCK}`).exec(text);
 if (span) {
  const from = at(span[1], span[2]); let to = at(span[3], span[4]);
  if (from !== null && to !== null && to <= from && to < 12 * 60) to += 12 * 60;
  if (from !== null && to !== null && to > from && to <= 24 * 60) { const windows = [{ from, to }]; return { windows, label: between(windows), minutes }; }
 }
 const parts = PART_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([key]) => DAY_PARTS[key]);
 const after = new RegExp(`\\b(?:a partir de|despues de|desde|pasadas) las? ${HOUR}`).exec(text);
 const before = new RegExp(`\\b(?:antes de|hasta) las? ${HOUR}`).exec(text);
 const from = after ? at(after[1], after[2]) : null, to = before ? at(before[1], before[2]) : null;
 const base = parts.length ? parts.map(p => ({ from: p.from, to: p.to })) : [{ from: DEFAULT_WINDOW.from, to: from !== null && from >= DEFAULT_WINDOW.to ? 24 * 60 : DEFAULT_WINDOW.to }];
 const limited = mergeWindows(base.map(w => ({ from: Math.max(w.from, from ?? 0), to: Math.min(w.to, to ?? 24 * 60) })).filter(w => w.to > w.from));
 if ((from !== null || to !== null) && limited.length) return { windows: limited, label: between(limited), minutes };
 if (parts.length) return { windows: mergeWindows(base), label: parts.map(p => `${p.label} (${hm(p.from)}–${hm(p.to)})`).join(' y '), minutes };
 return { windows: [{ ...DEFAULT_WINDOW }], label: between([DEFAULT_WINDOW]), minutes };
}

/** Days to look at: the ones named (from today on, 14 at most) or the next 7. A period already gone is kept as asked. */
export function freePlan(question: string, named: AgendaRange | null, now: Date): Extract<AgendaPlan, { kind: 'free' }> {
 const today = madridDate(now);
 const free = freeRequest(question);
 if (!named) return { kind: 'free', range: { from: today, to: addDays(today, DEFAULT_DAYS_AHEAD - 1), label: `en los próximos ${DEFAULT_DAYS_AHEAD} días` }, terms: [], free, clip: true, shortened: false };
 const gone = named.to < today;
 const from = !gone && named.from < today ? today : named.from;
 const last = addDays(from, MAX_FREE_DAYS - 1);
 const to = named.to > last ? last : named.to;
 const label = from === named.from && to === named.to ? named.label : from === to ? `el ${dayLabel(from)}` : `del ${dayLabel(from)} al ${dayLabel(to)}`;
 return { kind: 'free', range: { from, to, label }, terms: [], free, clip: !gone, shortened: to !== named.to };
}

const wallClock = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function offsetMs(at: number): number {
 const part: Record<string, number> = {};
 for (const { type, value } of wallClock.formatToParts(new Date(at))) part[type] = Number(value);
 return Date.UTC(part['year'] ?? 0, (part['month'] ?? 1) - 1, part['day'] ?? 1, part['hour'] ?? 0, part['minute'] ?? 0) - Math.floor(at / 60_000) * 60_000;
}
/** The instant of a time of day in Spain (minutes from midnight), also on the days the clocks change. */
export function madridInstant(day: string, minutes: number): number {
 const wall = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
 return wall - offsetMs(wall - offsetMs(wall));
}
/** Timed events take their time unless marked "Disponible" in Google. All-day events never do: they are named as context of the day. */
export const blocksTime = (details: EventDetails) => !details.allDay && details.busy !== false;
function interval(details: EventDetails): { start: number; end: number } {
 return details.allDay ? { start: madridInstant(details.start, 0), end: madridInstant(details.end, 24 * 60) } : { start: Date.parse(details.start), end: Date.parse(details.end) };
}

/**
 * The gaps of each day inside the hours asked about. An event takes the part of those hours it overlaps, also when it
 * spans several days. With `now`, time already gone is not offered.
 */
export function freeDays(range: Pick<AgendaRange, 'from' | 'to'>, request: FreeRequest, events: AgendaEvent[], now: Date | null): FreeDay[] {
 const shortest = request.minutes ?? MIN_FREE_MINUTES;
 const earliest = now ? Math.ceil(now.getTime() / 60_000) * 60_000 : -Infinity;
 const blocking = events.filter(event => blocksTime(event.details)).map(event => ({ event, ...interval(event.details) })).filter(item => item.end > item.start).sort((a, b) => a.start - b.start || a.end - b.end);
 const days: FreeDay[] = [];
 for (let day = range.from; day <= range.to; day = addDays(day, 1)) {
  const slots: FreeSlot[] = []; const discarded: FreeSlot[] = []; const busy = new Map<AgendaEvent, true>(); let open = false;
  for (const window of request.windows) {
   const from = Math.max(madridInstant(day, window.from), earliest), to = madridInstant(day, window.to);
   if (from >= to) continue;
   open = true;
   let cursor = from; let after: AgendaEvent | null = null;
   const add = (end: number, before: AgendaEvent | null) => { const minutes = Math.round((end - cursor) / 60_000); if (minutes >= shortest) slots.push({ start: cursor, end, minutes, after, before }); else if (minutes >= 1) discarded.push({ start: cursor, end, minutes, after, before }); };
   for (const item of blocking) {
    if (item.start >= to || item.end <= from) continue;
    busy.set(item.event, true);
    if (item.start > cursor) add(item.start, item.event);
    if (item.end > cursor) { cursor = item.end; after = item.event; }
   }
   if (cursor < to) add(to, null);
  }
  const passive = events.filter(event => event.details.allDay && !blocksTime(event.details) && event.details.start <= day && event.details.end >= day);
  days.push({ day, slots, discarded, busy: [...busy.keys()], passive, elapsed: !open });
 }
 return days;
}

/** "45 min", "1 h", "1 h 30 min" */
export function durationLabel(minutes: number): string {
 return [minutes >= 60 ? `${Math.floor(minutes / 60)} h` : '', minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}
const clock = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
const time = (instant: number) => clock.format(new Date(instant));
const name = (event: AgendaEvent) => `«${event.title}»`;
const ends = (event: AgendaEvent) => event.details.allDay ? `${name(event)} (todo el día)` : `${name(event)} (termina a las ${time(Date.parse(event.details.end))})`;
const starts = (event: AgendaEvent) => event.details.allDay ? `${name(event)} (todo el día)` : `${name(event)} (empieza a las ${time(Date.parse(event.details.start))})`;
function slotLine(slot: FreeSlot): string {
 const edges = slot.after && slot.before ? `entre ${ends(slot.after)} y ${starts(slot.before)}` : slot.after ? `después de ${ends(slot.after)}` : slot.before ? `hasta ${starts(slot.before)}` : 'sin eventos en esa franja';
 return `- **${time(slot.start)}–${time(slot.end)}** (${durationLabel(slot.minutes)}) · ${edges}`;
}
const joined = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}` : items.join('');
/** Why the day has no more gaps: every event that takes time in the hours asked about, and the short gaps left between them. */
function restOfDay(day: FreeDay, request: FreeRequest, whole: boolean): { text: string; events: AgendaEvent[] } {
 const events = day.busy.slice(0, MAX_BUSY_PER_DAY);
 const names = joined([...events.map(event => `${name(event)} (${eventTime(event.details)})`), ...(day.busy.length > events.length ? [`${day.busy.length - events.length} más`] : [])]);
 const where = whole ? 'del día' : 'de esa franja';
 const occupied = !events.length ? '' : day.slots.length ? `El resto ${where} está ocupado: ${names}.` : `Ocupado por ${names}.`;
 const short = day.discarded.map(slot => `${time(slot.start)}–${time(slot.end)} (${durationLabel(slot.minutes)})`);
 const limit = request.minutes ? `menos de lo que pides (${durationLabel(request.minutes)})` : `menos del mínimo de ${MIN_FREE_MINUTES} min`;
 const left = short.length ? `${events.length > 1 ? 'Entre ellos solo' : 'Solo'} ${short.length === 1 ? 'queda' : 'quedan'} ${joined(short)}, ${limit}.` : '';
 return { text: [occupied, left].filter(Boolean).join(' '), events };
}
const allDayLabel = (event: AgendaEvent) => event.details.start === event.details.end ? `${name(event)} (todo el día)` : `${name(event)} (todo el día, del ${dayLabel(event.details.start)} al ${dayLabel(event.details.end)})`;
/** The whole answer, written by the app: gaps in order, each with the events that bound it. `cited` are the events it names. */
export function freeAnswer(options: { label: string; request: FreeRequest; days: FreeDay[]; calendars: string[]; live: boolean; stale: boolean; syncedAt: string | null; shortened: boolean }): { text: string; cited: AgendaEvent[]; slots: number } {
 const { request, days } = options;
 const cited = new Set<AgendaEvent>();
 const total = days.reduce((sum, day) => sum + day.slots.length, 0);
 const atLeast = request.minutes ? ` de al menos ${durationLabel(request.minutes)}` : '';
 const several = days.length > 1;
 const whole = request.windows.length === 1 && request.windows[0]?.from === DEFAULT_WINDOW.from && request.windows[0]?.to === DEFAULT_WINDOW.to;
 const lines: string[] = []; let shown = 0;
 for (const day of days) {
  if (shown >= MAX_FREE_SLOTS) break;
  if (several) lines.push('', `**${dayLabel(day.day)}**`);
  const slots = day.slots.slice(0, MAX_FREE_SLOTS - shown);
  shown += slots.length;
  for (const slot of slots) { lines.push(slotLine(slot)); if (slot.after) cited.add(slot.after); if (slot.before) cited.add(slot.before); }
  const rest = restOfDay(day, request, whole); rest.events.forEach(event => cited.add(event));
  if (!day.slots.length && day.elapsed) lines.push(several ? '- Sin huecos: esa franja ya ha pasado.' : 'Esa franja ya ha pasado.');
  else if (!day.slots.length) lines.push(`${several ? '- ' : ''}Sin huecos${atLeast}${rest.text ? `. ${rest.text}` : ' en esa franja.'}`);
  else if (rest.text) lines.push(`${several ? '- ' : '\n'}${rest.text}`);
  if (day.passive.length) {
   const shown = day.passive.slice(0, MAX_NAMED_PER_DAY); shown.forEach(event => cited.add(event));
   lines.push(`${several ? '- ' : '\n'}Ese día también tienes: ${shown.map(allDayLabel).join(', ')}${day.passive.length > shown.length ? ` y ${day.passive.length - shown.length} más` : ''}.`);
  }
 }
 const where = `${options.label}, ${request.label}`;
 const head = total ? `Tienes ${total} ${total === 1 ? 'hueco libre' : 'huecos libres'}${atLeast} ${where}:` : `No tienes ningún hueco libre${atLeast} ${where}.`;
 const text = [
  options.live ? LIVE_NOTE : '',
  [head, ...(several ? lines : ['', ...lines])].join('\n').trim(),
  total > shown ? `Hay más huecos: te muestro los primeros ${MAX_FREE_SLOTS}.` : '',
  options.shortened ? `Solo he mirado ${MAX_FREE_DAYS} días. Pregúntame por un periodo más corto para ver el resto.` : '',
  `Cuento como ocupado solo los eventos con hora; los de todo el día no bloquean y los menciono aparte.${options.calendars.length ? ` Solo tengo en cuenta los calendarios conectados (${options.calendars.join(', ')}). Si tienes eventos en otros calendarios, no los veo.` : ''}`,
  options.stale ? staleNote(options.syncedAt) : '',
 ].filter(Boolean).join('\n\n');
 return { text, cited: [...cited], slots: total };
}
