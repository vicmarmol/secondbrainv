import { z } from 'zod';
import { madridDate } from './calendar-events';
import { addDays, agendaRange } from './chat-agenda';
import { MAX_POINTS, MAX_ROWS, type ChatVisual } from './chat-visual';
import { HEALTH_ASK_KEYS } from './garmin-health';
import { SPORTS, ZONE_NOTE, activityDetailsOf, dayText, durationText, kmText, speedText, sportLabel, sportOf, startText, zoneText, type ActivityDetails, type Sport } from './garmin-activities';

/** Activities sent to the model as documents for a single-figure answer; totals always cover every matching activity. */
export const MAX_LISTED_ACTIVITIES = 10;
const SPORT_NAMES: Record<Sport, string> = { bici: 'en bici', correr: 'corriendo', caminar: 'caminando', senderismo: 'de senderismo', natacion: 'de natación', fuerza: 'de fuerza', esqui: 'de esquí', otros: 'de otros tipos' };

export const METRIC_KEYS = ['distancia', 'duracion', 'desnivel', 'actividades', 'pulso', 'velocidad', 'calorias'] as const;
export type Metric = typeof METRIC_KEYS[number];
/** What the classifier says about a question; dates are never taken from the model. */
export const activityAskSchema = z.object({
 activities: z.boolean(),
 sports: z.array(z.enum(SPORTS)).max(SPORTS.length),
 zone: z.string().trim().max(80),
 order: z.enum(['fecha', 'distancia', 'duracion', 'desnivel', 'velocidad', 'pulso']),
 /** How the answer is shown: one figure, periods compared, a trend, a split between categories, a ranking or a listing. */
 view: z.enum(['dato', 'comparar', 'evolucion', 'reparto', 'ranking', 'listado']),
 metric: z.enum(METRIC_KEYS),
 by: z.enum(['dia', 'semana', 'mes', 'año', 'deporte', 'zona']),
 cumulative: z.boolean(),
 /** Rows asked for in a ranking or listing ("las 5 salidas…"); clamped to the table size in code. */
 limit: z.number(),
 /** Daily health data (sleep, steps, resting heart rate, VO2 máx…) instead of activities, and which measure («hrv» only to answer that there is none). */
 health: z.boolean(), healthMetric: z.enum(HEALTH_ASK_KEYS),
 /** Sleep crossed with activities ("las noches antes de mis salidas de más de 100 km") and their minimum distance in km (0: none). */
 nightsBefore: z.boolean(), minKm: z.number(),
});
export type ActivityAsk = z.infer<typeof activityAskSchema>;
export interface ActivityRange { from: string; to: string; label: string }
export interface StoredActivity { id: string; title: string; details: ActivityDetails }

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const span = (from: string, to: string, label?: string): ActivityRange => ({ from, to, label: label ?? (from === to ? `el ${dayText(from)}` : `del ${dayText(from)} al ${dayText(to)}`) });
const firstOf = (year: number, month: number) => new Date(Date.UTC(year, month, 1, 12)).toISOString().slice(0, 10);
const lastOf = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0, 12)).toISOString().slice(0, 10);

/**
 * The period a question about activities names, always looking back from today in Spain: este año, el año pasado,
 * en 2024, este mes, en marzo (the last March gone), los últimos 30 días, la semana pasada, ayer… Null means "all the history".
 */
