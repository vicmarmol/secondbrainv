import { z } from 'zod';
import { madridDate } from './calendar-events';
import { addDays } from './chat-agenda';
import { madridInstant } from './chat-free';
import { DEFAULT_GOAL_SETTINGS, WEEKDAY_NAMES, WEEKDAY_SHORT, goalResultSchema, goalSettingsSchema, madridMinutes, weekStart, weekdayOf, type GoalResult, type GoalSettings } from './goals';

/**
 * «Avisos»: rules the user writes in plain words and the alert every check of a rule leaves. A model only turns the
 * sentence into a draft rule; every figure of an alert is worked out here, on Monday–Sunday weeks in Spain.
 */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const stepsSettingsSchema = z.object({
 /** Steps wanted per week. */
 target: z.number().int().min(1000).max(700_000),
 reminderDays: z.array(z.number().int().min(0).max(6)).max(7),
 reminderTime: time,
});
export type StepsSettings = z.infer<typeof stepsSettingsSchema>;
export const DEFAULT_CHECK = { reminderDays: DEFAULT_GOAL_SETTINGS.reminderDays, reminderTime: DEFAULT_GOAL_SETTINGS.reminderTime };

/** A rule as it is drafted and saved: training sessions (each Garmin activity counts 1) or steps (Garmin's daily totals). */
export const ruleInputSchema = z.discriminatedUnion('metric', [
 z.object({ metric: z.literal('entrenos'), settings: goalSettingsSchema }),
 z.object({ metric: z.literal('pasos'), settings: stepsSettingsSchema }),
]).refine(rule => rule.settings.reminderDays.length > 0, 'Elige al menos un día de aviso.');
export type RuleInput = z.infer<typeof ruleInputSchema>;
export type Metric = RuleInput['metric'];

/** 70000 → «70.000», also for four digits, which es-ES leaves ungrouped. */
export const formatNumber = (value: number) => String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const clockText = (value: string) => value.replace(/^0/, '');
const list = (items: string[]) => items.length > 1 ? `${items.slice(0, -1).join(', ')} y ${items.at(-1)}` : items[0] ?? '';
const sortedDays = (days: number[]) => [...new Set(days)].sort((a, b) => a - b);
export const daysText = (days: number[]) => { const all = sortedDays(days); return all.length === 7 ? 'todos los días' : list(all.map(day => WEEKDAY_NAMES[day] ?? '')); };

/** «6 entrenos por semana» / «70.000 pasos por semana»: the name of a rule everywhere. */
export const ruleTitle = (rule: RuleInput) => rule.metric === 'entrenos' ? `${rule.settings.target} ${rule.settings.target === 1 ? 'entreno' : 'entrenos'} por semana` : `${formatNumber(rule.settings.target)} pasos por semana`;
export const ruleSchedule = (rule: RuleInput) => `Aviso ${daysText(rule.settings.reminderDays)} a las ${clockText(rule.settings.reminderTime)}`;
const DAY_ABBR = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const hourShort = (value: string) => value.endsWith(':00') ? String(Number(value.slice(0, 2))) : clockText(value);
/** «mar, jue y sáb 8:00 · L–V 18–22 · S–D 8–15»: the rule in one line, under the name of its alert. */
export function ruleSummary(rule: RuleInput): string {
 const days = sortedDays(rule.settings.reminderDays);
 const when = `${days.length === 7 ? 'cada día' : list(days.map(day => DAY_ABBR[day] ?? ''))} ${clockText(rule.settings.reminderTime)}`;
 if (rule.metric !== 'entrenos') return when;
 const { weekdays, weekend } = rule.settings;
 return `${when} · L–V ${hourShort(weekdays.from)}–${hourShort(weekdays.to)} · S–D ${hourShort(weekend.from)}–${hourShort(weekend.to)}`;
}
export const ruleWindows = (settings: GoalSettings) => `Franjas para entrenar: de lunes a viernes de ${clockText(settings.weekdays.from)} a ${clockText(settings.weekdays.to)}, y sábado y domingo de ${clockText(settings.weekend.from)} a ${clockText(settings.weekend.to)}`;

