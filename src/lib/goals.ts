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

const SESSION_MS = SESSION_MINUTES * 60_000;
/** First whole session inside the gaps that starts at or after `after`: on a round quarter when the gap allows it, so it never starts at 18:07. */
function sessionStart(slots: FreeSlot[], after: number): number | null {
 for (const slot of slots) {
  const from = Math.max(slot.start, after);
  const rounded = Math.ceil(from / QUARTER) * QUARTER;
  const start = rounded + SESSION_MS <= slot.end ? rounded : from;
  if (start + SESSION_MS <= slot.end) return start;
 }
 return null;
}

/**
 * Progress of the week, the same point of the week before, and where the remaining sessions fit: from now to Sunday,
 * inside the user's hours, one hour each and at most two a day counting the activities already done. Days without a
 * session get one first; only when that is not enough, days with one (done or proposed) get a second, latest day first.
 * `activityStarts` are the start instants of the stored Garmin activities (daily health data is never among them);
 * gaps come from the Calendar free-time rule, so a proposal never overlaps an event or another proposal.
 */
export function weeklyTraining(settings: GoalSettings, activityStarts: string[], events: AgendaEvent[], now: Date, synced: { calendar: string | null; garmin: string | null; calendarStale?: boolean }): GoalResult {
 const today = madridDate(now), monday = weekStart(today), previousMonday = addDays(monday, -7);
 const starts = activityStarts.map(start => Date.parse(start)).filter(start => !Number.isNaN(start) && start <= now.getTime());
 const perDay = new Map<string, number>();
 for (const start of starts) { const day = madridDate(new Date(start)); perDay.set(day, (perDay.get(day) ?? 0) + 1); }
 const days = WEEKDAY_SHORT.map((label, index) => ({ label, current: perDay.get(addDays(monday, index)) ?? 0, previous: perDay.get(addDays(previousMonday, index)) ?? 0 }));
 const done = days.reduce((sum, day) => sum + day.current, 0), previousTotal = days.reduce((sum, day) => sum + day.previous, 0);
 // Same weekday and same clock time a week ago, also across a clock change.
 const previousNow = madridInstant(addDays(today, -7), madridMinutes(now));
 const previousFrom = madridInstant(previousMonday, 0);
 const previousByNow = starts.filter(start => start >= previousFrom && start <= previousNow).length;
 const remaining = Math.max(0, settings.target - done);
 const open: { day: string; done: number; slots: FreeSlot[]; picked: number[] }[] = [];
 for (let index = weekdayOf(today); index < 7; index++) {
  const day = addDays(monday, index);
  const window = index < 5 ? settings.weekdays : settings.weekend;
  const [free] = freeDays({ from: day, to: day }, { windows: [{ from: minutesOf(window.from), to: minutesOf(window.to) }], label: '', minutes: SESSION_MINUTES }, events, now);
  open.push({ day, done: perDay.get(day) ?? 0, slots: free?.slots ?? [], picked: [] });
 }
 let left = remaining;
 const place = (item: (typeof open)[number], after: number) => { const start = left > 0 ? sessionStart(item.slots, after) : null; if (start !== null) { item.picked.push(start); left--; } };
 for (const item of open) if (item.done === 0) place(item, -Infinity);
 for (const item of [...open].reverse()) if (item.done + item.picked.length === MAX_PER_DAY - 1) place(item, item.picked[0] === undefined ? -Infinity : item.picked[0] + SESSION_MS);
 const proposals = open.flatMap(item => item.picked.map(start => ({ day: item.day, start: new Date(start).toISOString(), end: new Date(start + SESSION_MS).toISOString() })));
 const base = { target: settings.target, done, remaining, previousByNow };
 return { ranAt: now.toISOString(), ...base, previousTotal, days, today: weekdayOf(today), proposals, unplaced: left, text: goalText({ ...base, fits: proposals.length }), calendarStale: synced.calendarStale === true, calendarSyncedAt: synced.calendar, garminSyncedAt: synced.garmin };
}