export function activityRange(question: string, now: Date): ActivityRange | null {
 const text = normalize(question).replace(/[^\p{L}\p{N}/\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
 const today = madridDate(now);
 const [year = 0, month = 1] = today.split('-').map(Number);
 if (/\b(ano pasado|pasado ano|ano anterior)\b/.test(text)) return span(`${year - 1}-01-01`, `${year - 1}-12-31`, `en ${year - 1}`);
 if (/\b(este ano|del ano|de este ano|en el ano|llevo de ano|llevamos de ano|va de ano|durante el ano)\b/.test(text)) return span(`${year}-01-01`, today, `en ${year}, hasta hoy`);
 const last = /\bultim[oa]s? (?:(\d{1,3}) )?(dia|semana|mes|ano)(?:s|es)?\b/.exec(text);
 if (last) {
  const amount = Number(last[1] ?? 1), unit = last[2];
  if (unit === 'mes' || unit === 'ano') {
   const back = new Date(Date.UTC(year - (unit === 'ano' ? amount : 0), month - 1 - (unit === 'mes' ? amount : 0), Number(today.slice(8, 10)), 12));
   return span(addDays(back.toISOString().slice(0, 10), 1), today);
  }
  return span(addDays(today, -(amount * (unit === 'semana' ? 7 : 1)) + 1), today);
 }
 // A day and month ("el 5 de marzo") is a single day: the shared date rules handle it below.
 if (!new RegExp(`\\b\\d{1,2} de (?:${MONTHS.join('|')}|setiembre)\\b`).test(text)) {
  const named = new RegExp(`\\b(?:en|de|del|durante|todo) (?:el mes de )?(${MONTHS.join('|')}|setiembre)(?: (?:de|del) (\\d{4}))?\\b`).exec(text);
  if (named) {
   const at = named[1] === 'setiembre' ? 8 : MONTHS.indexOf(named[1]!);
   // Without a year it is the last such month that has started.
   const of = named[2] ? Number(named[2]) : at > month - 1 ? year - 1 : year;
   const to = lastOf(of, at);
   return span(firstOf(of, at), to > today && firstOf(of, at) <= today ? today : to, `en ${MONTHS[at]} de ${of}`);
  }
  const only = /\b(?:en|de|del|durante) (20\d{2})\b/.exec(text);
  if (only) { const of = Number(only[1]); return span(`${of}-01-01`, of === year ? today : `${of}-12-31`, `en ${of}`); }
 }
 if (/\beste mes\b/.test(text)) return span(firstOf(year, month - 1), today, 'este mes');
 const shared = agendaRange(question, now);
 // Activities are always in the past: a date still to come names nothing.
 return shared && shared.from <= today ? span(shared.from, shared.to > today ? today : shared.to, shared.from === shared.to ? shared.label : undefined) : null;
}


/** The place words of a question, as the database compares them with the start zone (municipality, comarca, province or Garmin's place name). */
export const zoneWords = (zone: string) => normalize(zone).replace(/\b(la |el |los |las )?zona de\b/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** What the database returns (activity_stats): sums over every matching activity, the same sums per group, and the first rows in the order asked. */
const figure = z.number().nullable();
const sums = { activities: z.number(), distance: figure, duration: figure, moving: figure, gain: figure, calories: figure, hr_x: figure, hr_t: figure, sp_d: figure, sp_t: figure };
export const activityStatsSchema = z.object({
 totals: z.object({ ...sums, first_day: z.string().nullable(), last_day: z.string().nullable(), without_zone: z.number() }),
 groups: z.array(z.object({ key: z.string(), ...sums })),
 top: z.array(z.object({ id: z.string(), title: z.string(), activity: z.unknown() })),
});
export type ActivityStats = z.infer<typeof activityStatsSchema>;
type Sums = Omit<ActivityStats['groups'][number], 'key'>;
const NOTHING: Sums = { activities: 0, distance: null, duration: null, moving: null, gain: null, calories: null, hr_x: null, hr_t: null, sp_d: null, sp_t: null };
const add = (x: number | null, y: number | null) => x === null && y === null ? null : (x ?? 0) + (y ?? 0);
const merge = (x: Sums, y: Sums): Sums => ({ activities: x.activities + y.activities, distance: add(x.distance, y.distance), duration: add(x.duration, y.duration), moving: add(x.moving, y.moving), gain: add(x.gain, y.gain), calories: add(x.calories, y.calories), hr_x: add(x.hr_x, y.hr_x), hr_t: add(x.hr_t, y.hr_t), sp_d: add(x.sp_d, y.sp_d), sp_t: add(x.sp_t, y.sp_t) });

/** Thousands separator also for four-digit figures (1.165,3 km); the typed options predate the «always» value. */
const GROUPED = { useGrouping: 'always' } as unknown as { useGrouping: boolean };
const one = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, ...GROUPED });
const whole = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0, ...GROUPED });
/**
 * Each thing that can be measured: its unit and how it is read from the database sums. Heart rate is the average weighted
 * by duration and speed is distance over moving time, so a group's value is never an average of averages.
 */
