import { z } from 'zod';
import { madridDate } from './calendar-events';
import { addDays, madridMidnight } from './chat-agenda';
import { GarminError, GarminExpiredError } from './garmin';
import { healthProgressSchema } from './garmin-health';

/** Garmin Connect Personal API, activity list only (no detail, no .FIT files). Read-only. */
export const GARMIN_ACTIVITIES_URL = 'https://personal.connectapi.garmin.com/activitylist-service/activities/search/activities';
export const PAGE_SIZE = 99;
/** Pause between two pages asked to Garmin. */
export const PAGE_PAUSE_MS = 1000;
/** A daily sync looks this many days before the last one, for activities uploaded late or edited. */
export const LATE_DAYS = 3;
/** The automatic sync runs once a day, from this hour in Spain (low activity). */
export const AUTO_SYNC_HOUR = 4;
/** "Sincronizar ahora": once per hour and user. */
export const MANUAL_EVERY_MS = 3_600_000;
/** Bumped when the stored fields change, so existing activities are rewritten on the next sync. */
export const ACTIVITY_VERSION = 'garmin-1';
export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
/** OpenStreetMap asks every client to identify itself. */
export const GEOCODE_USER_AGENT = 'SecondBrain/1.0 (https://secondbrainv.lovable.app)';
export const ZONE_NOTE = 'La zona de cada actividad es la de su punto de inicio, no la de todo el recorrido.';
export const LIMIT_TEXT = {
 limited: 'Garmin ha limitado temporalmente las peticiones. No se ha perdido nada: se volverá a intentar en la próxima sincronización.',
 down: 'Garmin no está respondiendo ahora mismo. No se ha perdido nada: se volverá a intentar en la próxima sincronización.',
 unexpected: 'Garmin ha respondido de una forma inesperada y la sincronización se ha detenido. Lo ya guardado se mantiene.',
};
/** A 429 or 5xx from Garmin: the run stops and waits for the next sync. Never marks the key as expired. */
export class GarminLimitError extends GarminError {
 constructor(readonly status: number) { super(status === 429 ? LIMIT_TEXT.limited : LIMIT_TEXT.down); }
}

/**
 * One Garmin call with the rules for its limits: a 401 (or 403) asks for a new token once and retries that call;
 * if Garmin still refuses, the connection becomes "Caducada"; a 429 or 5xx stops without retrying.
 */
export async function garminCall<T extends { status: number }>(deps: { token(force: boolean): Promise<string>; request(token: string): Promise<T>; markExpired(): Promise<void> }): Promise<T> {
 const refused = (response: T) => response.status === 401 || response.status === 403;
 let response = await deps.request(await deps.token(false));
 if (refused(response)) {
  response = await deps.request(await deps.token(true));
  if (refused(response)) { await deps.markExpired(); throw new GarminExpiredError(); }
 }
 if (response.status === 429 || response.status >= 500) throw new GarminLimitError(response.status);
 return response;
}

export const zoneSchema = z.object({ municipality: z.string().nullable(), county: z.string().nullable(), province: z.string().nullable(), country: z.string().nullable().default(null) });
export type ActivityZone = z.infer<typeof zoneSchema>;
const optional = z.number().nullable().default(null);
/** What is kept of an activity. No comments, likes, profile pictures, other people's names or image URLs. */
export const activitySchema = z.object({
 id: z.string(), type: z.string(), event: z.string().nullable().default(null),
 /** Local start as Garmin gives it, without zone ("2026-12-05T09:12:33"), and the same instant in GMT. */
 startLocal: z.string(), startGmt: z.string(),
 /** Metres, seconds, metres, metres per second, beats per minute. */
 distance: optional, duration: optional, moving: optional, gain: optional, loss: optional, avgSpeed: optional, maxSpeed: optional,
 avgHr: optional, maxHr: optional, cadence: optional, calories: optional, steps: optional,
 lat: optional, lon: optional, favorite: z.boolean().default(false),
 /** Garmin's own place name, when it sends one. */
 place: z.string().nullable().default(null), description: z.string().nullable().default(null),
 /** Zone of the start point; absent until it has been worked out. */
 zone: zoneSchema.optional(),
});
export type ActivityDetails = z.infer<typeof activitySchema>;
export function activityDetailsOf(value: unknown): ActivityDetails | null {
 const parsed = activitySchema.safeParse(value);
 return parsed.success ? parsed.data : null;
}
export interface IndexedActivity { externalId: string; title: string; /** Start instant (GMT), the document's date. */ date: string; url: string; details: ActivityDetails }

const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const text = (value: unknown, max: number) => typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;
const stamp = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(value) ? value.slice(0, 19).replace(' ', 'T') : null;
const key = (value: unknown) => value && typeof value === 'object' ? text((value as { typeKey?: unknown }).typeKey, 60) : null;

