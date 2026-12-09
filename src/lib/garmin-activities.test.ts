import { describe, expect, it, vi } from 'vitest';
import { GarminExpiredError } from './garmin';
import {
 GarminLimitError, LIMIT_TEXT, PAGE_SIZE, ZONE_NOTE, activityContent, activityFingerprint, activityZone, autoSyncDue, cellOf, garminCall, garminSummaryLines, garminSummarySchema,
 historyText, listParams, manualBlockText, manualSyncBlockedUntil, readActivity, readNominatim, sportOf, syncPlan,
} from './garmin-activities';

const raw = {
 activityId: 123456789, activityName: 'Vuelta por Collserola', description: 'Con viento', startTimeLocal: '2026-12-05 09:12:33', startTimeGMT: '2026-12-05 08:12:33',
 activityType: { typeId: 10, typeKey: 'road_biking', parentTypeId: 2 }, eventType: { typeId: 9, typeKey: 'uncategorized' },
 distance: 84321.5, duration: 11520, movingDuration: 10920, elevationGain: 1230, elevationLoss: 1228, averageSpeed: 7.32, maxSpeed: 17,
 averageHR: 142, maxHR: 171, averageBikingCadenceInRevPerMinute: 84, calories: 2100, steps: null, startLatitude: 41.4721, startLongitude: 2.0853,
 favorite: true, locationName: 'Sant Cugat del Vallès',
 ownerDisplayName: 'otra-persona', ownerFullName: 'Otra Persona', ownerProfileImageUrlSmall: 'https://img/x.png', hasImages: true, comments: ['hola'], likes: 3,
};

describe('Lectura de una actividad de Garmin', () => {
 it('guarda los campos pedidos y descarta comentarios, likes, nombres de otros usuarios e imágenes', () => {
  const activity = readActivity(raw)!;
  expect(activity.externalId).toBe('123456789');
  expect(activity.title).toBe('Vuelta por Collserola');
  expect(activity.date).toBe('2026-12-05T08:12:33.000Z');
  expect(activity.details).toMatchObject({ type: 'road_biking', event: 'uncategorized', startLocal: '2026-12-05T09:12:33', startGmt: '2026-12-05T08:12:33', distance: 84321.5, duration: 11520, moving: 10920, gain: 1230, loss: 1228, avgSpeed: 7.32, maxSpeed: 17, avgHr: 142, maxHr: 171, cadence: 84, calories: 2100, steps: null, lat: 41.4721, lon: 2.0853, favorite: true, place: 'Sant Cugat del Vallès', description: 'Con viento' });
  const stored = JSON.stringify(activity);
  for (const banned of ['otra-persona', 'Otra Persona', 'img/x.png', 'hola', 'likes', 'owner', 'hasImages']) expect(stored).not.toContain(banned);
 });
 it('sin identificador o sin inicio no se guarda', () => {
  expect(readActivity({ ...raw, activityId: undefined })).toBeNull();
  expect(readActivity({ ...raw, startTimeGMT: null, startTimeLocal: null })).toBeNull();
 });
 it('reconoce la familia del deporte', () => {
  expect(['road_biking', 'mountain_biking', 'virtual_ride', 'trail_running', 'hiking', 'walking', 'lap_swimming', 'yoga'].map(sportOf)).toEqual(['bici', 'bici', 'bici', 'correr', 'senderismo', 'caminar', 'natacion', 'otros']);
 });
 it('el texto de la actividad dice que la zona es la del punto de inicio y nunca lleva coordenadas', () => {
  const details = { ...readActivity(raw)!.details, zone: { municipality: 'Sant Cugat del Vallès', county: 'Vallès Occidental', province: 'Barcelona', country: 'España' } };
  const content = activityContent(details);
  expect(content).toContain('Distancia: 84,3 km');
  expect(content).toContain('Zona del punto de inicio: Sant Cugat del Vallès · Vallès Occidental · Barcelona');
  expect(content).not.toContain('41.47');
  expect(content).not.toContain('2.08');
  expect(ZONE_NOTE).toBe('La zona de cada actividad es la de su punto de inicio, no la de todo el recorrido.');
 });
 it('la zona no cuenta como cambio de la actividad', () => {
  const details = readActivity(raw)!.details;
  expect(activityFingerprint({ ...details, zone: { municipality: 'X', county: null, province: null, country: null } })).toBe(activityFingerprint(details));
  expect(activityFingerprint({ ...details, distance: 1 })).not.toBe(activityFingerprint(details));
 });
});