export const METRICS: Record<Metric, { name: string; title: string; unit: string; additive: boolean; digits: Intl.NumberFormat; value(s: Sums): number | null }> = {
 distancia: { name: 'distancia', title: 'Distancia', unit: 'km', additive: true, digits: one, value: s => (s.distance ?? 0) / 1000 },
 duracion: { name: 'tiempo', title: 'Tiempo', unit: 'h', additive: true, digits: one, value: s => (s.duration ?? 0) / 3600 },
 desnivel: { name: 'desnivel positivo', title: 'Desnivel positivo', unit: 'm', additive: true, digits: whole, value: s => s.gain ?? 0 },
 actividades: { name: 'actividades', title: 'Actividades', unit: 'actividades', additive: true, digits: whole, value: s => s.activities },
 calorias: { name: 'calorías', title: 'Calorías', unit: 'kcal', additive: true, digits: whole, value: s => s.calories ?? 0 },
 pulso: { name: 'pulso medio', title: 'Pulso medio', unit: 'ppm', additive: false, digits: whole, value: s => s.hr_t ? (s.hr_x ?? 0) / s.hr_t : null },
 velocidad: { name: 'velocidad media', title: 'Velocidad media', unit: 'km/h', additive: false, digits: one, value: s => s.sp_t ? ((s.sp_d ?? 0) / s.sp_t) * 3.6 : null },
};
const round = (metric: Metric, value: number) => Number(value.toFixed(METRICS[metric].digits === whole ? 0 : 1));
export const metricText = (metric: Metric, value: number) => `${METRICS[metric].digits.format(value)} ${METRICS[metric].unit}`;

/** Totals as the model reads them for a single-figure answer: database sums, only formatted. */
export function promptTotals(stats: ActivityStats) {
 const t = stats.totals, hr = METRICS.pulso.value(t), speed = METRICS.velocidad.value(t);
 const bySport = new Map<string, Sums>();
 for (const { key, ...group } of stats.groups) bySport.set(sportLabel(key), merge(bySport.get(sportLabel(key)) ?? NOTHING, group));
 return {
  activities: t.activities, distance: kmText(t.distance ?? 0), duration: durationText(t.duration ?? 0), moving_time: durationText(t.moving ?? 0),
  elevation_gain: `${whole.format(t.gain ?? 0)} m`, calories: `${whole.format(t.calories ?? 0)} kcal`,
  ...(hr !== null ? { average_heart_rate: metricText('pulso', hr) } : {}), ...(speed !== null ? { average_speed: metricText('velocidad', speed) } : {}),
  first_day: t.first_day ? dayText(t.first_day) : null, last_day: t.last_day ? dayText(t.last_day) : null, without_start_zone: t.without_zone,
  by_type: [...bySport].map(([name, s]) => ({ name, activities: s.activities, distance: kmText(s.distance ?? 0), duration: durationText(s.duration ?? 0) })).sort((x, y) => y.activities - x.activities).slice(0, 12),
 };
}
export const storedActivities = (stats: ActivityStats): StoredActivity[] => stats.top.flatMap(row => { const details = activityDetailsOf(row.activity); return details ? [{ id: row.id, title: row.title, details }] : []; });

