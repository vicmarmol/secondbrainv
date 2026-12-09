import { z } from 'zod';
import { addDays } from './chat-agenda';

/** Garmin Connect Personal API, daily health data. Read-only, with the same key and token as the activity list. */
export const GARMIN_API = 'https://personal.connectapi.garmin.com';
/** One Garmin endpoint each; «heart» is the daily summary (heart rate, stress and intensity minutes). */
export const HEALTH_KINDS = ['sleep', 'steps', 'heart', 'vo2'] as const;
export type HealthKind = typeof HEALTH_KINDS[number];
export const HEALTH_NAMES: Record<HealthKind, string> = { sleep: 'sueño', steps: 'pasos', heart: 'pulsaciones', vo2: 'VO2 máx' };
/** The first sync walks back in stretches of this many days; a stretch Garmin refuses as too large (400) is retried at the small size. */
export const HEALTH_CHUNK_DAYS = 30;
export const SMALL_CHUNK_DAYS = 7;
/** The history goes back at least this far, and further when the oldest stored activity is older. */
export const HEALTH_YEARS = 3;
/** Three 30-day stretches in a row without data end the history of that kind of data. */
export const EMPTY_STOP_DAYS = 3 * HEALTH_CHUNK_DAYS;
/** A daily sync asks again for the last days, so last night's sleep and late uploads are updated. */
export const HEALTH_RECENT_DAYS = 3;
/** What the chat can measure from the daily data (used by the question classifier). */
export const HEALTH_METRIC_KEYS = ['sueno', 'sueno_profundo', 'sueno_ligero', 'sueno_rem', 'despierto', 'pasos', 'pulso_reposo', 'pulso_minimo', 'pulso_maximo', 'vo2max', 'estres', 'intensidad'] as const;
export type HealthMetric = typeof HEALTH_METRIC_KEYS[number];
/** HRV is not read from Garmin or stored; the classifier still names it so the chat can say there is no HRV data. */
export const HEALTH_ASK_KEYS = [...HEALTH_METRIC_KEYS, 'hrv'] as const;

export function healthUrl(kind: HealthKind, from: string, to: string) {
 const path: Record<HealthKind, string> = {
  sleep: `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${from}&endDate=${to}`,
  steps: `/usersummary-service/stats/steps/daily/${from}/${to}`,
  heart: `/usersummary-service/v2/dailysummaries?startDate=${from}&endDate=${to}`,
  vo2: `/metrics-service/metrics/maxmet/daily/${from}/${to}`,
 };
 return `${GARMIN_API}${path[kind]}`;
}