/** One item of Garmin's list as it is stored; null when it has no id or start. Everything not listed here is dropped. */
export function readActivity(raw: unknown): IndexedActivity | null {
 if (!raw || typeof raw !== 'object') return null;
 const a = raw as Record<string, unknown>;
 const id = typeof a['activityId'] === 'number' || typeof a['activityId'] === 'string' ? String(a['activityId']) : '';
 const startGmt = stamp(a['startTimeGMT']), startLocal = stamp(a['startTimeLocal']) ?? startGmt;
 if (!/^\d+$/.test(id) || !startGmt || !startLocal) return null;
 const type = key(a['activityType']) ?? 'other';
 const lat = num(a['startLatitude']), lon = num(a['startLongitude']);
 const located = lat !== null && lon !== null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
 const details: ActivityDetails = {
  id, type, event: key(a['eventType']), startLocal, startGmt,
  distance: num(a['distance']), duration: num(a['duration']), moving: num(a['movingDuration']),
  gain: num(a['elevationGain']), loss: num(a['elevationLoss']), avgSpeed: num(a['averageSpeed']), maxSpeed: num(a['maxSpeed']),
  avgHr: num(a['averageHR']), maxHr: num(a['maxHR']),
  cadence: num(a['averageBikingCadenceInRevPerMinute']) ?? num(a['averageRunningCadenceInStepsPerMinute']) ?? num(a['averageSwimCadenceInStrokesPerMinute']),
  calories: num(a['calories']), steps: num(a['steps']),
  lat: located ? lat : null, lon: located ? lon : null, favorite: a['favorite'] === true || a['isFavorite'] === true,
  place: text(a['locationName'], 80), description: text(a['description'], 2000),
 };
 return { externalId: id, title: text(a['activityName'], 200) ?? sportLabel(type), date: `${startGmt}.000Z`, url: `https://connect.garmin.com/modern/activity/${id}`, details };
}

export const SPORTS = ['bici', 'correr', 'caminar', 'senderismo', 'natacion', 'fuerza', 'esqui', 'otros'] as const;
export type Sport = typeof SPORTS[number];
/** Family of a Garmin type ("road_biking", "trail_running"…), for questions like "en bici". */
export function sportOf(typeKey: string): Sport {
 const k = typeKey.toLowerCase();
 if (/cycl|biking|bike|ride|bmx/.test(k)) return 'bici';
 if (/run/.test(k)) return 'correr';
 if (/hik|mountaineering/.test(k)) return 'senderismo';
 if (/walk/.test(k)) return 'caminar';
 if (/swim/.test(k)) return 'natacion';
 if (/strength|weight/.test(k)) return 'fuerza';
 if (/ski|snowboard/.test(k)) return 'esqui';
 return 'otros';
}
const TYPE_LABELS: Record<string, string> = {
 cycling: 'Ciclismo', road_biking: 'Ciclismo de carretera', mountain_biking: 'Bicicleta de montaña', gravel_cycling: 'Ciclismo gravel', indoor_cycling: 'Ciclismo indoor', virtual_ride: 'Ciclismo virtual',
 e_bike_fitness: 'Bicicleta eléctrica', e_bike_mountain: 'Bicicleta eléctrica de montaña', running: 'Carrera', trail_running: 'Carrera de montaña', treadmill_running: 'Carrera en cinta', track_running: 'Carrera en pista',
 walking: 'Caminata', hiking: 'Senderismo', lap_swimming: 'Natación en piscina', open_water_swimming: 'Natación en aguas abiertas', strength_training: 'Fuerza', yoga: 'Yoga', indoor_cardio: 'Cardio', other: 'Otra actividad',
};
export const sportLabel = (typeKey: string) => TYPE_LABELS[typeKey] ?? (typeKey.charAt(0).toUpperCase() + typeKey.slice(1).replace(/_/g, ' '));

const decimal = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 });
export const kmText = (metres: number) => `${decimal.format(metres / 1000)} km`;
export function durationText(seconds: number) {
 const minutes = Math.round(seconds / 60), hours = Math.floor(minutes / 60);
 return hours ? `${hours} h ${String(minutes % 60).padStart(2, '0')} min` : `${minutes} min`;
}
export const speedText = (metresPerSecond: number) => `${decimal.format(metresPerSecond * 3.6)} km/h`;
const localDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** "sábado, 5 de diciembre de 2026, 09:12": the local start exactly as recorded, wherever it was. */
export const startText = (startLocal: string) => `${localDay.format(new Date(`${startLocal.slice(0, 10)}T12:00:00Z`))}, ${startLocal.slice(11, 16)}`;
const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
export const dayText = (day: string) => longDay.format(new Date(`${day.slice(0, 10)}T12:00:00Z`));

