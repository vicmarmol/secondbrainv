import { z } from 'zod';
import { TIME_ZONE, madridDate } from './calendar-events';
import { addDays, type AgendaEvent } from './chat-agenda';
import { freeDays, madridInstant, type FreeSlot } from './chat-free';

/** «Entreno semanal»: pure rules. Everything is worked out in code (never by a model), on Monday–Sunday weeks in Spain. */

export const WEEKLY_TRAINING = 'entreno_semanal';
/** One proposed session lasts this long. */
export const SESSION_MINUTES = 60;
/** Sessions in one day at most, counting the activities already done and the proposed ones. */
export const MAX_PER_DAY = 2;
/** Two sessions on the same day, done or proposed, leave at least this long between the end of one and the start of the next. */
export const MIN_GAP_MINUTES = 120;
export const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] as const;
export const WEEKDAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hours = z.object({ from: time, to: time }).refine(value => value.from < value.to, 'La franja debe terminar después de empezar.');
export const goalSettingsSchema = z.object({
 /** Sessions wanted per week. */
 target: z.number().int().min(1).max(21),
 /** Days (0 = Monday) and time of the reminder. Stored only: nothing runs on them yet. */
 reminderDays: z.array(z.number().int().min(0).max(6)).max(7),
 reminderTime: time,
 /** Hours in which a session may be proposed, Monday–Friday and Saturday–Sunday. */
 weekdays: hours, weekend: hours,
});
export type GoalSettings = z.infer<typeof goalSettingsSchema>;
export const DEFAULT_GOAL_SETTINGS: GoalSettings = { target: 6, reminderDays: [1, 3, 5], reminderTime: '08:00', weekdays: { from: '18:00', to: '22:00' }, weekend: { from: '08:00', to: '15:00' } };
export function readGoalSettings(value: unknown): GoalSettings {
 const parsed = goalSettingsSchema.safeParse(value);
 return parsed.success ? { ...parsed.data, reminderDays: [...new Set(parsed.data.reminderDays)].sort((a, b) => a - b) } : DEFAULT_GOAL_SETTINGS;
}

export const goalResultSchema = z.object({
 ranAt: z.string(), target: z.number(), done: z.number(), remaining: z.number(),
 /** Sessions the week before by the same weekday and time, and in that whole week. */
 previousByNow: z.number(), previousTotal: z.number(),
 days: z.array(z.object({ label: z.string(), current: z.number(), previous: z.number() })).length(7),
 /** Weekday of the calculation (0 = Monday): the chart draws this week up to it. */
 today: z.number().int().min(0).max(6),
 proposals: z.array(z.object({ day: z.string(), start: z.string(), end: z.string() })),
 /** Remaining sessions that found no gap this week. */
 unplaced: z.number(),
 text: z.string(),
 /** The calendar could not be refreshed before looking for gaps: they come from the last sync. */
 calendarStale: z.boolean(),
 calendarSyncedAt: z.string().nullable(), garminSyncedAt: z.string().nullable(),
});
export type GoalResult = z.infer<typeof goalResultSchema>;

const noon = (day: string) => new Date(`${day}T12:00:00Z`);
/** 0 = Monday … 6 = Sunday. */
export const weekdayOf = (day: string) => (noon(day).getUTCDay() + 6) % 7;
export const weekStart = (day: string) => addDays(day, -weekdayOf(day));
const wall = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Minutes from midnight in Spain. */
export function madridMinutes(at: Date): number {
 const [h, m] = wall.format(at).split(':');
 return Number(h) * 60 + Number(m);
}
const minutesOf = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const QUARTER = 15 * 60_000;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The template line: progress, comparison with last week at this point and whether the remaining sessions fit. */
export function goalText(result: Pick<GoalResult, 'target' | 'done' | 'remaining' | 'previousByNow'> & { fits: number }): string {
 const progress = result.remaining > 0
  ? `Llevas ${result.done} de ${result.target}, te ${result.remaining === 1 ? 'queda' : 'quedan'} ${result.remaining}.`
  : `Llevas ${result.done} de ${result.target}: objetivo de la semana cumplido.`;
 const gap = result.done - result.previousByNow;
 const compared = `La semana pasada a estas alturas llevabas ${result.previousByNow}: ${gap === 0 ? 'vas igual' : `vas ${Math.abs(gap)} por ${gap > 0 ? 'delante' : 'detrás'}`}.`;
 if (result.remaining === 0) return `${progress} ${compared}`;
 const left = `${result.remaining === 1 ? 'el' : 'los'} ${result.remaining} que te ${result.remaining === 1 ? 'queda' : 'quedan'}`;
 const fit = result.fits === result.remaining ? `Hay hueco para ${left}.`
  : result.fits === 0 ? `No ${result.remaining === 1 ? 'cabe' : 'cabe ninguno de'} ${left} de aquí al domingo dentro de tu franja.`
  : `${result.fits === 1 ? 'Cabe' : 'Caben'} ${result.fits} de ${left}.`;
 return `${progress} ${compared} ${fit}`;
}