/** One stored day of one kind: the day plus that kind's own columns, exactly as Garmin gives them. */
export type HealthRow = { day: string } & Record<string, string | number | null>;
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const int = (value: unknown) => { const n = num(value); return n === null ? null : Math.round(n); };
const dayOf = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
const obj = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const list = (value: unknown, key: string): unknown[] => Array.isArray(value) ? value : Array.isArray(obj(value)[key]) ? obj(value)[key] as unknown[] : [];
/** Garmin sends local times as epoch milliseconds of the wall clock: kept as that wall-clock time, without a zone. */
const localStamp = (value: unknown) => { const n = num(value); return n === null || n <= 0 ? null : new Date(n).toISOString().slice(0, 19); };
/** Only days where Garmin sent at least one real value; a day sent twice keeps the last. Nothing is filled in. */
function rows(items: unknown[], read: (item: Record<string, unknown>) => HealthRow | null): HealthRow[] {
 const byDay = new Map<string, HealthRow>();
 for (const item of items) {
  const row = read(obj(item));
  if (row && Object.entries(row).some(([key, value]) => key !== 'day' && value !== null)) byDay.set(row.day, row);
 }
 return [...byDay.values()];
}
/** What is kept from each endpoint's answer. Fields that Garmin does not send stay empty; everything else is dropped. */
export const HEALTH_READERS: Record<HealthKind, (body: unknown) => HealthRow[]> = {
 sleep: body => rows(list(body, 'dailySleepSummaries'), s => {
  const day = dayOf(s['calendarDate']), total = int(s['sleepTimeSeconds']);
  if (!day || !total) return null;
  return { day, sleep_seconds: total, deep_seconds: int(s['deepSleepSeconds']), light_seconds: int(s['lightSleepSeconds']), rem_seconds: int(s['remSleepSeconds']), awake_seconds: int(s['awakeSleepSeconds']), bed_local: localStamp(s['sleepStartTimestampLocal']), wake_local: localStamp(s['sleepEndTimestampLocal']) };
 }),
 steps: body => rows(list(body, 'values'), s => {
  const day = dayOf(s['calendarDate']);
  const steps = int(s['totalSteps']);
  // A day the watch was not worn has no steps: its goal alone is not data.
  return day && steps !== null ? { day, steps, step_distance: int(s['totalDistance']), step_goal: int(s['stepGoal']) } : null;
 }),
 heart: body => rows(list(body, 'data'), s => {
  const day = dayOf(s['calendarDate']), heart = obj(s['heartRate']), intensity = obj(s['intensityMinutes']);
  return day ? { day, resting_hr: int(heart['restingValue']), min_hr: int(heart['minValue']), max_hr: int(heart['maxValue']), stress_avg: int(obj(s['stress'])['avgLevel']), intensity_moderate: int(intensity['moderate']), intensity_vigorous: int(intensity['vigorous']) } : null;
 }),
 vo2: body => rows(list(body, 'values'), s => {
  const generic = obj(s['generic']), cycling = obj(s['cycling']);
  const day = dayOf(generic['calendarDate']) ?? dayOf(cycling['calendarDate']);
  const value = (v: Record<string, unknown>) => num(v['vo2MaxPreciseValue']) ?? num(v['vo2MaxValue']);
  return day ? { day, vo2max: value(generic), vo2max_cycling: value(cycling) } : null;
 }),
};
/** The column that says a day has data of each kind (for «desde qué fecha»). */
export const HEALTH_MARKER: Record<HealthKind, string[]> = { sleep: ['sleep_seconds'], steps: ['steps'], heart: ['resting_hr'], vo2: ['vo2max', 'vo2max_cycling'] };

const kindSchema = z.object({
 /** Last day of the next stretch to ask for; null before the first one (today). */
 end: z.string().nullable().default(null), size: z.number().default(HEALTH_CHUNK_DAYS), emptyDays: z.number().default(0),
 /** Oldest day already stored when the run began: after the newest stretch the walk continues from there. */
 resume: z.string().nullable().default(null), first: z.boolean().default(true), done: z.boolean().default(false),
 /** Days with data received in this run, the oldest of them, and requests made. */
 days: z.number().default(0), oldest: z.string().nullable().default(null), calls: z.number().default(0),
 /** HTTP status when Garmin does not offer this kind for the account (403, 404…): it is left out, without an error. */
 skipped: z.number().nullable().default(null),
});
export const healthProgressSchema = z.object({
 mode: z.enum(['historico', 'reciente']).nullable().default(null),
 today: z.string().nullable().default(null), floor: z.string().nullable().default(null), done: z.boolean().default(false),
 kinds: z.object({ sleep: kindSchema.default({}), steps: kindSchema.default({}), heart: kindSchema.default({}), vo2: kindSchema.default({}) }).default({}),
});
export type HealthProgress = z.infer<typeof healthProgressSchema>;
export function healthProgressOf(progress: unknown): HealthProgress | null {
 const parsed = healthProgressSchema.safeParse(obj(progress)['health']);
 return parsed.success && parsed.data.mode ? parsed.data : null;
}

/** The day the history walks back to: the oldest stored activity, and never less than three years. */
export function healthFloor(today: string, oldestActivity: string | null) {
 const years = addDays(today, -HEALTH_YEARS * 365);
 return oldestActivity && oldestActivity < years ? oldestActivity : years;
}
/**
 * A connection's history is walked once, back to its floor; later syncs only refresh the last days. A history that
 * stopped short of the floor (an interruption, or an earlier, nearer floor) is walked again from the oldest day stored.
 */