/** "Sant Cugat del Vallès · Vallès Occidental · Barcelona"; empty when nothing is known. */
export const zoneText = (zone: ActivityZone | undefined) => zone ? [zone.municipality, zone.county, zone.province].filter(Boolean).join(' · ') : '';
/** The text of an activity in the Library and in citations. Never includes coordinates. */
export function activityContent(details: ActivityDetails): string {
 const pair = (label: string, a: string | null, b: string | null, second: string) => a || b ? `${label}: ${[a, b ? `${second} ${b}` : null].filter(Boolean).join(' · ')}` : null;
 const zone = zoneText(details.zone);
 return [
  `Actividad: ${sportLabel(details.type)}${details.event && details.event !== 'uncategorized' ? ` (${details.event.replace(/_/g, ' ')})` : ''}${details.favorite ? ' · Favorita' : ''}`,
  `Inicio: ${startText(details.startLocal)}`,
  details.distance !== null ? `Distancia: ${kmText(details.distance)}` : null,
  pair('Duración', details.duration !== null ? durationText(details.duration) : null, details.moving !== null ? durationText(details.moving) : null, 'en movimiento'),
  details.gain !== null || details.loss !== null ? `Desnivel: +${whole.format(details.gain ?? 0)} m / −${whole.format(details.loss ?? 0)} m` : null,
  pair('Velocidad media', details.avgSpeed !== null ? speedText(details.avgSpeed) : null, details.maxSpeed !== null ? speedText(details.maxSpeed) : null, 'máxima'),
  pair('Frecuencia cardíaca media', details.avgHr !== null ? `${whole.format(details.avgHr)} ppm` : null, details.maxHr !== null ? `${whole.format(details.maxHr)} ppm` : null, 'máxima'),
  details.cadence !== null ? `Cadencia media: ${whole.format(details.cadence)}` : null,
  details.calories !== null ? `Calorías: ${whole.format(details.calories)}` : null,
  details.steps !== null ? `Pasos: ${whole.format(details.steps)}` : null,
  zone ? `Zona del punto de inicio: ${zone}` : details.lat === null ? null : 'Zona del punto de inicio: pendiente de calcular',
  details.description ? `Descripción:\n${details.description}` : null,
 ].filter(Boolean).join('\n');
}
/** What decides whether a stored activity changed: every field except the zone, which is ours. */
export function activityFingerprint(details: ActivityDetails) {
 const { zone: _zone, ...core } = details;
 return `${ACTIVITY_VERSION}:${JSON.stringify(core)}`;
}

/** Coordinates rounded to 2 decimals (about 1 km): the cache key and all that is ever sent to OpenStreetMap. */
export function cellOf(lat: number, lon: number) {
 const round = (value: number) => (Math.round(value * 100) / 100 + 0).toFixed(2);
 return `${round(lat)},${round(lon)}`;
}
export const cellOfActivity = (details: Pick<ActivityDetails, 'lat' | 'lon'>) => details.lat === null || details.lon === null ? null : cellOf(details.lat, details.lon);
const EMPTY_ZONE: ActivityZone = { municipality: null, county: null, province: null, country: null };
/** Municipality, comarca (when OpenStreetMap has one) and province from a Nominatim reverse answer. */
export function readNominatim(body: unknown): ActivityZone {
 const address = body && typeof body === 'object' ? (body as { address?: unknown }).address : null;
 if (!address || typeof address !== 'object') return EMPTY_ZONE;
 const a = address as Record<string, unknown>;
 const pick = (...keys: string[]) => keys.map(k => text(a[k], 120)).find(Boolean) ?? null;
 const municipality = pick('municipality', 'city', 'town', 'village', 'hamlet');
 const province = pick('province', 'state_district', 'state');
 const county = pick('county');
 return { municipality, county: county && county !== municipality && county !== province ? county : null, province, country: pick('country') };
}
/** Garmin's place name is used for the municipality when it looks like one; the rest comes from the geocoded cell. */
export function activityZone(place: string | null, cell: ActivityZone): ActivityZone {
 const reliable = place && /\p{L}{2,}/u.test(place) && place.length <= 60 ? place : null;
 return { ...cell, municipality: reliable ?? cell.municipality };
}