const SESSION_MS = SESSION_MINUTES * 60_000, GAP_MS = MIN_GAP_MINUTES * 60_000;
/** First whole session inside the gaps that starts at or after `after`: on a round quarter when the gap allows it, so it never starts at 18:07. */
function sessionStart(slots: FreeSlot[], after: number, length = SESSION_MS): number | null {
 for (const slot of slots) {
  const from = Math.max(slot.start, after);
  const rounded = Math.ceil(from / QUARTER) * QUARTER;
  const start = rounded + length <= slot.end ? rounded : from;
  if (start + length <= slot.end) return start;
 }
 return null;
}

/** Days (dates) and hours of this week the user said they cannot train: no session is proposed in them. */
export interface TrainingAvoid { skipDays?: string[]; blocked?: { start: string; end: string }[] }
/** The gaps left once the hours the user ruled out are taken away. */
function without(slots: FreeSlot[], blocked: { start: number; end: number }[]): FreeSlot[] {
 let left = slots;
 for (const block of blocked) left = left.flatMap(slot => block.end <= slot.start || block.start >= slot.end ? [slot] : [{ ...slot, end: block.start, before: null }, { ...slot, start: block.end, after: null }].filter(part => part.end > part.start).map(part => ({ ...part, minutes: Math.round((part.end - part.start) / 60_000) })));
 return left;
}

/**
 * Progress of the week, the same point of the week before, and where the remaining sessions fit: from now to Sunday,
 * inside the user's hours, one hour each and at most two a day counting the activities already done. Days without a
 * session get one first; only when that is not enough, days with one (done or proposed) get a second, latest day first,
 * never sooner than MIN_GAP_MINUTES after the first one ends.
 * `activities` are the stored Garmin activities (daily health data is never among them), by start instant and, when
 * known, end; gaps come from the Calendar free-time rule, so a proposal never overlaps an event or another proposal.
 */
export function weeklyTraining(settings: GoalSettings, activities: (string | { start: string; end?: string | null })[], events: AgendaEvent[], now: Date, synced: { calendar: string | null; garmin: string | null; calendarStale?: boolean }, avoid: TrainingAvoid = {}): GoalResult {
 const today = madridDate(now), monday = weekStart(today), previousMonday = addDays(monday, -7);
 const finished = activities.map(item => typeof item === 'string' ? { start: Date.parse(item), end: NaN } : { start: Date.parse(item.start), end: Date.parse(item.end ?? '') })
  .filter(item => !Number.isNaN(item.start) && item.start <= now.getTime());
 const starts = finished.map(item => item.start);
 const perDay = new Map<string, number>(), lastEnd = new Map<string, number>();
 for (const item of finished) {
  const day = madridDate(new Date(item.start));
  perDay.set(day, (perDay.get(day) ?? 0) + 1);
  lastEnd.set(day, Math.max(lastEnd.get(day) ?? -Infinity, Number.isNaN(item.end) ? item.start : Math.max(item.start, item.end)));
 }
 const days = WEEKDAY_SHORT.map((label, index) => ({ label, current: perDay.get(addDays(monday, index)) ?? 0, previous: perDay.get(addDays(previousMonday, index)) ?? 0 }));
 const done = days.reduce((sum, day) => sum + day.current, 0), previousTotal = days.reduce((sum, day) => sum + day.previous, 0);
 // Same weekday and same clock time a week ago, also across a clock change.
 const previousNow = madridInstant(addDays(today, -7), madridMinutes(now));
 const previousFrom = madridInstant(previousMonday, 0);
 const previousByNow = starts.filter(start => start >= previousFrom && start <= previousNow).length;
 const remaining = Math.max(0, settings.target - done);
 const blocked = (avoid.blocked ?? []).map(item => ({ start: Date.parse(item.start), end: Date.parse(item.end) })).filter(item => item.end > item.start);
 const open: { day: string; done: number; rested: number; slots: FreeSlot[]; picked: number[] }[] = [];
 for (let index = weekdayOf(today); index < 7; index++) {
  const day = addDays(monday, index);
  const window = index < 5 ? settings.weekdays : settings.weekend;
  const [free] = freeDays({ from: day, to: day }, { windows: [{ from: minutesOf(window.from), to: minutesOf(window.to) }], label: '', minutes: SESSION_MINUTES }, events, now);
  open.push({ day, done: perDay.get(day) ?? 0, rested: (lastEnd.get(day) ?? -Infinity) + GAP_MS, slots: avoid.skipDays?.includes(day) ? [] : without(free?.slots ?? [], blocked), picked: [] });
 }
 let left = remaining;
 const place = (item: (typeof open)[number], after: number) => { const start = left > 0 ? sessionStart(item.slots, after) : null; if (start !== null) { item.picked.push(start); left--; } };
 for (const item of open) if (item.done === 0) place(item, -Infinity);
 for (const item of [...open].reverse()) if (item.done + item.picked.length === MAX_PER_DAY - 1) place(item, item.picked[0] === undefined ? item.rested : item.picked[0] + SESSION_MS + GAP_MS);
 const proposals = open.flatMap(item => item.picked.map(start => ({ day: item.day, start: new Date(start).toISOString(), end: new Date(start + SESSION_MS).toISOString() })));
 const base = { target: settings.target, done, remaining, previousByNow };
 return { ranAt: now.toISOString(), ...base, previousTotal, days, today: weekdayOf(today), proposals, unplaced: left, text: goalText({ ...base, fits: proposals.length }), calendarStale: synced.calendarStale === true, calendarSyncedAt: synced.calendar, garminSyncedAt: synced.garmin };
}