/** An activity as the model sees it. Never coordinates. */
export function promptActivity(item: StoredActivity) {
 const d = item.details, zone = zoneText(d.zone);
 return {
  document_id: item.id, title: item.title, type: sportLabel(d.type), start: startText(d.startLocal),
  ...(d.distance !== null ? { distance: kmText(d.distance) } : {}), ...(d.duration !== null ? { duration: durationText(d.duration) } : {}), ...(d.moving !== null ? { moving_time: durationText(d.moving) } : {}),
  ...(d.gain !== null ? { elevation_gain: `${Math.round(d.gain)} m` } : {}), ...(d.loss !== null ? { elevation_loss: `${Math.round(d.loss)} m` } : {}),
  ...(d.avgSpeed !== null ? { average_speed: speedText(d.avgSpeed) } : {}), ...(d.maxSpeed !== null ? { max_speed: speedText(d.maxSpeed) } : {}),
  ...(d.avgHr !== null ? { average_heart_rate: Math.round(d.avgHr) } : {}), ...(d.maxHr !== null ? { max_heart_rate: Math.round(d.maxHr) } : {}),
  ...(d.cadence !== null ? { cadence: Math.round(d.cadence) } : {}), ...(d.calories !== null ? { calories: Math.round(d.calories) } : {}), ...(d.steps !== null ? { steps: Math.round(d.steps) } : {}),
  ...(zone ? { start_zone: zone } : {}), ...(d.favorite ? { favorite: true } : {}), ...(d.description ? { description: d.description.slice(0, 400) } : {}),
 };
}
export const sportsText = (sports: Sport[]) => sports.length ? ` ${sports.map(sport => SPORT_NAMES[sport]).join(' o ')}` : '';
/** What the filters were, in words, for the model and for the fixed answers. */
export const filterText = (ask: Pick<ActivityAsk, 'sports' | 'zone'>, range: ActivityRange | null) => `actividades${sportsText(ask.sports)}${ask.zone ? ` con inicio en la zona de «${ask.zone}»` : ''}${range ? ` ${range.label}` : ' en todo lo guardado'}`;

export function activityInstructions(options: { listed: number; total: number; order: ActivityAsk['order']; zoned: boolean }) {
 return [
  'Pregunta sobre las actividades deportivas del usuario guardadas en Second Brain desde Garmin Connect (no se consulta Garmin en directo).',
  '`activities.totals` son los totales calculados con una consulta a la base de datos sobre TODAS las actividades que cumplen `activities.filters`: usa esas cifras tal cual, sin sumar, restar, promediar ni recalcular tú, y da siempre las unidades. Si la cifra que se pide no está en `activities.totals` ni en una actividad concreta, di que no puedes calcularla; no la estimes.',
  'Responde SOLO con el dato pedido, en una o dos frases claras y breves, sin listas ni tablas y sin enumerar actividades que no se hayan pedido. No menciones la fecha de sincronización ni repitas el periodo con fechas exactas: la aplicación los muestra debajo.',
  options.listed < options.total ? `Los documentos son solo ${options.listed} de las ${options.total} actividades que cumplen los filtros, ordenadas por ${options.order} (la primera es la mayor o la más reciente); no digas que son todas.` : `Los documentos son todas las actividades que cumplen los filtros, ordenadas por ${options.order} (la primera es la mayor o la más reciente).`,
  'Nombra cada actividad que menciones con su título y su fecha de inicio, y devuelve en document_ids solo las que menciones. No inventes datos que no vengan (potencia, tiempo atmosférico, recorrido exacto).',
  options.zoned ? `Las zonas son las del punto de inicio de cada actividad, no las de todo el recorrido. Dilo en la respuesta con esta frase, tal cual: «${ZONE_NOTE}»` : 'Si hablas de zonas o lugares, aclara que son los del punto de inicio de cada actividad, no los de todo el recorrido.',
  'No hay roles ni contradicciones entre actividades: relation «ninguna», conflicts y difference vacíos.',
 ].join(' ');
}
/** Fixed answer when nothing matches; when a zone was asked, it names the start zones the user does have. */
export function noActivitiesAnswer(ask: Pick<ActivityAsk, 'sports' | 'zone'>, range: ActivityRange | null, zones: { name: string; activities: number }[]) {
 const base = `No he encontrado ${filterText(ask, range)}. Solo consulto las actividades de Garmin Connect guardadas en Second Brain.`;
 if (!ask.zone) return base;
 const known = zones.slice(0, 8).map(zone => `${zone.name} (${zone.activities})`).join(', ');
 return `${base} ${ZONE_NOTE}${known ? ` Las zonas de inicio que más aparecen son: ${known}.` : ''}`;
}

