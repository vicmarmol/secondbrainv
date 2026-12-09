import { describe, expect, it } from 'vitest';
import { activityRange, activityTotals, filterActivities, inZone, noActivitiesAnswer, promptActivity, sortActivities, type StoredActivity } from './chat-activities';
import { ZONE_NOTE, activitySchema } from './garmin-activities';

const now = new Date('2026-12-09T19:00:00Z');
const activity = (id: string, type: string, startLocal: string, km: number, municipality: string | null, over: object = {}): StoredActivity => ({
 id, title: `Actividad ${id}`,
 details: activitySchema.parse({ id, type, startLocal, startGmt: startLocal, distance: km * 1000, duration: km * 150, gain: km * 10, lat: 41.4721, lon: 2.0853, ...(municipality ? { zone: { municipality, county: 'Vallès Occidental', province: 'Barcelona', country: 'España' } } : {}), ...over }),
});
const all = [
 activity('a', 'road_biking', '2026-12-05T09:00:00', 80, 'Sant Cugat del Vallès'),
 activity('b', 'mountain_biking', '2026-12-01T09:00:00', 30.5, 'Terrassa'),
 activity('c', 'running', '2026-12-03T07:00:00', 10, 'Sant Cugat del Vallès'),
 activity('d', 'road_biking', '2026-11-20T09:00:00', 120, 'Girona', { zone: { municipality: 'Girona', county: 'Gironès', province: 'Girona', country: 'España' } }),
 activity('e', 'road_biking', '2025-07-10T09:00:00', 150, null),
];

describe('Periodo de una pregunta sobre actividades', () => {
 it('siempre mira hacia atrás desde hoy', () => {
  expect(activityRange('¿cuántos km en bici llevo este mes?', now)).toMatchObject({ from: '2026-12-01', to: '2026-12-09' });
  expect(activityRange('¿cuál fue mi salida más larga del año?', now)).toMatchObject({ from: '2026-01-01', to: '2026-12-09' });
  expect(activityRange('¿cuántos km hice el año pasado?', now)).toMatchObject({ from: '2025-01-01', to: '2025-12-31' });
  expect(activityRange('salidas en 2024', now)).toMatchObject({ from: '2024-01-01', to: '2024-12-31' });
  expect(activityRange('km en marzo', now)).toMatchObject({ from: '2026-03-01', to: '2026-03-31' });
  expect(activityRange('desnivel de los últimos 30 días', now)).toMatchObject({ from: '2026-11-10', to: '2026-12-09' });
  expect(activityRange('¿qué hice la semana pasada?', now)).toMatchObject({ from: '2026-11-30', to: '2026-12-06' });
 });
 it('sin fecha es todo lo guardado', () => {
  expect(activityRange('¿qué rutas en bici he hecho saliendo desde la zona de Terrassa?', now)).toBeNull();
 });
});

describe('Filtros y totales calculados por la aplicación', () => {
 it('«¿cuántos km en bici llevo este mes?» suma solo las salidas en bici del mes', () => {
  const range = activityRange('¿cuántos km en bici llevo este mes?', now);
  const totals = activityTotals(filterActivities(all, { sports: ['bici'], zone: '' }, range));
  expect(totals.activities).toBe(2);
  expect(totals.distance_km).toBe(110.5);
  expect(totals.distance).toBe('110,5 km');
 });
 it('«la salida más larga del año» es la de más distancia dentro del año', () => {
  const matching = filterActivities(all, { sports: [], zone: '' }, activityRange('¿cuál fue mi salida más larga del año?', now));
  expect(sortActivities(matching, 'distancia')[0]?.id).toBe('d');
  expect(activityTotals(matching).longest_by_distance).toMatchObject({ document_id: 'd', distance: '120 km' });
 });
 it('la zona es la del punto de inicio: municipio, comarca o provincia, sin acentos ni mayúsculas', () => {
  const from = (zone: string) => filterActivities(all, { sports: ['bici'], zone }, null).map(item => item.id);
  expect(from('sant cugat')).toEqual(['a']);
  expect(from('Vallès Occidental')).toEqual(['a', 'b']);
  expect(from('zona de Girona')).toEqual(['d']);
  expect(inZone(all[4]!.details, 'Terrassa')).toBe(false);
 });
 it('lo que ve el modelo no lleva coordenadas', () => {
  const sent = JSON.stringify([promptActivity(all[0]!), activityTotals(all)]);
  expect(sent).not.toContain('41.47');
  expect(sent).not.toContain('2.08');
  expect(promptActivity(all[0]!)).toMatchObject({ start_zone: 'Sant Cugat del Vallès · Vallès Occidental · Barcelona', distance: '80 km' });
 });
 it('sin resultados por zona, lo dice y nombra las zonas de inicio que sí hay', () => {
  const text = noActivitiesAnswer({ sports: ['bici'], zone: 'Vic' }, null, activityTotals(all).by_start_zone);
  expect(text).toContain('No he encontrado actividades en bici con inicio en la zona de «Vic»');
  expect(text).toContain(ZONE_NOTE);
  expect(text).toContain('Sant Cugat del Vallès (2)');
 });
});