/** A walk proposed by a steps rule lasts this long. */
export const WALK_MINUTES = 45;
/**
 * The first free gap of `minutes` today (from now on) or tomorrow, inside the hours given, with the same gap rules as
 * the training sessions: Calendar's free-time rule, round quarters, and never in a day or hour the user ruled out.
 */
export function firstGap(hours: Pick<GoalSettings, 'weekdays' | 'weekend'>, events: AgendaEvent[], now: Date, minutes: number, avoid: TrainingAvoid = {}): { start: string; end: string } | null {
 const today = madridDate(now);
 const blocked = (avoid.blocked ?? []).map(item => ({ start: Date.parse(item.start), end: Date.parse(item.end) })).filter(item => item.end > item.start);
 for (const day of [today, addDays(today, 1)]) {
  if (avoid.skipDays?.includes(day)) continue;
  const window = weekdayOf(day) < 5 ? hours.weekdays : hours.weekend;
  const [free] = freeDays({ from: day, to: day }, { windows: [{ from: minutesOf(window.from), to: minutesOf(window.to) }], label: '', minutes }, events, now);
  const start = sessionStart(without(free?.slots ?? [], blocked), -Infinity, minutes * 60_000);
  if (start !== null) return { start: new Date(start).toISOString(), end: new Date(start + minutes * 60_000).toISOString() };
 }
 return null;
}

/** A session (or walk) the user asked for: on a day, optionally at a time; without a day, the first free gap of the week. */
export interface SessionRequest { date: string | null; time: string | null }
/** Requests can name a day from today up to a week ahead. */
export const REQUEST_DAYS = 8;
/**
 * Where the sessions a user asked for fit, with the gap rules of every proposal: inside the hours given, Calendar's
 * free-time rule, at most MAX_PER_DAY a day counting the activities done, MIN_GAP_MINUTES apart, never in a day or hour
 * ruled out. A day asked for gets its first free gap (or the hour said, when that hour is free); a day with no gap is
 * said in `notes` and the nearest day with one is used; requests without a day take the first free gaps up to Sunday,
 * one per day before a second one.
 */
