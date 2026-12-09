import { z } from 'zod';
import { BUCKETS, bucketKeys, bucketLabel, bucketOf, isTime, sportsText, type ActivityAsk, type ActivityRange, type TimeBucket } from './chat-activities';
import { MAX_POINTS, MAX_ROWS, type ChatVisual } from './chat-visual';
import { dayText, durationText, kmText } from './garmin-activities';
import type { HealthMetric } from './garmin-health';

/** What the database returns (health_stats): averages and sums over the user's own days, as a whole and per group. */
const figure = z.number().nullable();
const rowSchema = z.object({
 days: z.number(), first_day: z.string().nullable(), last_day: z.string().nullable(),
 sleep: figure, sleep_n: z.number(), deep: figure, light: figure, rem: figure, awake: figure, bed: z.string().nullable(), wake: z.string().nullable(),
 steps: figure, steps_sum: figure, steps_n: z.number(), distance_sum: figure, goal: figure,
 resting: figure, resting_n: z.number(), hr_min: figure, hr_min_n: z.number(), hr_max: figure, hr_max_n: z.number(),
 hrv: figure, hrv_n: z.number(), hrv_weekly: figure, hrv_status: z.string().nullable(),
 vo2: figure, vo2_n: z.number(), vo2_cycling: figure, vo2_cycling_n: z.number(),
 stress: figure, stress_n: z.number(), intensity: figure, intensity_sum: figure, intensity_n: z.number(),
});
export type HealthSums = z.infer<typeof rowSchema>;
export const healthStatsSchema = z.object({ totals: rowSchema, groups: z.array(rowSchema.extend({ key: z.string() })) });
export type HealthStats = z.infer<typeof healthStatsSchema>;
/** sleep_before_activities: the night before each matching activity (the record of the activity's own day). */
export const nightsSchema = z.object({
 activities: z.number(), with_sleep: z.number(), nights: z.number(),
 sleep: figure, deep: figure, light: figure, rem: figure, awake: figure, baseline: figure, baseline_n: z.number(),
 first_day: z.string().nullable(), last_day: z.string().nullable(),
 rows: z.array(z.object({ id: z.string(), title: z.string(), activity: z.unknown(), day: z.string(), distance: figure, sleep_seconds: z.number(), deep_seconds: figure, rem_seconds: figure, bed: z.string().nullable(), wake: z.string().nullable() })),
});
export type NightsResult = z.infer<typeof nightsSchema>;