// ---- How the answer is shown ----
export type TimeBucket = 'dia' | 'semana' | 'mes' | 'año';
export type GroupBy = TimeBucket | 'deporte' | 'zona';
const TIME: readonly string[] = ['dia', 'semana', 'mes', 'año'];
export const isTime = (by: GroupBy): by is TimeBucket => TIME.includes(by);
export interface ActivityPlan { kind: 'dato' | 'bars' | 'line' | 'hbars' | 'table'; metric: Metric; by: GroupBy; cumulative: boolean; order: ActivityAsk['order']; limit: number }
/**
 * The presentation a question gets: one figure is text only; periods or sports compared are vertical bars; a trend is a
 * line (always over time); a split between categories is horizontal bars (never over time); rankings and listings are a table.
 */
export function activityPlan(ask: Pick<ActivityAsk, 'view' | 'metric' | 'by' | 'cumulative' | 'order' | 'limit'>): ActivityPlan {
 const limit = Math.min(MAX_ROWS, Math.max(1, Math.round(ask.limit) || MAX_ROWS));
 const base = { metric: ask.metric, cumulative: false, order: ask.order, limit };
 if (ask.view === 'ranking' || ask.view === 'listado') return { ...base, kind: 'table', by: 'deporte' };
 if (ask.view === 'comparar') return { ...base, kind: 'bars', by: ask.by };
 if (ask.view === 'evolucion') return { ...base, kind: 'line', by: isTime(ask.by) ? ask.by : 'mes', cumulative: ask.cumulative && METRICS[ask.metric].additive };
 if (ask.view === 'reparto') return { ...base, kind: 'hbars', by: isTime(ask.by) ? 'deporte' : ask.by };
 return { ...base, kind: 'dato', by: 'deporte' };
}
const monday = (day: string) => addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
export const bucketOf = (day: string, by: TimeBucket) => by === 'dia' ? day : by === 'semana' ? monday(day) : by === 'mes' ? day.slice(0, 7) : day.slice(0, 4);
const nextBucket = (key: string, by: TimeBucket) => {
 if (by === 'dia') return addDays(key, 1);
 if (by === 'semana') return addDays(key, 7);
 if (by === 'año') return String(Number(key) + 1);
 const [year = 0, month = 1] = key.split('-').map(Number);
 return month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
};
/** Every bucket of a period, also the empty ones, so a week without activities shows as zero instead of vanishing. */
export function bucketKeys(from: string, to: string, by: TimeBucket) {
 const keys: string[] = [], last = bucketOf(to, by);
 for (let key = bucketOf(from, by); key <= last && keys.length <= 5000; key = nextBucket(key, by)) keys.push(key);
 return keys;
}
/** The bucket asked for, made coarser until the chart fits its points. */
export function fitBucket(from: string, to: string, by: TimeBucket): TimeBucket {
 const order: TimeBucket[] = ['dia', 'semana', 'mes', 'año'];
 let at = order.indexOf(by);
 while (at < order.length - 1 && bucketKeys(from, to, order[at]!).length > MAX_POINTS) at++;
 return order[at]!;
}
/**
 * "Las últimas 8 semanas" compared week by week is eight whole calendar weeks (Monday to Sunday) ending with the current
 * one, and "los últimos 6 meses" month by month is six calendar months, so no bar is a cut-off stub at the start.
 */