export function startHealth(health: HealthProgress, options: { backfilled: boolean; today: string; floor: string; stored: Partial<Record<HealthKind, string | null>> }) {
 health.mode = options.backfilled ? 'reciente' : 'historico';
 health.today = options.today;
 health.floor = options.floor;
 for (const kind of HEALTH_KINDS) health.kinds[kind].resume = options.stored[kind] ?? null;
}
const spanDays = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
/** The next stretch of days to ask Garmin for, or null when that kind is finished. */
export function nextChunk(health: HealthProgress, kind: HealthKind): { from: string; to: string } | null {
 const state = health.kinds[kind];
 if (state.done || !health.today || !health.floor) return null;
 if (health.mode === 'reciente') return { from: addDays(health.today, -HEALTH_RECENT_DAYS), to: health.today };
 const to = state.end ?? health.today, from = addDays(to, -(state.size - 1));
 return { from: from < health.floor ? health.floor : from, to };
}
/**
 * What an answer means for the walk. 204, 403 and 404 never raise an error: an empty stretch counts towards the stop
 * rule, and a kind Garmin does not offer is left out. A 400 for a stretch too large retries it at seven days.
 */
export function applyResult(health: HealthProgress, kind: HealthKind, chunk: { from: string; to: string }, status: number, found: HealthRow[]) {
 const state = health.kinds[kind];
 state.calls++;
 if (status === 400 && health.mode === 'historico' && state.size > SMALL_CHUNK_DAYS) { state.size = SMALL_CHUNK_DAYS; return; }
 if (status !== 200 && status !== 204) { state.skipped = status; state.done = true; return; }
 if (found.length) {
  state.days += found.length; state.emptyDays = 0;
  const oldest = found.reduce((min, row) => row.day < min ? row.day : min, found[0]!.day);
  if (!state.oldest || oldest < state.oldest) state.oldest = oldest;
 } else state.emptyDays += spanDays(chunk.from, chunk.to);
 if (health.mode === 'reciente') { state.done = true; return; }
 let end = addDays(chunk.from, -1);
 // A history interrupted earlier (a limit, an outage) continues from the oldest day already stored instead of starting over.
 if (state.first && state.resume && state.resume <= end) { end = addDays(state.resume, -1); state.emptyDays = 0; }
 state.first = false; state.end = end;
 if (state.emptyDays >= EMPTY_STOP_DAYS || end < (health.floor ?? end)) state.done = true;
}
export const healthDone = (health: HealthProgress) => HEALTH_KINDS.every(kind => health.kinds[kind].done);

const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const dayText = (day: string) => longDay.format(new Date(`${day.slice(0, 10)}T12:00:00Z`));
export interface HealthCoverage { first: string | null; syncedAt: string | null; kinds: Record<HealthKind, string | null> }
export const NO_HEALTH: HealthCoverage = { first: null, syncedAt: null, kinds: { sleep: null, steps: null, heart: null, vo2: null } };
/** Card: since when each kind of data is stored, and which kinds have none. */
export function coverageText(coverage: HealthCoverage): string | null {
 const have = HEALTH_KINDS.filter(kind => coverage.kinds[kind]), missing = HEALTH_KINDS.filter(kind => !coverage.kinds[kind]);
 if (!have.length) return null;
 const since = have.map(kind => `${HEALTH_NAMES[kind]} desde el ${dayText(coverage.kinds[kind]!)}`).join('; ');
 return `${since.charAt(0).toUpperCase()}${since.slice(1)}.${missing.length ? ` Sin datos de ${missing.map(kind => HEALTH_NAMES[kind]).join(' ni de ')} en Garmin.` : ''}`;
}
/** Lines shown after a sync started from the card. */
export function healthSummaryLines(health: HealthProgress | null): string[] {
 if (!health?.mode) return [];
 const got = HEALTH_KINDS.filter(kind => health.kinds[kind].days > 0);
 if (health.mode === 'reciente') return [got.length ? `Datos de salud de los últimos días actualizados: ${got.map(kind => HEALTH_NAMES[kind]).join(', ')}.` : 'Sin datos de salud nuevos en los últimos días.'];
 const without = HEALTH_KINDS.filter(kind => !health.kinds[kind].days);
 return [
  got.length ? `Datos de salud: ${got.map(kind => { const s = health.kinds[kind]; return `${HEALTH_NAMES[kind]} (${s.days} ${s.days === 1 ? 'día' : 'días'}${s.oldest ? `, desde el ${dayText(s.oldest)}` : ''})`; }).join('; ')}.` : 'Garmin no ha devuelto datos de salud.',
  without.length ? `Garmin no tiene datos de ${without.map(kind => HEALTH_NAMES[kind]).join(' ni de ')} para tu cuenta; se omiten sin error.` : '',
 ].filter(Boolean);
}