const GROUPED = { useGrouping: 'always' } as unknown as { useGrouping: boolean };
const one = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, ...GROUPED });
const whole = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, ...GROUPED });
type Field = 'sleep' | 'deep' | 'light' | 'rem' | 'awake' | 'steps' | 'resting' | 'hr_min' | 'hr_max' | 'hrv' | 'vo2' | 'vo2_cycling' | 'stress' | 'intensity';
type Count = 'sleep_n' | 'steps_n' | 'resting_n' | 'hr_min_n' | 'hr_max_n' | 'hrv_n' | 'vo2_n' | 'vo2_cycling_n' | 'stress_n' | 'intensity_n';
interface MetricDef { name: string; title: string; unit: string; field: Field; count: Count; night: boolean; text(value: number): string; chart(value: number): number }
const hours = (seconds: number) => Number((seconds / 3600).toFixed(2));
const sleepPart = (name: string, title: string, field: Field): MetricDef => ({ name, title, unit: 'h', field, count: 'sleep_n', night: true, text: durationText, chart: hours });
const plain = (name: string, title: string, unit: string, field: Field, count: Count, digits = whole): MetricDef => ({ name, title, unit, field, count, night: false, text: value => `${digits.format(value)}${unit === 'pasos' || !unit ? '' : ` ${unit}`}`, chart: value => Number(value.toFixed(digits === whole ? 0 : 1)) });
/** Each daily measure: its unit and the column it is averaged from. Every figure shown is a database average or sum. */
export const HEALTH_METRICS: Record<HealthMetric, MetricDef> = {
 sueno: sleepPart('sueño', 'Sueño medio', 'sleep'),
 sueno_profundo: sleepPart('sueño profundo', 'Sueño profundo medio', 'deep'),
 sueno_ligero: sleepPart('sueño ligero', 'Sueño ligero medio', 'light'),
 sueno_rem: sleepPart('sueño REM', 'Sueño REM medio', 'rem'),
 despierto: sleepPart('tiempo despierto durante la noche', 'Tiempo despierto medio', 'awake'),
 pasos: plain('pasos', 'Pasos diarios de media', 'pasos', 'steps', 'steps_n'),
 pulso_reposo: plain('pulso en reposo', 'Pulso en reposo medio', 'ppm', 'resting', 'resting_n'),
 pulso_minimo: plain('pulso mínimo del día', 'Pulso mínimo diario de media', 'ppm', 'hr_min', 'hr_min_n'),
 pulso_maximo: plain('pulso máximo del día', 'Pulso máximo diario de media', 'ppm', 'hr_max', 'hr_max_n'),
 hrv: plain('HRV de la última noche', 'HRV media', 'ms', 'hrv', 'hrv_n'),
 vo2max: plain('VO2 máx', 'VO2 máx medio', 'ml/kg/min', 'vo2', 'vo2_n', one),
 estres: plain('estrés', 'Estrés medio', 'nivel', 'stress', 'stress_n'),
 intensidad: plain('minutos de intensidad', 'Minutos de intensidad diarios de media', 'min', 'intensity', 'intensity_n'),
};
/** VO2 máx: Garmin gives a generic and a cycling value; the one with more days in the period is used, and named. */
export function metricFor(metric: HealthMetric, totals: HealthSums): MetricDef {
 const def = HEALTH_METRICS[metric];
 return metric === 'vo2max' && totals.vo2_cycling_n > totals.vo2_n ? { ...def, name: 'VO2 máx de ciclismo', title: 'VO2 máx de ciclismo medio', field: 'vo2_cycling', count: 'vo2_cycling_n' } : def;
}

export interface HealthPlan { kind: 'dato' | 'bars' | 'line'; metric: HealthMetric; by: TimeBucket }
/** One figure is text; periods compared are bars; a trend is a line. Health data is always grouped over time. */
export function healthPlan(ask: Pick<ActivityAsk, 'view' | 'healthMetric' | 'by'>): HealthPlan {
 const by = isTime(ask.by) ? ask.by : null;
 if (ask.view === 'comparar') return { kind: 'bars', metric: ask.healthMetric, by: by ?? 'semana' };
 if (ask.view === 'evolucion') return { kind: 'line', metric: ask.healthMetric, by: by ?? 'semana' };
 return { kind: 'dato', metric: ask.healthMetric, by: 'dia' };
}
export const HEALTH_SCOPE = 'Solo consulto los datos de salud de Garmin Connect guardados en Second Brain.';
export const noHealthAnswer = (metric: HealthMetric, range: ActivityRange | null) => `No hay datos de ${HEALTH_METRICS[metric].name} ${range ? range.label : 'guardados'}. ${HEALTH_SCOPE}`;

type Shown = Pick<ChatVisual, 'kind' | 'title' | 'unit' | 'axis' | 'points' | 'columns' | 'rows' | 'rowIds' | 'more'>;
export interface HealthAnswer { text: string; visual: Shown | null; documentIds: string[] }
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const clock = (stamp: string | null) => stamp && stamp.length >= 16 ? stamp.slice(11, 16) : null;
const counted = (n: number, night: boolean) => `${whole.format(n)} ${night ? (n === 1 ? 'noche' : 'noches') : (n === 1 ? 'día' : 'días')} con datos`;
function phases(row: Pick<HealthSums, 'deep' | 'light' | 'rem' | 'awake'>) {
 const parts = [row.deep !== null ? `${durationText(row.deep)} de sueño profundo` : '', row.light !== null ? `${durationText(row.light)} ligero` : '', row.rem !== null ? `${durationText(row.rem)} REM` : '', row.awake !== null ? `${durationText(row.awake)} despierto` : ''].filter(Boolean);
 return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0] ?? '';
}

/**
 * The whole answer about daily health data, written from the database figures alone. `stats` is grouped by day for a
 * single figure and by the plan's bucket for a chart. Null visual means there is nothing to draw.
 */