/** The next chosen weekday and time after `now` (Spain), or null when the rule has no day. */
export function nextCheck(settings: Pick<GoalSettings, 'reminderDays' | 'reminderTime'>, now: Date): string | null {
 const today = madridDate(now), minutes = Number(settings.reminderTime.slice(0, 2)) * 60 + Number(settings.reminderTime.slice(3, 5));
 for (let ahead = 0; ahead <= 7; ahead++) {
  const day = addDays(today, ahead);
  if (!settings.reminderDays.includes(weekdayOf(day))) continue;
  const at = madridInstant(day, minutes);
  if (at > now.getTime()) return new Date(at).toISOString();
 }
 return null;
}

/** A due automatic check is tried at most twice (one retry on the next hourly tick); each try has two stages. */
export const MAX_CHECK_ATTEMPTS = 2;
const MAX_STAGES = MAX_CHECK_ATTEMPTS * 2;
/** After a failure nothing touches the rule again until the next hourly tick. */
export const RETRY_AFTER_MS = 30 * 60_000;
export interface CheckSchedule { next_check_at: string | null; check_attempts: number; check_lease_until: string | null; check_garmin: string | null }
/**
 * What the hourly job does with an active rule: nothing before its date or while another invocation works on it;
 * first the Garmin sync stage, then the check itself; and it gives up (moves to the next date) once both tries are spent.
 */
export function dueStep(row: CheckSchedule, now: Date): 'wait' | 'sync' | 'check' | 'give_up' {
 if (!row.next_check_at || Date.parse(row.next_check_at) > now.getTime()) return 'wait';
 if (row.check_lease_until && Date.parse(row.check_lease_until) > now.getTime()) return 'wait';
 if (row.check_attempts >= MAX_STAGES) return 'give_up';
 return row.check_garmin ? 'check' : 'sync';
}
/** The schedule of a rule once a check has posted its message, or when it is created or resumed. */
export const scheduleAfter = (settings: Pick<GoalSettings, 'reminderDays' | 'reminderTime'>, now: Date) => ({ next_check_at: nextCheck(settings, now), check_attempts: 0, check_lease_until: null, check_garmin: null, last_check_error: null, last_check_error_at: null });
/**
 * A failed automatic check is recorded and never retried in a loop: the first failure waits for the next tick and is
 * tried once more from the start; the second moves the rule to its next date.
 */
export function scheduleAfterFailure(settings: Pick<GoalSettings, 'reminderDays' | 'reminderTime'>, stages: number, error: string, now: Date) {
 const failed = { check_garmin: null, last_check_error: error.slice(0, 500), last_check_error_at: now.toISOString() };
 return stages > MAX_STAGES / 2 ? { ...failed, next_check_at: nextCheck(settings, now), check_attempts: 0, check_lease_until: null }
  : { ...failed, check_attempts: MAX_STAGES / 2, check_lease_until: new Date(now.getTime() + RETRY_AFTER_MS).toISOString() };
}

const day = z.object({ label: z.string(), current: z.number(), previous: z.number() });
/** Garmin could not be synced just before the check: the figures come from the last sync. */
const garminStale = z.boolean().default(false);
const trainingAlertSchema = goalResultSchema.extend({ metric: z.literal('entrenos'), title: z.string(), onPace: z.boolean(), garminStale });
const stepsAlertSchema = z.object({
 metric: z.literal('pasos'), title: z.string(), onPace: z.boolean(), ranAt: z.string(), target: z.number(), done: z.number(), remaining: z.number(),
 previousByNow: z.number(), previousTotal: z.number(), days: z.array(day).length(7), today: z.number().int().min(0).max(6),
 /** Days left counting today, and the steps a day they need, rounded up to the hundred. */
 daysLeft: z.number(), perDay: z.number(), garminSyncedAt: z.string().nullable(), garminStale,
 /** Behind: the walk proposed in the first free gap today or tomorrow; null when there is none or no calendar. */
 walk: z.object({ start: z.string(), end: z.string() }).nullable().default(null),
 /** The calendar could not be refreshed before looking for that gap. */
 calendarStale: z.boolean().default(false),
});
export const alertResultSchema = z.discriminatedUnion('metric', [trainingAlertSchema, stepsAlertSchema]);
export type AlertResult = z.infer<typeof alertResultSchema>;
export type TrainingAlert = z.infer<typeof trainingAlertSchema>;
export type StepsAlert = z.infer<typeof stepsAlertSchema>;

/** What should be done by today: the target times the days of the week gone by, counting today, over 7, rounded down. */
export const expectedByToday = (target: number, today: number) => Math.floor(target * (today + 1) / 7);
/**
 * On pace: what is done reaches the pace expected today. The one rule behind the headline, the chip, sessions and
 * steps, and whether gaps or a walk are proposed: on a Friday with a target of 3, 1 done is behind and 2 is on pace.
 */