describe('Zona del punto de inicio', () => {
 it('redondea las coordenadas a 2 decimales (≈1 km) para la caché', () => {
  expect(cellOf(41.4721, 2.0853)).toBe('41.47,2.09');
  expect(cellOf(41.4749, 2.0851)).toBe('41.47,2.09');
  expect(cellOf(-0.001, 0.004)).toBe('0.00,0.00');
 });
 it('saca municipio, comarca y provincia de la respuesta de OpenStreetMap', () => {
  expect(readNominatim({ address: { town: 'Sant Cugat del Vallès', county: 'Vallès Occidental', province: 'Barcelona', state: 'Catalunya', country: 'España' } })).toEqual({ municipality: 'Sant Cugat del Vallès', county: 'Vallès Occidental', province: 'Barcelona', country: 'España' });
  expect(readNominatim({ address: { city: 'Madrid', state: 'Comunidad de Madrid', country: 'España' } })).toEqual({ municipality: 'Madrid', county: null, province: 'Comunidad de Madrid', country: 'España' });
  expect(readNominatim({ error: 'Unable to geocode' })).toEqual({ municipality: null, county: null, province: null, country: null });
 });
 it('usa el nombre de lugar de Garmin para el municipio cuando es fiable', () => {
  const cell = { municipality: 'Cerdanyola del Vallès', county: 'Vallès Occidental', province: 'Barcelona', country: 'España' };
  expect(activityZone('Sant Cugat del Vallès', cell).municipality).toBe('Sant Cugat del Vallès');
  expect(activityZone(null, cell).municipality).toBe('Cerdanyola del Vallès');
  expect(activityZone('--', cell).municipality).toBe('Cerdanyola del Vallès');
  expect(activityZone('Sant Cugat del Vallès', cell)).toMatchObject({ county: 'Vallès Occidental', province: 'Barcelona' });
 });
});

describe('Qué se pide a Garmin', () => {
 it('la primera sincronización trae todo el histórico de 99 en 99, de más reciente a más antiguo', () => {
  expect(syncPlan(null, new Date('2026-12-09T19:00:00Z'))).toEqual({ mode: 'historico' });
  expect(PAGE_SIZE).toBe(99);
  expect(listParams({ offset: 198, startDate: null, endDate: null })).toEqual({ start: '198', limit: '99', sortBy: 'startLocal', sortOrder: 'desc' });
 });
 it('las siguientes piden desde la última sincronización menos 3 días hasta hoy', () => {
  const plan = syncPlan('2026-12-08T03:05:00Z', new Date('2026-12-09T03:00:00Z'));
  expect(plan).toEqual({ mode: 'reciente', startDate: '2026-12-05', endDate: '2026-12-09' });
  expect(listParams({ offset: 0, startDate: '2026-12-05', endDate: '2026-12-09' })).toMatchObject({ startDate: '2026-12-05', endDate: '2026-12-09', limit: '99' });
 });
 it('la automática corre una vez al día, a partir de las 04:00 de España', () => {
  const state = { needsReauth: false, lastSyncedAt: '2026-12-08T03:10:00Z', lastAutoStartedAt: '2026-12-08T03:00:00Z' };
  expect(autoSyncDue(state, new Date('2026-12-09T02:00:00Z'))).toBe(false);
  expect(autoSyncDue(state, new Date('2026-12-09T03:00:00Z'))).toBe(true);
  // Already synced (by hand) or already attempted since 04:00: not again today, even if the attempt failed.
  expect(autoSyncDue({ ...state, lastSyncedAt: '2026-12-09T08:00:00Z' }, new Date('2026-12-09T09:00:00Z'))).toBe(false);
  expect(autoSyncDue({ ...state, lastAutoStartedAt: '2026-12-09T03:00:05Z' }, new Date('2026-12-09T04:00:00Z'))).toBe(false);
  expect(autoSyncDue({ ...state, needsReauth: true }, new Date('2026-12-09T03:00:00Z'))).toBe(false);
 });
 it('«Sincronizar ahora» se puede usar como máximo una vez cada hora', () => {
  const now = new Date('2026-12-09T19:30:00Z');
  expect(manualSyncBlockedUntil([{ status: 'completada', startedAt: '2026-12-09T19:00:00Z', error: null }], now)).toEqual(new Date('2026-12-09T20:00:00Z'));
  expect(manualSyncBlockedUntil([{ status: 'completada', startedAt: '2026-12-09T18:29:00Z', error: null }], now)).toBeNull();
  expect(manualSyncBlockedUntil([{ status: 'error', startedAt: '2026-12-09T19:20:00Z', error: LIMIT_TEXT.limited }], now)).not.toBeNull();
  expect(manualSyncBlockedUntil([{ status: 'error', startedAt: '2026-12-09T19:20:00Z', error: 'Otro fallo' }], now)).toBeNull();
  expect(manualBlockText(new Date('2026-12-09T20:00:00Z'))).toBe('Puedes sincronizar Garmin Connect una vez cada hora. Podrás volver a hacerlo a las 21:00.');
 });
});

