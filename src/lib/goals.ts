import { z } from 'zod';
import { TIME_ZONE, madridDate } from './calendar-events';
import { addDays, type AgendaEvent } from './chat-agenda';
import { freeDays, madridInstant } from './chat-free';

/** «Entreno semanal»: pure rules. Everything is worked out in code (never by a model), on Monday–Sunday weeks in Spain. */

export const WEEKLY_TRAINING = 'entreno_semanal';
/** One proposed session lasts this long. */
export const SESSION_MINUTES = 60;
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
 proposals: z.array(z.object({ day: z.string(), start: z.string(), end: z.string() })),
 text: z.string(),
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

/**
 * Progress of the week, the same point of the week before, and where the remaining sessions fit: from now to Sunday,
 * inside the user's hours, one hour each, at most one a day and never on a day that already has an activity.
 * `activityStarts` are the start instants of the stored Garmin activities; gaps come from the Calendar free-time rule.
 */
export function weeklyTraining(settings: GoalSettings, activityStarts: string[], events: AgendaEvent[], now: Date, synced: { calendar: string | null; garmin: string | null }): GoalResult {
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
 const proposals: GoalResult['proposals'] = [];
 for (let index = weekdayOf(today); index < 7 && proposals.length < remaining; index++) {
  const day = addDays(monday, index);
  if ((perDay.get(day) ?? 0) > 0) continue;
  const window = index < 5 ? settings.weekdays : settings.weekend;
  const [free] = freeDays({ from: day, to: day }, { windows: [{ from: minutesOf(window.from), to: minutesOf(window.to) }], label: '', minutes: SESSION_MINUTES }, events, now);
  for (const slot of free?.slots ?? []) {
   // A round quarter when the gap allows it, so a session never starts at 18:07.
   const rounded = Math.ceil(slot.start / QUARTER) * QUARTER;
   const start = rounded + SESSION_MINUTES * 60_000 <= slot.end ? rounded : slot.start;
   proposals.push({ day, start: new Date(start).toISOString(), end: new Date(start + SESSION_MINUTES * 60_000).toISOString() });
   break;
  }
 }
 const base = { target: settings.target, done, remaining, previousByNow };
 return { ranAt: now.toISOString(), ...base, previousTotal, days, proposals, text: goalText({ ...base, fits: proposals.length }), calendarSyncedAt: synced.calendar, garminSyncedAt: synced.garmin };
}
