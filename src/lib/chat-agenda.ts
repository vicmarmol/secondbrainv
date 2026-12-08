import { z } from 'zod';
import type { FreeRequest } from './chat-free';
import { TIME_ZONE, eventDay, eventWindow, madridDate, type EventDetails } from './calendar-events';

/** Agenda questions in the chat: pure rules (dates in natural language, which events answer, how they are listed). Nothing here calls Google or the database. */

/** A calendar is refreshed before answering when its last sync is older than this. */
export const REFRESH_AFTER_MS = 5 * 60_000;
/** "Near" dates, which deserve that refresh: from yesterday to two weeks ahead. */
export const NEAR_DAYS_BACK = 1;
export const NEAR_DAYS_AHEAD = 14;
/** Events sent to the model for one question. */
export const MAX_AGENDA_EVENTS = 80;
/** Events sent for "última / próxima": the first is the answer, the rest help tell a meeting from, say, a birthday. */
export const MAX_PICKED_EVENTS = 3;
/** A question without any date ("¿qué tengo en la agenda?") looks this many days ahead, today included. */
export const DEFAULT_DAYS_AHEAD = 7;
/** Each day of a period is listed (also the empty ones) up to this length. */
export const MAX_LISTED_DAYS = 14;
const MAX_RANGE_DAYS = 366;

/** Inclusive days in Spain's calendar ("2026-12-10"). */
export interface AgendaRange { from: string; to: string; label: string }
export const agendaSchema = z.object({ agenda: z.boolean(), mode: z.enum(['fechas', 'ultima', 'proxima', 'buscar', 'huecos']), terms: z.array(z.string().trim().max(80)).max(8) });
export type AgendaClass = z.infer<typeof agendaSchema>;
export type AgendaPlan =
 | { kind: 'range'; range: AgendaRange; terms: string[] }
 | { kind: 'last' | 'next' | 'search'; terms: string[] }
 /** Free time, built by freePlan (chat-free.ts): `clip` leaves out time already gone, `shortened` says the period was cut. */
 | { kind: 'free'; range: AgendaRange; terms: string[]; free: FreeRequest; clip: boolean; shortened: boolean };
export interface AgendaEvent { id: string; title: string; details: EventDetails; text: string; url: string | null; calendars: string[] }

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTH = `${MONTHS.join('|')}|setiembre`;
const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
const monthIndex = (name: string) => name === 'setiembre' ? 8 : MONTHS.indexOf(name);

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
export const addDays = (day: string, days: number) => new Date(noon(day).getTime() + days * 86_400_000).toISOString().slice(0, 10);
/** 0 = Monday … 6 = Sunday. */
const weekdayOf = (day: string) => (noon(day).getUTCDay() + 6) % 7;
const daysBetween = (from: string, to: string) => Math.round((noon(to).getTime() - noon(from).getTime()) / 86_400_000);
/** A real calendar date, or null ("31 de febrero"). */
function dayOf(year: number, month: number, day: number): string | null {
 const date = new Date(Date.UTC(year, month, day, 12));
 return date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}
const lastOfMonth = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0, 12)).toISOString().slice(0, 10);
const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "jueves, 10 de diciembre de 2026" */
export const dayLabel = (day: string) => longDay.format(noon(day));
const hourInMadrid = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23' });
/** The instant a day starts in Spain. */
export function madridMidnight(day: string): string {
 const utc = new Date(`${day}T00:00:00Z`);
 return new Date(utc.getTime() - Number(hourInMadrid.format(utc)) * 3_600_000).toISOString();
}
/** Instants that bound a range of days, end exclusive. */
export const rangeBounds = (range: Pick<AgendaRange, 'from' | 'to'>) => ({ start: madridMidnight(range.from), end: madridMidnight(addDays(range.to, 1)) });

function range(from: string, to: string): AgendaRange | null {
 if (to < from || daysBetween(from, to) >= MAX_RANGE_DAYS) return null;
 return { from, to, label: from === to ? `el ${dayLabel(from)}` : `del ${dayLabel(from)} al ${dayLabel(to)}` };
}
const single = (day: string | null) => day ? range(day, day) : null;
const fullYear = (value: string) => value.length <= 2 ? 2000 + Number(value) : Number(value);

/**
 * The day or period a question names, relative to today in Spain: hoy, mañana, pasado mañana, el jueves, el jueves que viene,
 * este fin de semana, la semana que viene, en enero, el 14 de marzo… A date without a year is the next one to come, or the
 * last one gone when the question is in the past ("¿qué tuve el jueves?"). Null when it names none.
 */
