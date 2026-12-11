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

const day = z.object({ label: z.string(), current: z.number(), previous: z.number() });
const trainingAlertSchema = goalResultSchema.extend({ metric: z.literal('entrenos'), title: z.string(), onPace: z.boolean() });
const stepsAlertSchema = z.object({
 metric: z.literal('pasos'), title: z.string(), onPace: z.boolean(), ranAt: z.string(), target: z.number(), done: z.number(), remaining: z.number(),
 previousByNow: z.number(), previousTotal: z.number(), days: z.array(day).length(7), today: z.number().int().min(0).max(6),
 /** Days left counting today, and the steps a day they need, rounded up to the hundred. */
 daysLeft: z.number(), perDay: z.number(), garminSyncedAt: z.string().nullable(),
});
export const alertResultSchema = z.discriminatedUnion('metric', [trainingAlertSchema, stepsAlertSchema]);
export type AlertResult = z.infer<typeof alertResultSchema>;
export type TrainingAlert = z.infer<typeof trainingAlertSchema>;
export type StepsAlert = z.infer<typeof stepsAlertSchema>;

/**
 * On pace: what is done reaches the even pace of the target over the days already finished (today still has time).
 * Whole units (sessions) round that pace down, so 3 of 6 on a Friday is on pace and 2 is behind.
 */
export function onPace(target: number, done: number, today: number, whole: boolean): boolean {
 const expected = target * today / 7;
 return done >= target || done >= (whole ? Math.floor(expected) : expected);
}

/** The training alert: the shared weekly calculation, with no proposed gaps when the week is on pace. */
export function trainingAlert(title: string, result: GoalResult): TrainingAlert {
 const pace = onPace(result.target, result.done, result.today, true);
 return { ...result, metric: 'entrenos', title, onPace: pace, proposals: pace ? [] : result.proposals, unplaced: pace ? 0 : result.unplaced };
}

/** The steps alert, from Garmin's stored daily totals of this week and the one before. */
export function stepsAlert(title: string, settings: StepsSettings, rows: { day: string; steps: number | null }[], now: Date, garminSyncedAt: string | null): StepsAlert {
 const date = madridDate(now), monday = weekStart(date), previousMonday = addDays(monday, -7), today = weekdayOf(date);
 const perDay = new Map(rows.map(row => [row.day, row.steps ?? 0]));
 const days = WEEKDAY_SHORT.map((label, index) => ({ label, current: index <= today ? perDay.get(addDays(monday, index)) ?? 0 : 0, previous: perDay.get(addDays(previousMonday, index)) ?? 0 }));
 const done = days.reduce((sum, item) => sum + item.current, 0), previousTotal = days.reduce((sum, item) => sum + item.previous, 0);
 // Garmin gives one total a day: the same weekday of last week counts by the part of the day gone by.
 const previousByNow = days.reduce((sum, item, index) => sum + (index < today ? item.previous : index === today ? Math.round(item.previous * madridMinutes(now) / 1440) : 0), 0);
 const remaining = Math.max(0, settings.target - done), daysLeft = 7 - today;
 return { metric: 'pasos', title, onPace: onPace(settings.target, done, today, false), ranAt: now.toISOString(), target: settings.target, done, remaining, previousByNow, previousTotal, days, today, daysLeft, perDay: Math.ceil(remaining / daysLeft / 100) * 100, garminSyncedAt };
}

/** The short line under the week: written here, never by a model. */
export function alertMessage(result: AlertResult): string {
 if (result.onPace) return 'Vas a ritmo';
 if (result.metric === 'pasos') return result.daysLeft === 1 ? `Te faltan ${formatNumber(result.remaining)} y la semana acaba hoy` : `Te faltan ${formatNumber(result.remaining)}, unos ${formatNumber(result.perDay)} al día hasta el domingo`;
 return `Vas por detrás: te ${result.remaining === 1 ? 'queda 1 entreno' : `quedan ${result.remaining} entrenos`} esta semana`;
}
/** Difference with last week at this point: «+1», «−1.200» or «igual». */
export function deltaLabel(result: Pick<AlertResult, 'done' | 'previousByNow'>): { text: string; tone: 'ahead' | 'behind' | 'same' } {
 const gap = result.done - result.previousByNow;
 return gap > 0 ? { text: `+${formatNumber(gap)}`, tone: 'ahead' } : gap < 0 ? { text: `−${formatNumber(-gap)}`, tone: 'behind' } : { text: 'igual', tone: 'same' };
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