export function chartRange(question: string, range: ActivityRange | null, by: GroupBy, now: Date): ActivityRange | null {
 const text = normalize(question);
 const last = /\bultim[oa]s? (?:(\d{1,3}) )?(semana|mes)(?:s|es)?\b/.exec(text);
 if (!last || !range) return range;
 const amount = Math.max(1, Number(last[1] ?? 1)), today = madridDate(now);
 if (last[2] === 'semana' && by === 'semana') { const from = addDays(monday(today), -(amount - 1) * 7); return { from, to: today, label: `en las últimas ${amount} semanas (del ${dayText(from)} al ${dayText(today)})` }; }
 if (last[2] === 'mes' && by === 'mes') {
  const [year = 0, month = 1] = today.split('-').map(Number);
  const from = firstOf(year, month - amount);
  return { from, to: today, label: `en los últimos ${amount} meses (del ${dayText(from)} al ${dayText(today)})` };
 }
 return range;
}
const shortDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const shortMonth = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short', year: 'numeric' });
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const onlyMonth = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', month: 'short' });
/** Months carry their year only when the chart spans more than one, so «ene 26» is never read as a day. */
export const bucketLabel = (key: string, by: TimeBucket, oneYear: boolean) => by === 'año' ? key : by === 'mes' ? (oneYear ? onlyMonth : shortMonth).format(noon(`${key}-01`)) : shortDay.format(noon(key));
export const BUCKETS: Record<TimeBucket, { axis: string; per: string; the: string; least: string; of: (label: string) => string }> = {
 dia: { axis: 'Día', per: 'por día', the: 'El día', least: 'el de menos', of: label => `el ${label}` },
 semana: { axis: 'Semana (empieza el lunes indicado)', per: 'por semana', the: 'La semana', least: 'la de menos', of: label => `la del ${label}` },
 mes: { axis: 'Mes', per: 'por mes', the: 'El mes', least: 'el de menos', of: label => label },
 año: { axis: 'Año', per: 'por año', the: 'El año', least: 'el de menos', of: label => label },
};
const SPORT_TITLES: Record<Sport, string> = { bici: 'Bici', correr: 'Correr', caminar: 'Caminar', senderismo: 'Senderismo', natacion: 'Natación', fuerza: 'Fuerza', esqui: 'Esquí', otros: 'Otros' };
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const counted = (count: number, filters: string) => `${whole.format(count)} ${count === 1 ? filters.replace(/^actividades/, 'actividad') : filters}`;
type Shown = Pick<ChatVisual, 'kind' | 'title' | 'unit' | 'axis' | 'points' | 'columns' | 'rows' | 'rowIds' | 'more'>;
export interface ShownAnswer { text: string; visual: Shown | null; documentIds: string[] }
const point = (metric: Metric, label: string, value: number | null) => ({ label, value: value === null ? null : round(metric, value), text: value === null ? 'sin datos' : metricText(metric, value) });

/**
 * The whole answer for a chart or a table, written from the database figures alone: a conclusion in one or two sentences
 * and what is drawn under it. Null visual means there is nothing to draw and the text says so.
 */
