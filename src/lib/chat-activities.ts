import { z } from 'zod';
import { madridDate } from './calendar-events';
import { addDays, agendaRange } from './chat-agenda';
import { SPORTS, ZONE_NOTE, dayText, durationText, kmText, speedText, sportLabel, sportOf, startText, zoneText, type ActivityDetails, type Sport } from './garmin-activities';

/** Activities sent to the model as documents; totals always cover every matching activity. */
export const MAX_LISTED_ACTIVITIES = 30;
const SPORT_NAMES: Record<Sport, string> = { bici: 'en bici', correr: 'corriendo', caminar: 'caminando', senderismo: 'de senderismo', natacion: 'de natación', fuerza: 'de fuerza', esqui: 'de esquí', otros: 'de otros tipos' };

/** What the classifier says about a question; dates are never taken from the model. */
export const activityAskSchema = z.object({
 activities: z.boolean(),
 sports: z.array(z.enum(SPORTS)).max(SPORTS.length),
 zone: z.string().trim().max(80),
 order: z.enum(['fecha', 'distancia', 'duracion', 'desnivel', 'velocidad']),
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

/** The place words of a question against the start zone of an activity (municipality, comarca, province or Garmin's place name). */
export function inZone(details: ActivityDetails, zone: string) {
 const wanted = normalize(zone).replace(/\b(la |el |los |las )?zona de\b/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
 if (!wanted) return true;
 const where = normalize([details.zone?.municipality, details.zone?.county, details.zone?.province, details.place].filter(Boolean).join(' | '));
 return where.includes(wanted);
}
export function filterActivities(all: StoredActivity[], ask: Pick<ActivityAsk, 'sports' | 'zone'>, range: ActivityRange | null) {
 return all.filter(({ details }) => {
  const day = details.startLocal.slice(0, 10);
  return (!range || (day >= range.from && day <= range.to)) && (!ask.sports.length || ask.sports.includes(sportOf(details.type))) && inZone(details, ask.zone);
 });
}
const BY: Record<ActivityAsk['order'], (d: ActivityDetails) => number> = {
 fecha: d => Date.parse(`${d.startLocal}Z`), distancia: d => d.distance ?? -1, duracion: d => d.duration ?? -1, desnivel: d => d.gain ?? -1, velocidad: d => d.avgSpeed ?? -1,
};
export const sortActivities = (list: StoredActivity[], order: ActivityAsk['order']) => [...list].sort((x, y) => BY[order](y.details) - BY[order](x.details) || y.details.startLocal.localeCompare(x.details.startLocal));

const sum = (list: StoredActivity[], field: (d: ActivityDetails) => number | null) => list.reduce((total, item) => total + (field(item.details) ?? 0), 0);
const round1 = (value: number) => Math.round(value * 10) / 10;
function groups(list: StoredActivity[], keyOf: (d: ActivityDetails) => string | null) {
 const found = new Map<string, StoredActivity[]>();
 for (const item of list) { const key = keyOf(item.details); if (key) found.set(key, [...(found.get(key) ?? []), item]); }
 return [...found].map(([name, items]) => ({ name, activities: items.length, distance_km: round1(sum(items, d => d.distance) / 1000) })).sort((x, y) => y.activities - x.activities || y.distance_km - x.distance_km);
}
const top = (list: StoredActivity[], order: ActivityAsk['order']) => { const [first] = sortActivities(list, order); return first && BY[order](first.details) > 0 ? brief(first) : null; };
const brief = (item: StoredActivity) => ({ document_id: item.id, title: item.title, day: startText(item.details.startLocal), ...(item.details.distance !== null ? { distance: kmText(item.details.distance) } : {}), ...(item.details.duration !== null ? { duration: durationText(item.details.duration) } : {}), ...(item.details.gain !== null ? { elevation_gain: `${Math.round(item.details.gain)} m` } : {}) });

/** Totals worked out in code over every matching activity, so no figure depends on the model adding up. */
export function activityTotals(list: StoredActivity[]) {
 const days = list.map(item => item.details.startLocal.slice(0, 10)).sort();
 return {
  activities: list.length,
  distance_km: round1(sum(list, d => d.distance) / 1000), distance: kmText(sum(list, d => d.distance)),
  duration: durationText(sum(list, d => d.duration)), moving_time: durationText(sum(list, d => d.moving)),
  elevation_gain_m: Math.round(sum(list, d => d.gain)), calories: Math.round(sum(list, d => d.calories)),
  first_day: days[0] ? dayText(days[0]) : null, last_day: days.length ? dayText(days[days.length - 1]!) : null,
  by_sport: groups(list, d => sportLabel(d.type)).slice(0, 12),
  by_start_zone: groups(list, d => d.zone?.municipality ?? null).slice(0, 12),
  by_month: groups(list, d => d.startLocal.slice(0, 7)).sort((x, y) => x.name.localeCompare(y.name)).slice(-24),
  without_start_zone: list.filter(item => !zoneText(item.details.zone)).length,
  longest_by_distance: top(list, 'distancia'), longest_by_duration: top(list, 'duracion'), most_elevation_gain: top(list, 'desnivel'),
 };
}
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
const sportsText = (sports: Sport[]) => sports.length ? ` ${sports.map(sport => SPORT_NAMES[sport]).join(' o ')}` : '';
/** What the filters were, in words, for the model and for the fixed answers. */
export const filterText = (ask: Pick<ActivityAsk, 'sports' | 'zone'>, range: ActivityRange | null) => `actividades${sportsText(ask.sports)}${ask.zone ? ` con inicio en la zona de «${ask.zone}»` : ''}${range ? ` ${range.label}` : ' en todo lo guardado'}`;

export function activityInstructions(options: { listed: number; total: number; order: ActivityAsk['order']; zoned: boolean }) {
 return [
  'Pregunta sobre las actividades deportivas del usuario guardadas en Second Brain desde Garmin Connect (no se consulta Garmin en directo).',
  '`activities.totals` son los totales calculados por la aplicación sobre TODAS las actividades que cumplen `activities.filters`: usa esas cifras tal cual, sin sumar ni recalcular tú, y da siempre las unidades.',
  options.listed < options.total ? `Los documentos son solo ${options.listed} de las ${options.total} actividades que cumplen los filtros, ordenadas por ${options.order} (la primera es la mayor o la más reciente); no digas que son todas.` : `Los documentos son todas las actividades que cumplen los filtros, ordenadas por ${options.order} (la primera es la mayor o la más reciente).`,
  'Responde primero a lo que se pregunta. Nombra cada actividad que menciones con su título y su fecha de inicio, y devuelve en document_ids solo las que menciones. No inventes datos que no vengan (potencia, tiempo atmosférico, recorrido exacto).',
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