describe('Límites de Garmin', () => {
 const deps = (statuses: number[]) => {
  const token = vi.fn(async (force: boolean) => force ? 'nuevo' : 'guardado'), markExpired = vi.fn(async () => undefined);
  const request = vi.fn(async (_token: string) => ({ status: statuses.shift() ?? 200 }));
  return { token, request, markExpired };
 };
 it('con un 401 pide un token nuevo una sola vez y reintenta esa llamada', async () => {
  const d = deps([401, 200]);
  expect((await garminCall(d)).status).toBe(200);
  expect(d.token.mock.calls).toEqual([[false], [true]]);
  expect(d.request.mock.calls).toEqual([['guardado'], ['nuevo']]);
  expect(d.markExpired).not.toHaveBeenCalled();
 });
 it('si tras renovar sigue respondiendo 401 o 403, la conexión queda como caducada', async () => {
  for (const second of [401, 403]) {
   const d = deps([401, second]);
   await expect(garminCall(d)).rejects.toBeInstanceOf(GarminExpiredError);
   expect(d.request).toHaveBeenCalledTimes(2);
   expect(d.markExpired).toHaveBeenCalledOnce();
  }
 });
 it('un 429 o un 5xx para sin reintentar y no marca la conexión como caducada', async () => {
  for (const status of [429, 500, 503]) {
   const d = deps([status]);
   await expect(garminCall(d)).rejects.toBeInstanceOf(GarminLimitError);
   expect(d.request).toHaveBeenCalledOnce();
   expect(d.markExpired).not.toHaveBeenCalled();
  }
  expect(new GarminLimitError(429)).not.toBeInstanceOf(GarminExpiredError);
 });
});

describe('Lo que cuenta la tarjeta', () => {
 it('dice cuántas actividades se trajeron y desde qué fecha', () => {
  expect(garminSummaryLines(garminSummarySchema.parse({ mode: 'historico', fetched: 1234, oldest: '2015-03-12', zoned: 1100, zoneFailed: 2 }))).toEqual([
   'Histórico completo: Garmin ha devuelto 1234 actividades, desde el 12 de marzo de 2015.',
   `Zona calculada en 1100 actividades. ${ZONE_NOTE}`,
   'En 2 actividades no se ha podido calcular la zona; se reintentará en la próxima sincronización.',
  ]);
  expect(historyText(1234, '2015-03-12')).toBe('Guardadas 1234 actividades, la más antigua del 12 de marzo de 2015.');
  expect(historyText(0, null)).toBeNull();
 });
});