export function requestedSessions(hours: Pick<GoalSettings, 'weekdays' | 'weekend'>, activities: { start: string; end?: string | null }[], events: AgendaEvent[], now: Date, requests: SessionRequest[], minutes: number, avoid: TrainingAvoid = {}): { placed: { day: string; start: string; end: string }[]; notes: string[]; unplaced: number } {
 const today = madridDate(now), sunday = addDays(weekStart(today), 6), length = minutes * 60_000;
 const blocked = (avoid.blocked ?? []).map(item => ({ start: Date.parse(item.start), end: Date.parse(item.end) })).filter(item => item.end > item.start);
 const perDay = new Map<string, number>(), lastEnd = new Map<string, number>();
 for (const item of activities) {
  const start = Date.parse(item.start), end = Date.parse(item.end ?? '');
  if (Number.isNaN(start) || start > now.getTime()) continue;
  const day = madridDate(new Date(start));
  perDay.set(day, (perDay.get(day) ?? 0) + 1);
  lastEnd.set(day, Math.max(lastEnd.get(day) ?? -Infinity, Number.isNaN(end) ? start : Math.max(start, end)));
 }
 const days = Array.from({ length: REQUEST_DAYS }, (_, index) => {
  const day = addDays(today, index), window = weekdayOf(day) < 5 ? hours.weekdays : hours.weekend;
  const slots = (from: number, to: number) => avoid.skipDays?.includes(day) ? [] : without(freeDays({ from: day, to: day }, { windows: [{ from, to }], label: '', minutes }, events, now)[0]?.slots ?? [], blocked);
  return { day, done: perDay.get(day) ?? 0, rested: (lastEnd.get(day) ?? -Infinity) + GAP_MS, slots: slots(minutesOf(window.from), minutesOf(window.to)), whole: slots(0, 24 * 60), picked: [] as number[] };
 });
 type Day = (typeof days)[number];
 const name = (item: Day) => WEEKDAY_NAMES[weekdayOf(item.day)] ?? item.day;
 const room = (item: Day) => item.done + item.picked.length < MAX_PER_DAY;
 const clash = (item: Day, start: number) => item.picked.find(other => start < other + length + GAP_MS && other < start + length + GAP_MS);
 const first = (item: Day): number | null => {
  if (!room(item)) return null;
  let after = item.rested;
  for (let tries = 0; tries <= MAX_PER_DAY; tries++) {
   const start = sessionStart(item.slots, after, length);
   if (start === null) return null;
   const other = clash(item, start);
   if (other === undefined) return start;
   after = other + length + GAP_MS;
  }
  return null;
 };
 const notes: string[] = [];
 let unplaced = 0;
 for (const request of requests.filter(item => item.date)) {
  const at = days.findIndex(item => item.day === request.date), day = days[at];
  if (!day) { notes.push('Solo puedo buscar huecos de hoy a dentro de una semana.'); unplaced++; continue; }
  if (request.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(request.time)) {
   const start = madridInstant(day.day, minutesOf(request.time));
   if (room(day) && start >= now.getTime() && start >= day.rested && clash(day, start) === undefined && day.whole.some(slot => slot.start <= start && start + length <= slot.end)) { day.picked.push(start); continue; }
   notes.push(`El ${name(day)} a las ${request.time.replace(/^0/, '')} no está libre.`);
  }
  let start = first(day), used = day;
  if (start === null) {
   const near = days.map((item, index) => ({ item, far: Math.abs(index - at), later: index > at })).filter(other => other.far > 0).sort((a, b) => a.far - b.far || Number(b.later) - Number(a.later));
   for (const other of near) { start = first(other.item); if (start !== null) { used = other.item; break; } }
   if (start === null) { notes.push(`No he encontrado hueco libre el ${name(day)} ni en los días cercanos.`); unplaced++; continue; }
   notes.push(`El ${name(day)} no tiene hueco libre dentro de tus franjas: te propongo el ${name(used)}, que es el más cercano.`);
  }
  used.picked.push(start);
 }
 const week = days.filter(item => item.day <= sunday);
 let missing = 0;
 for (const _request of requests.filter(item => !item.date)) {
  const day = week.find(item => item.done + item.picked.length === 0 && first(item) !== null) ?? week.find(item => first(item) !== null);
  const start = day ? first(day) : null;
  if (day && start !== null) day.picked.push(start); else missing++;
 }
 if (missing) { notes.push(`${missing === 1 ? 'Uno no cabe' : `${missing} no caben`} de aquí al domingo dentro de tus franjas.`); unplaced += missing; }
 const placed = days.flatMap(item => item.picked.map(start => ({ day: item.day, start: new Date(start).toISOString(), end: new Date(start + length).toISOString() }))).sort((a, b) => a.start.localeCompare(b.start));
 return { placed, notes, unplaced };
}

const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const slotDay = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
const slotClock = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
/** Title of the week's goal conversation: «Entreno · semana del 7 de diciembre», by the Monday of that week. */
export const goalConversationTitle = (monday: string) => `Entreno · semana del ${longDay.format(noon(monday))}`;
/** Plain text kept with a goal message, so it can be copied and later questions in the conversation have its figures. */
export function goalMessageText(result: GoalResult): string {
 const lines = result.proposals.map(slot => `- ${slotDay.format(new Date(slot.start))}, ${slotClock.format(new Date(slot.start))}–${slotClock.format(new Date(slot.end))}`);
 return lines.length ? `${result.text}\n\nHuecos propuestos:\n${lines.join('\n')}` : result.text;
}
/** A reminder runs once on each chosen weekday, from the chosen time on (Spain); `ranOn` is the day already done. */
export function reminderDue(settings: GoalSettings, now: Date, ranOn: string | null): boolean {
 const today = madridDate(now);
 return ranOn !== today && settings.reminderDays.includes(weekdayOf(today)) && madridMinutes(now) >= minutesOf(settings.reminderTime);
}