export function healthAnswer(plan: HealthPlan, stats: HealthStats, range: ActivityRange, today: string): HealthAnswer {
 const def = metricFor(plan.metric, stats.totals), average = stats.totals[def.field], n = stats.totals[def.count];
 if (average === null || !n) return { text: noHealthAnswer(plan.metric, range), visual: null, documentIds: [] };
 const filled = stats.groups.filter(group => group[def.field] !== null);
 const best = filled.reduce((x, y) => (y[def.field] ?? 0) > (x[def.field] ?? 0) ? y : x, filled[0]!), worst = filled.reduce((x, y) => (y[def.field] ?? 0) < (x[def.field] ?? 0) ? y : x, filled[0]!);
 const value = (group: HealthSums) => def.text(group[def.field] ?? 0);

 if (plan.kind === 'dato') {
  const single = n === 1 ? filled[0] : undefined;
  const extremes = filled.length > 1 && best.key !== worst.key
   ? def.night ? ` La noche con más fue la que terminó el ${dayText(best.key)} (${value(best)}) y la de menos, la del ${dayText(worst.key)} (${value(worst)}).` : ` El valor más alto fue el del ${dayText(best.key)} (${value(best)}) y el más bajo, el del ${dayText(worst.key)} (${value(worst)}).`
   : '';
  let text: string;
  if (plan.metric === 'sueno' && single) {
   const bed = clock(single.bed), wake = clock(single.wake), split = phases(single);
   text = `La noche que terminó el ${dayText(single.key)} dormiste **${value(single)}**${split ? `: ${split}` : ''}.${bed && wake ? ` Te acostaste a las ${bed} y te levantaste a las ${wake}.` : ''}`;
  } else if (plan.metric === 'sueno') {
   const split = phases(stats.totals);
   text = `Dormiste de media **${def.text(average)}** por noche ${range.label} (${counted(n, true)})${split ? `: ${split}` : ''}.${extremes}`;
  } else if (plan.metric === 'pasos' || plan.metric === 'intensidad') {
   const sum = plan.metric === 'pasos' ? stats.totals.steps_sum : stats.totals.intensity_sum, unit = plan.metric === 'pasos' ? 'pasos' : 'minutos de intensidad';
   const distance = plan.metric === 'pasos' && stats.totals.distance_sum ? ` y ${kmText(stats.totals.distance_sum)} en total` : '';
   text = single ? `**${whole.format(sum ?? 0)} ${unit}** el ${dayText(single.key)}${distance ? ` (${kmText(stats.totals.distance_sum ?? 0)})` : ''}.` : `**${whole.format(sum ?? 0)} ${unit}** ${range.label} (${counted(n, false)}), una media de **${whole.format(average)}** al día${distance}.${extremes}`;
  } else if (single) {
   text = `${capital(def.name)}: **${value(single)}** ${def.night ? `la noche que terminó el ${dayText(single.key)}` : `el ${dayText(single.key)}`}.`;
  } else {
   text = `${capital(def.name)}: media de **${def.text(average)}**${def.night ? ' por noche' : ''} ${range.label} (${counted(n, def.night)}).${extremes}`;
  }
  const last = filled[filled.length - 1];
  if (plan.metric === 'vo2max' && !single && last) text += ` El último registrado es ${value(last)} (${dayText(last.key)}).`;
  if (plan.metric === 'hrv' && stats.totals.hrv_status) text += ` Estado más reciente según Garmin: «${stats.totals.hrv_status}».`;
  return { text, visual: null, documentIds: [] };
 }

 const by = plan.by, names = BUCKETS[by], found = new Map(stats.groups.map(group => [group.key, group]));
 const keys = bucketKeys(range.from, range.to, by).slice(-MAX_POINTS);
 const oneYear = keys[0]?.slice(0, 4) === keys[keys.length - 1]?.slice(0, 4);
 const label = (key: string) => bucketLabel(key, by, oneYear);
 const points = keys.map(key => { const group = found.get(key), raw = group ? group[def.field] : null; return { label: label(key), value: raw === null ? null : def.chart(raw), text: raw === null ? 'sin datos' : def.text(raw) }; });
 if (!points.some(point => point.value !== null)) return { text: noHealthAnswer(plan.metric, range), visual: null, documentIds: [] };
 const lead = `${capital(def.name)}: media de **${def.text(average)}**${def.night ? ' por noche' : by !== 'dia' && (plan.metric === 'pasos' || plan.metric === 'intensidad') ? ' al día' : ''} ${range.label} (${counted(n, def.night)}).`;
 const detail = filled.length > 1 && best.key !== worst.key ? `${names.the} con el valor más alto fue ${names.of(label(best.key))} (${value(best)}) y con el más bajo, ${names.of(label(worst.key))} (${value(worst)}).` : '';
 const open = by !== 'dia' && bucketOf(today, by) === keys[keys.length - 1] ? `${names.the} actual aún está en curso.` : '';
 return { text: [lead, detail, open].filter(Boolean).join(' '), documentIds: [], visual: { kind: plan.kind === 'line' ? 'line' : 'bars', title: `${def.title} ${names.per} (${def.unit})`, unit: def.unit, axis: names.axis, points, columns: [], rows: [], more: 0 } };
}

const shortDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
/** "actividades en bici de más de 100 km": what the crossed activities are, in words. */
export const crossedText = (ask: Pick<ActivityAsk, 'sports' | 'minKm'>) => `actividades${sportsText(ask.sports)}${ask.minKm > 0 ? ` de más de ${one.format(ask.minKm)} km` : ''}`;
/** Sleep the night before each matching activity: the averages in text and one row per activity, at most ten. */
export function nightsAnswer(result: NightsResult, ask: Pick<ActivityAsk, 'sports' | 'minKm'>, range: ActivityRange | null): HealthAnswer {
 const what = crossedText(ask), where = range ? range.label : 'en todo lo guardado';
 if (!result.activities) return { text: `No he encontrado ${what} ${where}. Solo consulto lo guardado en Second Brain desde Garmin Connect.`, visual: null, documentIds: [] };
 if (!result.nights || result.sleep === null) return { text: `Hay ${whole.format(result.activities)} ${what} ${where}, pero no hay datos de sueño de la noche anterior a ninguna. ${HEALTH_SCOPE}`, visual: null, documentIds: [] };
 const split = phases(result);
 const minutes = result.baseline !== null ? Math.round((result.sleep - result.baseline) / 60) : 0;
 const compared = result.baseline !== null && result.baseline_n > result.nights
  ? ` Tu media en todas las noches con datos del mismo periodo es de ${durationText(result.baseline)}${minutes ? `: ${Math.abs(minutes)} min ${minutes < 0 ? 'menos' : 'más'} antes de esas actividades` : ''}.` : '';
 const missing = result.activities - result.with_sleep;
 const text = `La noche antes de tus ${whole.format(result.activities)} ${what} ${where} dormiste de media **${durationText(result.sleep)}** (${counted(result.nights, true)})${split ? `: ${split}` : ''}.${compared}${missing > 0 ? ` De ${whole.format(missing)} no hay datos de sueño.` : ''} La noche anterior es la que termina la mañana de la actividad.`;
 const rows = result.rows.slice(0, MAX_ROWS);
 const cell = (seconds: number | null) => seconds === null ? '—' : durationText(seconds);
 return {
  text, documentIds: rows.map(row => row.id),
  visual: {
   kind: 'table', title: capital(`sueño la noche antes de ${what}`), unit: '', axis: '', points: [],
   // Sleep comes right after the name, so it is in view on a phone without scrolling the table.
   columns: ['Actividad', 'Sueño', 'Fecha', 'Distancia', 'Profundo', 'REM', 'Se acostó', 'Se levantó'],
   rows: rows.map(row => [row.title, cell(row.sleep_seconds), shortDay.format(new Date(`${row.day}T12:00:00Z`)), row.distance !== null ? `${one.format(row.distance / 1000)} km` : '—', cell(row.deep_seconds), cell(row.rem_seconds), clock(row.bed) ?? '—', clock(row.wake) ?? '—']),
   rowIds: rows.map(row => row.id), more: Math.max(0, result.with_sleep - rows.length),
  },
 };
}