export const onPace = (target: number, done: number, today: number) => done >= target || done >= expectedByToday(target, today);

/** The training alert: the shared weekly calculation, with no proposed gaps when the week is on pace. */
export function trainingAlert(title: string, result: GoalResult, garminStale = false): TrainingAlert {
 const pace = onPace(result.target, result.done, result.today);
 return { ...result, metric: 'entrenos', title, onPace: pace, garminStale, proposals: pace ? [] : result.proposals, unplaced: pace ? 0 : result.unplaced };
}

/** The steps alert, from Garmin's stored daily totals of this week and the one before. */
export function stepsAlert(title: string, settings: StepsSettings, rows: { day: string; steps: number | null }[], now: Date, garminSyncedAt: string | null, garminStale = false): StepsAlert {
 const date = madridDate(now), monday = weekStart(date), previousMonday = addDays(monday, -7), today = weekdayOf(date);
 const perDay = new Map(rows.map(row => [row.day, row.steps ?? 0]));
 const days = WEEKDAY_SHORT.map((label, index) => ({ label, current: index <= today ? perDay.get(addDays(monday, index)) ?? 0 : 0, previous: perDay.get(addDays(previousMonday, index)) ?? 0 }));
 const done = days.reduce((sum, item) => sum + item.current, 0), previousTotal = days.reduce((sum, item) => sum + item.previous, 0);
 // Garmin gives one total a day: the same weekday of last week counts by the part of the day gone by.
 const previousByNow = days.reduce((sum, item, index) => sum + (index < today ? item.previous : index === today ? Math.round(item.previous * madridMinutes(now) / 1440) : 0), 0);
 const remaining = Math.max(0, settings.target - done), daysLeft = 7 - today;
 return { metric: 'pasos', title, onPace: onPace(settings.target, done, today), ranAt: now.toISOString(), target: settings.target, done, remaining, previousByNow, previousTotal, days, today, daysLeft, perDay: Math.ceil(remaining / daysLeft / 100) * 100, garminSyncedAt, garminStale, walk: null, calendarStale: false };
}

/** What the model read in the sentence; the code decides what it means. */
export const parsedRuleSchema = z.object({ metric: z.enum(['entrenos', 'pasos', 'otra']), other: z.string(), period: z.enum(['semana', 'dia', 'otro']), target: z.number(), days: z.array(z.number()), time: z.string() });
export type ParsedRule = z.infer<typeof parsedRuleSchema>;
export type RuleDraft = { kind: 'draft'; rule: RuleInput } | { kind: 'unsupported'; message: string };

/** Turns the model's reading into a draft with the defaults, or into the reason nothing can be drafted. Nothing is saved here. */
export function draftFromParsed(parsed: ParsedRule): RuleDraft {
 if (parsed.metric === 'otra') return { kind: 'unsupported', message: `Todavía no se puede medir ${parsed.other.trim() ? `«${parsed.other.trim()}»` : 'eso'}. Por ahora las reglas pueden contar entrenos (cada actividad de Garmin) o pasos, por semana. No he guardado nada.` };
 if (parsed.period === 'otro') return { kind: 'unsupported', message: 'Por ahora las reglas son semanales, de lunes a domingo. Dime el objetivo por semana. No he guardado nada.' };
 const target = Math.round(parsed.target * (parsed.period === 'dia' ? 7 : 1));
 const days = sortedDays(parsed.days.filter(value => Number.isInteger(value) && value >= 0 && value <= 6));
 const check = { reminderDays: days.length ? days : DEFAULT_CHECK.reminderDays, reminderTime: time.safeParse(parsed.time).success ? parsed.time : DEFAULT_CHECK.reminderTime };
 const rule = ruleInputSchema.safeParse(parsed.metric === 'entrenos' ? { metric: 'entrenos', settings: { ...DEFAULT_GOAL_SETTINGS, ...check, target } } : { metric: 'pasos', settings: { ...check, target } });
 return rule.success ? { kind: 'draft', rule: rule.data } : { kind: 'unsupported', message: parsed.metric === 'entrenos' ? 'Dime cuántos entrenos por semana quieres hacer (entre 1 y 21). No he guardado nada.' : 'Dime cuántos pasos por semana quieres dar (entre 1.000 y 700.000). No he guardado nada.' };
}