export function shownAnswer(plan: ActivityPlan, ask: Pick<ActivityAsk, 'sports' | 'zone'>, stats: ActivityStats, range: ActivityRange, today: string): ShownAnswer {
 const metric = METRICS[plan.metric], filters = filterText(ask, range), total = metric.value(stats.totals);
 const what = `${sportsText(ask.sports)}${ask.zone ? ` desde ${ask.zone}` : ''}`;
 const lead = metric.additive
  ? plan.metric === 'actividades' ? `**${counted(stats.totals.activities, filters)}**.` : `**${metricText(plan.metric, total ?? 0)}** en ${counted(stats.totals.activities, filters)}.`
  : total === null ? '' : `${capital(metric.name)} de **${metricText(plan.metric, total)}** en ${counted(stats.totals.activities, filters)}.`;
 const noData = { text: `Hay ${counted(stats.totals.activities, filters)}, pero ninguna tiene datos de ${metric.name}, así que no hay nada que dibujar.`, visual: null, documentIds: [] };

 if (plan.kind === 'table') {
  const BY: Record<ActivityAsk['order'], (d: ActivityDetails) => number | null> = { fecha: () => 1, distancia: d => d.distance, duracion: d => d.duration, desnivel: d => d.gain, velocidad: d => d.avgSpeed, pulso: d => d.avgHr };
  const order = plan.order, isRanking = order !== 'fecha';
  const rows = storedActivities(stats).filter(item => (BY[order](item.details) ?? 0) > 0).slice(0, plan.limit);
  if (!rows.length) return noData;
  // The measure the ranking is ordered by comes first, so it is in view on a phone without scrolling the table.
  const measures: { order: ActivityAsk['order']; name: string; cell(d: ActivityDetails): string }[] = [
   { order: 'distancia', name: 'Distancia', cell: d => d.distance !== null ? `${one.format(d.distance / 1000)} km` : '—' },
   { order: 'duracion', name: 'Tiempo', cell: d => d.duration !== null ? durationText(d.duration) : '—' },
   { order: 'desnivel', name: 'Desnivel +', cell: d => d.gain !== null ? `${whole.format(d.gain)} m` : '—' },
   ...(order === 'velocidad' ? [{ order, name: 'Velocidad media', cell: (d: ActivityDetails) => d.avgSpeed !== null ? speedText(d.avgSpeed) : '—' }] : []),
   ...(order === 'pulso' ? [{ order, name: 'Pulso medio', cell: (d: ActivityDetails) => d.avgHr !== null ? `${whole.format(d.avgHr)} ppm` : '—' }] : []),
  ];
  const shown = [...measures.filter(m => m.order === order), ...measures.filter(m => m.order !== order)];
  const columns = ['Actividad', 'Fecha', ...shown.map(m => m.name), ...(ask.zone ? ['Zona de inicio'] : [])];
  const cells = ({ title, details: d }: StoredActivity) => [title, `${shortDay.format(noon(d.startLocal.slice(0, 10)))} ${d.startLocal.slice(0, 4)}`, ...shown.map(m => m.cell(d)), ...(ask.zone ? [zoneText(d.zone) || d.place || '—'] : [])];
  const more = Math.max(0, stats.totals.activities - rows.length), first = rows[0]!;
  const text = isRanking
   ? `${rows.length === 1 ? 'La actividad' : `Las ${rows.length} actividades`} con más ${ORDER_NAMES[order]} entre ${counted(stats.totals.activities, filters)}. La primera es «${first.title}» (${dayText(first.details.startLocal)}): ${shown[0]!.cell(first.details)}.`
   : `Hay ${counted(stats.totals.activities, filters)}.${more ? ` Estas son las ${rows.length} más recientes.` : ''}`;
  return { text, documentIds: rows.map(row => row.id), visual: { kind: 'table', title: isRanking ? `${capital(`actividades${what}`)} con más ${ORDER_NAMES[order]}` : capital(`actividades${what}`), unit: '', axis: '', points: [], columns, rows: rows.map(cells), rowIds: rows.map(row => row.id), more } };
 }

 if (isTime(plan.by)) {
  const by = plan.by, names = BUCKETS[by], found = new Map(stats.groups.map(({ key, ...group }) => [key, group]));
  let running = 0;
  const keys = bucketKeys(range.from, range.to, by).slice(-MAX_POINTS);
  const oneYear = keys[0]?.slice(0, 4) === keys[keys.length - 1]?.slice(0, 4);
  const points = keys.map(key => {
   const group = found.get(key), value = group ? metric.value(group) : metric.additive ? 0 : null;
   if (plan.cumulative) running += value ?? 0;
   return point(plan.metric, bucketLabel(key, by, oneYear), plan.cumulative ? running : value);
  });
  const filled = points.filter(p => p.value !== null);
  if (!filled.length || filled.every(p => p.value === 0)) return noData;
  const best = filled.reduce((x, y) => (y.value ?? 0) > (x.value ?? 0) ? y : x), worst = filled.reduce((x, y) => (y.value ?? 0) < (x.value ?? 0) ? y : x);
  const open = by !== 'dia' && bucketOf(today, by) === keys[keys.length - 1] ? `${names.the} actual aún está en curso.` : '';
  const detail = plan.cumulative
   ? `El acumulado pasa de ${filled[0]!.text} (${names.of(filled[0]!.label)}) a ${filled[filled.length - 1]!.text}.`
   : filled.length === 1 ? '' : `${names.the} con ${metric.additive ? 'más' : 'el valor más alto de'} ${metric.name} fue ${names.of(best.label)} (${best.text}) y ${metric.additive ? names.least : 'el más bajo'}, ${names.of(worst.label)} (${worst.text}).`;
  const title = `${plan.cumulative ? `Acumulado de ${metric.name}` : metric.title} ${names.per}${what} (${metric.unit})`;
  return { text: [lead, detail, open].filter(Boolean).join(' '), documentIds: [], visual: { kind: plan.kind === 'line' ? 'line' : 'bars', title, unit: metric.unit, axis: names.axis, points, columns: [], rows: [], more: 0 } };
 }

 // Categories: sport families (the database groups by Garmin type; families are merged here) or start zones.
 const merged = new Map<string, Sums>();
 for (const { key, ...group } of stats.groups) { const name = plan.by === 'deporte' ? SPORT_TITLES[sportOf(key)] : key; merged.set(name, merge(merged.get(name) ?? NOTHING, group)); }
 const ranked = [...merged].map(([label, group]) => ({ label, value: metric.value(group) })).filter(item => item.value !== null && item.value > 0).sort((x, y) => (y.value ?? 0) - (x.value ?? 0));
 if (!ranked.length) return noData;
 const kept = ranked.slice(0, MAX_ROWS), rest = ranked.slice(MAX_ROWS);
 const points = kept.map(item => point(plan.metric, item.label, item.value));
 if (rest.length && metric.additive) points.push(point(plan.metric, plan.by === 'deporte' ? 'Resto' : 'Otras zonas', rest.reduce((sum, item) => sum + (item.value ?? 0), 0)));
 const top = points[0]!, share = metric.additive && total ? ` (${whole.format(((top.value ?? 0) / total) * 100)} % del total)` : '';
 const detail = points.length === 1 ? `Todo corresponde a ${top.label}.` : `${top.label} es ${plan.by === 'deporte' ? 'el deporte' : 'la zona de inicio'} con ${metric.additive ? 'más' : 'el valor más alto de'} ${metric.name}: ${top.text}${share}.`;
 const without = plan.by === 'zona' && stats.totals.without_zone ? ` ${whole.format(stats.totals.without_zone)} no tienen zona de inicio y no aparecen en el gráfico.` : '';
 return { text: [lead, detail + without].filter(Boolean).join(' '), documentIds: [], visual: { kind: plan.kind === 'hbars' ? 'hbars' : 'bars', title: `${metric.title} por ${plan.by === 'deporte' ? 'deporte' : 'zona de inicio'}${what} (${metric.unit})`, unit: metric.unit, axis: plan.by === 'deporte' ? 'Deporte' : 'Zona de inicio', points, columns: [], rows: [], more: 0 } };
}
const ORDER_NAMES: Record<ActivityAsk['order'], string> = { fecha: 'recientes', distancia: 'distancia', duracion: 'tiempo', desnivel: 'desnivel positivo', velocidad: 'velocidad media', pulso: 'pulso medio' };