export const garminSummarySchema = z.object({
 mode: z.enum(['historico', 'reciente']).default('historico'),
 /** Activities Garmin returned in this run, pages asked, and the oldest local day among them. */
 fetched: z.number().default(0), pages: z.number().default(0), oldest: z.string().nullable().default(null),
 zoned: z.number().default(0), zoneFailed: z.number().default(0),
 /** Anything Garmin or OpenStreetMap limited during the run, in plain words. */
 limits: z.array(z.string()).default([]),
});
export type GarminSummary = z.infer<typeof garminSummarySchema>;
export const garminProgressSchema = z.object({
 started: z.boolean().default(false),
 /** Only for a daily sync: local days asked to Garmin. */
 startDate: z.string().nullable().default(null), endDate: z.string().nullable().default(null),
 offset: z.number().default(0), listed: z.boolean().default(false), lastRequestAt: z.number().default(0),
 zoneCursor: z.string().default(''), zonesDone: z.boolean().default(false), failedCells: z.array(z.string()).default([]),
 summary: garminSummarySchema.default({}),
 /** Daily health data (sleep, steps, heart rate, HRV, VO2 máx), read after the activity list. */
 health: healthProgressSchema.default({}),
});
export type GarminProgress = z.infer<typeof garminProgressSchema>;
export function garminSummaryOf(progress: unknown): GarminSummary | null {
 if (!progress || typeof progress !== 'object' || !('summary' in progress)) return null;
 const parsed = garminSummarySchema.safeParse((progress as { summary: unknown }).summary);
 return parsed.success ? parsed.data : null;
}

/** The first sync brings the whole history; later ones only what is new since the last sync minus three days. */
export function syncPlan(lastSyncedAt: string | null, now: Date): { mode: 'historico' } | { mode: 'reciente'; startDate: string; endDate: string } {
 if (!lastSyncedAt) return { mode: 'historico' };
 return { mode: 'reciente', startDate: addDays(madridDate(new Date(lastSyncedAt)), -LATE_DAYS), endDate: madridDate(now) };
}
export function listParams(progress: Pick<GarminProgress, 'offset' | 'startDate' | 'endDate'>): Record<string, string> {
 return { start: String(progress.offset), limit: String(PAGE_SIZE), sortBy: 'startLocal', sortOrder: 'desc', ...(progress.startDate && progress.endDate ? { startDate: progress.startDate, endDate: progress.endDate } : {}) };
}

/** The latest moment the daily sync was due: today at 04:00 in Spain, or yesterday's before that hour. */
export function lastAutoSlot(now: Date): number {
 const slot = Date.parse(madridMidnight(madridDate(now))) + AUTO_SYNC_HOUR * 3_600_000;
 return slot <= now.getTime() ? slot : slot - 86_400_000;
}
/** Once a day: due when nothing has synced, and no automatic attempt was made, since the last slot. A failed attempt waits for the next day. */
export function autoSyncDue(state: { needsReauth: boolean; lastSyncedAt: string | null; lastAutoStartedAt: string | null }, now: Date) {
 if (state.needsReauth) return false;
 const slot = lastAutoSlot(now);
 const before = (iso: string | null) => !iso || Date.parse(iso) < slot;
 return before(state.lastSyncedAt) && before(state.lastAutoStartedAt);
}
/** When "Sincronizar ahora" may be used again, or null when it may be used now. A run Garmin limited counts; other failures can be retried. */
export function manualSyncBlockedUntil(runs: { status: string; startedAt: string; error: string | null }[], now: Date): Date | null {
 const counted = runs.filter(run => run.status === 'completada' || (run.status === 'error' && (run.error === LIMIT_TEXT.limited || run.error === LIMIT_TEXT.down)));
 const latest = Math.max(0, ...counted.map(run => Date.parse(run.startedAt)));
 return latest && now.getTime() - latest < MANUAL_EVERY_MS ? new Date(latest + MANUAL_EVERY_MS) : null;
}
const clock = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
export const manualBlockText = (until: Date) => `Puedes sincronizar Garmin Connect una vez cada hora. Podrás volver a hacerlo a las ${clock.format(until)}.`;

const count = (n: number) => `${whole.format(n)} ${n === 1 ? 'actividad' : 'actividades'}`;
/** Card line: how much history is stored and since when. */
export const historyText = (total: number, oldest: string | null) => total && oldest ? `Guardadas ${count(total)}, la más antigua del ${dayText(oldest)}.` : null;
/** Lines shown after a sync started from the card. */
export function garminSummaryLines(s: GarminSummary): string[] {
 return [
  s.mode === 'historico'
   ? (s.fetched ? `Histórico completo: Garmin ha devuelto ${count(s.fetched)}${s.oldest ? `, desde el ${dayText(s.oldest)}` : ''}.` : 'Garmin no ha devuelto ninguna actividad.')
   : (s.fetched ? `Garmin ha devuelto ${count(s.fetched)} de los últimos días.` : 'Sin actividades nuevas en los últimos días.'),
  s.zoned ? `Zona calculada en ${count(s.zoned)}. ${ZONE_NOTE}` : '',
  s.zoneFailed ? `En ${count(s.zoneFailed)} no se ha podido calcular la zona; se reintentará en la próxima sincronización.` : '',
  ...s.limits,
 ].filter(Boolean);
}