export function agendaRange(question: string, now: Date, options: { /** Creating an event: a date without a year is always the next one. */ future?: boolean } = {}): AgendaRange | null {
 const text = normalize(question).replace(/[^\p{L}\p{N}/\s-]/gu, ' ').replace(/\s+/g, ' ').trim().replace(/pasado manana/g, 'pasadomanana').replace(/antes de ayer/g, 'anteayer');
 const today = madridDate(now);
 const [year = 0, month = 1] = today.split('-').map(Number);
 const past = !options.future && /\b(fue|fueron|tuve|tuvimos|tenia|teniamos|hice|hicimos|hubo|estuve|estuvimos|paso|pasaron|pasad[oa]s?|ultim[oa]s?|anterior(?:es)?|ayer|anteayer)\b/.test(text);
 /** A day and month without a year. */
 const yearless = (monthAt: number, day: number) => {
  const candidate = dayOf(year, monthAt, day);
  if (!candidate) return dayOf(past ? year - 1 : year + 1, monthAt, day);
  if (!past && candidate < today) return dayOf(year + 1, monthAt, day);
  if (past && candidate > today) return dayOf(year - 1, monthAt, day);
  return candidate;
 };

 const span = new RegExp(`\\bdel? (\\d{1,2}) al (\\d{1,2}) de (${MONTH})(?: (?:de|del) (\\d{4}))?\\b`).exec(text);
 if (span) {
  const at = monthIndex(span[3]!);
  const from = span[4] ? dayOf(Number(span[4]), at, Number(span[1])) : yearless(at, Number(span[1]));
  const to = from && dayOf(Number(from.slice(0, 4)), at, Number(span[2]));
  return from && to ? range(from, to) : null;
 }
 const written = new RegExp(`\\b(\\d{1,2}) de (${MONTH})(?: (?:de|del) (\\d{4}))?\\b`).exec(text);
 if (written) return single(written[3] ? dayOf(Number(written[3]), monthIndex(written[2]!), Number(written[1])) : yearless(monthIndex(written[2]!), Number(written[1])));
 const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
 if (iso) return single(dayOf(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
 const numeric = /(?<![\d/])(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/])/.exec(text);
 if (numeric) return single(numeric[3] ? dayOf(fullYear(numeric[3]), Number(numeric[2]) - 1, Number(numeric[1])) : yearless(Number(numeric[2]) - 1, Number(numeric[1])));

 if (/\bpasadomanana\b/.test(text)) return single(addDays(today, 2));
 if (/\banteayer\b/.test(text)) return single(addDays(today, -2));
 if (/\bayer\b/.test(text)) return single(addDays(today, -1));
 // "mañana" is tomorrow unless it is the morning ("por la mañana", "esta mañana").
 if ([...text.matchAll(/(?:^|\s)(\S+\s+)?manana\b/g)].some(match => !/^(la|esta|cada|buena|una|toda|aquella|misma)\s+$/.test(match[1] ?? ''))) return single(addDays(today, 1));
 if (/\bhoy\b|\besta (manana|tarde|noche)\b/.test(text)) return single(today);

 const monday = addDays(today, -weekdayOf(today));
 const nextWeek = /\b(semana que viene|proxima semana|semana proxima|siguiente semana|semana siguiente)\b/.test(text);
 const lastWeek = /\b(semana pasada|pasada semana|semana anterior)\b/.test(text);
 const thisWeek = /\besta semana\b/.test(text);
 const weekStart = nextWeek ? addDays(monday, 7) : lastWeek ? addDays(monday, -7) : monday;

 const weekend = /\b(?:(proximo|siguiente|pasado|ultimo) )?(?:fin de semana|finde)(?: (que viene|proximo|siguiente|pasado|anterior))?\b/.exec(text);
 if (weekend) {
  const modifier = weekend[1] ?? weekend[2] ?? '';
  const start = /pasado|anterior|ultimo/.test(modifier) ? addDays(monday, -7) : modifier || nextWeek ? addDays(monday, 7) : lastWeek ? addDays(monday, -7) : monday;
  return range(addDays(start, 5), addDays(start, 6));
 }
 const weekday = new RegExp(`\\b(?:(proximo|siguiente|pasado) )?(${WEEKDAYS.join('|')})(?: (que viene|proximo|siguiente|pasado|anterior))?\\b`).exec(text);
 if (weekday) {
  const at = WEEKDAYS.indexOf(weekday[2]!);
  if (nextWeek || lastWeek || thisWeek) return single(addDays(weekStart, at));
  const modifier = weekday[1] ?? weekday[3] ?? '';
  const ahead = (at - weekdayOf(today) + 7) % 7;
  // "que viene" is the next one after today; "pasado", the last one before today; alone, today counts.
  if (/pasado|anterior/.test(modifier)) return single(addDays(today, ahead === 0 ? -7 : ahead - 7));
  if (modifier) return single(addDays(today, ahead === 0 ? 7 : ahead));
  return single(addDays(today, past && ahead !== 0 ? ahead - 7 : ahead));
 }
 if (nextWeek || lastWeek || thisWeek) return range(weekStart, addDays(weekStart, 6));

 const monthShift = /\b(mes que viene|proximo mes|mes proximo|siguiente mes|mes siguiente)\b/.test(text) ? 1 : /\b(mes pasado|pasado mes|mes anterior)\b/.test(text) ? -1 : /\beste mes\b/.test(text) ? 0 : null;
 if (monthShift !== null) {
  const first = new Date(Date.UTC(year, month - 1 + monthShift, 1, 12));
  return range(first.toISOString().slice(0, 10), lastOfMonth(first.getUTCFullYear(), first.getUTCMonth()));
 }
 const named = new RegExp(`\\b(?:en|de|del|durante|para|todo) (?:el mes de )?(${MONTH})(?: (?:de|del) (\\d{4}))?\\b`).exec(text);
 if (named) {
  const at = monthIndex(named[1]!);
  const inYear = named[2] ? Number(named[2]) : !past && at < month - 1 ? year + 1 : past && at > month - 1 ? year - 1 : year;
  return range(dayOf(inYear, at, 1)!, lastOfMonth(inYear, at));
 }
 const yearShift = /\b(ano que viene|proximo ano|ano proximo)\b/.test(text) ? 1 : /\b(ano pasado|pasado ano|ano anterior)\b/.test(text) ? -1 : /\beste ano\b/.test(text) ? 0 : null;
 if (yearShift !== null) return range(`${year + yearShift}-01-01`, `${year + yearShift}-12-31`);
 const days = /\b(proximos|siguientes|ultimos) (?:(\d{1,3}) )?dias\b/.exec(text);
 if (days) {
  const length = Math.max(1, Number(days[2] ?? DEFAULT_DAYS_AHEAD));
  return days[1] === 'ultimos' ? range(addDays(today, -length), addDays(today, -1)) : range(today, addDays(today, length - 1));
 }
 const dayOnly = /\bdia (\d{1,2})\b/.exec(text);
 if (dayOnly) {
  for (const shift of past ? [0, -1, -2] : [0, 1, 2]) {
   const first = new Date(Date.UTC(year, month - 1 + shift, 1, 12));
   const candidate = dayOf(first.getUTCFullYear(), first.getUTCMonth(), Number(dayOnly[1]));
   if (candidate && (past ? candidate <= today : candidate >= today)) return single(candidate);
  }
 }
 return null;
}

/** What to look up for a question classified as agenda; null when it is not about the agenda. */
export function agendaPlan(classified: AgendaClass, named: AgendaRange | null, now: Date): AgendaPlan | null {
 if (!classified.agenda) return null;
 const terms = classified.terms.filter(Boolean);
 if (classified.mode === 'ultima') return { kind: 'last', terms };
 if (classified.mode === 'proxima') return { kind: 'next', terms };
 if (named) return { kind: 'range', range: named, terms };
 if (terms.length) return { kind: 'search', terms };
 const today = madridDate(now);
 return { kind: 'range', range: { from: today, to: addDays(today, DEFAULT_DAYS_AHEAD - 1), label: `en los próximos ${DEFAULT_DAYS_AHEAD} días` }, terms };
}

/** Whether every day of the range is in the index: 12 months back from today, 6 ahead of the last sync. */
export function insideIndexedWindow(asked: Pick<AgendaRange, 'from' | 'to'>, now: Date, syncedAt: string | null): boolean {
 const from = eventWindow(now).timeMin.slice(0, 10);
 const synced = syncedAt && Number.isFinite(Date.parse(syncedAt)) ? new Date(syncedAt) : now;
 const to = addDays(eventWindow(synced).timeMax.slice(0, 10), -1);
 return asked.from >= from && asked.to <= to;
}
/** Dates close enough to today for the calendar to be refreshed before answering. */
export function isNear(asked: Pick<AgendaRange, 'from' | 'to'>, now: Date): boolean {
 const today = madridDate(now);
 return asked.to >= addDays(today, -NEAR_DAYS_BACK) && asked.from <= addDays(today, NEAR_DAYS_AHEAD);
}
export const needsRefresh = (syncedAt: string | null, now: Date) => !syncedAt || now.getTime() - Date.parse(syncedAt) > REFRESH_AFTER_MS;

const startMs = (details: EventDetails) => Date.parse(details.allDay ? madridMidnight(details.start) : details.start);
/** Shared by indexed and live retrieval. Stored all-day ends are inclusive; timed ends are exclusive. */
export function overlapsRange(details: EventDetails, bounds: { start: string; end: string }): boolean {
 const start = startMs(details);
 const end = Date.parse(details.allDay ? madridMidnight(addDays(details.end, 1)) : details.end);
 const from = Date.parse(bounds.start), to = Date.parse(bounds.end);
 // Keep zero-duration appointments on their start day.
 return start < to && (end === start ? start >= from : end > from);
}
/** By start; within a day, all-day events first. */
export function sortEvents<T extends { title: string; details: EventDetails }>(events: T[]): T[] {
 return [...events].sort((a, b) => eventDay(a.details).localeCompare(eventDay(b.details)) || Number(b.details.allDay) - Number(a.details.allDay) || startMs(a.details) - startMs(b.details) || a.title.localeCompare(b.title, 'es'));
}
/** The same event in two chosen calendars (same title, start and end) counts once and remembers both calendars. */
export function dedupeEvents(events: AgendaEvent[]): AgendaEvent[] {
 const seen = new Map<string, AgendaEvent>();
 for (const event of events) {
  const key = [normalize(event.title).trim(), event.details.allDay, event.details.start, event.details.end].join('|');
  const first = seen.get(key);
  if (first) seen.set(key, { ...first, calendars: [...new Set([...first.calendars, ...event.calendars])] });
  else seen.set(key, event);
 }
 return [...seen.values()];
}
/** An event still to come: a timed one that has not started, or an all-day one from today on. */
export const isUpcoming = (details: EventDetails, now: Date) => details.allDay ? details.start >= madridDate(now) : Date.parse(details.start) >= now.getTime();

const generic = new Set('reunion reuniones evento eventos cita citas agenda calendario llamada quedada con de del la el los las mi mis y'.split(' '));
/** Every word asked for appears in the title, the attendees' names or emails, or the place. */
export function matchesTerms(event: Pick<AgendaEvent, 'title' | 'details'>, terms: string[]): boolean {
 const words = [...new Set(terms.flatMap(term => normalize(term).match(/[\p{L}\p{N}@._-]+/gu) ?? []))].filter(word => !generic.has(word));
 if (!words.length) return true;
 const haystack = normalize([event.title, event.details.location ?? '', ...event.details.attendees.flatMap(a => [a.name, a.email ?? ''])].join(' '));
 return words.every(word => haystack.includes(word));
}
/**
 * "Última": past events, most recent first. "Próxima": events to come, nearest first.
 * A plain search lists what is to come (nearest first) and then what has passed (most recent first).
 */
export function pickEvents(events: AgendaEvent[], kind: 'last' | 'next' | 'search', now: Date, limit: number): AgendaEvent[] {
 const sorted = sortEvents(dedupeEvents(events));
 const coming = sorted.filter(event => isUpcoming(event.details, now));
 const gone = sorted.filter(event => !isUpcoming(event.details, now)).reverse();
 return (kind === 'last' ? gone : kind === 'next' ? coming : [...coming, ...gone]).slice(0, limit);
}

const clock = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
/** "10:00–11:00", or "todo el día". */
export function eventTime(details: EventDetails): string {
 if (details.allDay) return details.start === details.end ? 'todo el día' : `evento de varios días, del ${dayLabel(details.start)} al ${dayLabel(details.end)} (todo el día)`;
 const start = new Date(details.start), end = new Date(details.end);
 if (details.start === details.end) return clock.format(start);
 return madridDate(start) === madridDate(end) ? `${clock.format(start)}–${clock.format(end)}` : `evento de varios días, del ${dayLabel(madridDate(start))} a las ${clock.format(start)} al ${dayLabel(madridDate(end))} a las ${clock.format(end)}`;
}
/** Every day of a short period with how many events overlap it, so empty days can be named. */
export function agendaDays(asked: Pick<AgendaRange, 'from' | 'to'>, events: { details: EventDetails }[]): { day: string; events: number }[] | null {
 const length = daysBetween(asked.from, asked.to) + 1;
 if (length > MAX_LISTED_DAYS) return null;
 return Array.from({ length }, (_, index) => { const day = addDays(asked.from, index); const bounds = rangeBounds({ from: day, to: day }); return { day: dayLabel(day), events: events.filter(event => overlapsRange(event.details, bounds)).length }; });
}
/** What the model receives for each event, already in order. */
export function promptEvent(event: AgendaEvent) {
 const description = event.text.split('\nDescripción:\n')[1]?.slice(0, 400);
 return {
  document_id: event.id, title: event.title, day: dayLabel(eventDay(event.details)), time: eventTime(event.details), calendar: event.calendars.join(', '),
  ...(event.details.location ? { location: event.details.location } : {}),
  ...(event.details.attendees.length ? { attendees: event.details.attendees.slice(0, 15).map(a => a.name) } : {}),
  ...(description ? { description } : {}),
 };
}
export const calendarsNote = (calendars: string[]) => calendars.length ? ` He mirado ${calendars.length === 1 ? 'tu calendario' : 'tus calendarios'}: ${calendars.join(', ')}.` : '';
export const LIVE_NOTE = 'Esa fecha queda fuera del periodo que tengo indexado (12 meses atrás y 6 adelante), así que lo he consultado directamente en Google Calendar.';
export const staleNote = (syncedAt: string | null) => `No he podido actualizar tu calendario ahora mismo; esta respuesta usa ${syncedAt ? `la última sincronización, del ${new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(syncedAt))}` : 'lo que había indexado'}.`;
/** Said without the model when a day or period has no events at all. */
export function emptyAgendaAnswer(asked: AgendaRange, calendars: string[], options: { live: boolean; stale: boolean; syncedAt: string | null }): string {
 return [`No tienes ningún evento ${asked.label}.${calendarsNote(calendars)}`, options.live ? LIVE_NOTE : '', options.stale ? staleNote(options.syncedAt) : ''].filter(Boolean).join('\n\n');
}
/** How the model must answer an agenda question. */
export function agendaInstructions(options: { kind: AgendaPlan['kind']; label: string | null; listsDays: boolean; live: boolean; truncated: boolean; stale: boolean; syncedAt: string | null }): string {
 return [
  'Pregunta de agenda. Los documentos son eventos de Google Calendar del usuario, sin duplicados y ya ordenados por inicio (hora de España); cada uno trae day, time (inicio–fin o «todo el día»), calendar y, si los tiene, location, attendees y description. `agenda.now` es la fecha y hora actuales. Usa esas fechas y horas tal cual: no las recalcules ni inventes eventos. No hay roles ni contradicciones entre eventos: relation «ninguna», conflicts y difference vacíos. Devuelve en document_ids solo los eventos que menciones.',
  options.kind === 'range' ? `Los eventos son los que se solapan con el periodo preguntado (${options.label}), aunque hayan empezado antes. Responde primero a lo que se pregunta y enumera los eventos en el orden recibido, cada uno con su hora de inicio y de fin, o «todo el día». Identifica los eventos de varios días como tales e indica siempre su rango completo, tal como viene en time, sin recortarlo al periodo preguntado. Si hay varios días, agrupa los eventos de un día por día y muestra los de varios días una sola vez con su rango completo; no digas que están fuera del periodo por haber empezado antes.` : '',
  options.kind === 'range' && options.listsDays ? '`agenda.days` enumera cada día del periodo con su número de eventos: nombra también los días con 0 eventos y di claramente que no hay nada ese día.' : '',
  options.kind === 'last' ? 'Se pide el evento pasado más reciente. Los eventos van del más reciente al más antiguo: responde con el primero que encaje con la pregunta, con su fecha y hora, y no enumeres el resto.' : '',
  options.kind === 'next' ? 'Se pide el evento futuro más cercano. Los eventos van del más cercano al más lejano: responde con el primero que encaje con la pregunta, con su fecha y hora, y no enumeres el resto.' : '',
  options.kind === 'search' ? 'Se busca un evento concreto. Primero van los eventos por venir (del más cercano al más lejano) y después los pasados (del más reciente al más antiguo): responde con el que encaje con la pregunta, con su fecha y hora, y di si ya ha pasado.' : '',
  options.truncated ? `Hay más eventos de los que recibes: solo tienes los primeros ${MAX_AGENDA_EVENTS}. Dilo al final.` : '',
  options.live ? `Estos eventos no están en la biblioteca. Empieza la respuesta con esta frase, tal cual: «${LIVE_NOTE}»` : '',
  options.stale ? `Termina la respuesta con esta frase, tal cual: «${staleNote(options.syncedAt)}»` : '',
 ].filter(Boolean).join(' ');
}
