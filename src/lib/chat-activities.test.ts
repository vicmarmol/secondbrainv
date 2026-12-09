import { describe, expect, it } from 'vitest';
import { activityPlan, activityRange, activityStatsSchema, bucketKeys, chartRange, fitBucket, noActivitiesAnswer, promptActivity, promptTotals, shownAnswer, zoneWords, type ActivityAsk, type StoredActivity } from './chat-activities';
import { readVisual, visualFootnote } from './chat-visual';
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

const sums = (activities: number, km: number, over: object = {}) => ({ activities, distance: km * 1000, duration: km * 150, moving: km * 140, gain: km * 10, calories: km * 20, hr_x: null, hr_t: null, sp_d: km * 1000, sp_t: km * 140, ...over });
const stats = (groups: object[], totals: object, top: StoredActivity[] = []) => activityStatsSchema.parse({ totals: { first_day: '2026-10-20', last_day: '2026-12-08', without_zone: 0, ...totals }, groups, top: top.map(item => ({ id: item.id, title: item.title, activity: item.details })) });
const ask = (over: Partial<ActivityAsk> = {}): ActivityAsk => ({ activities: true, sports: ['bici'], zone: '', order: 'fecha', view: 'dato', metric: 'distancia', by: 'semana', cumulative: false, limit: 10, health: false, healthMetric: 'sueno', nightsBefore: false, minKm: 0, ...over });

describe('Formato de la respuesta según la pregunta', () => {
 it('un solo dato es solo texto; comparar son barras; evolución, línea; reparto, barras horizontales; ranking y listado, tabla', () => {
  expect(activityPlan(ask()).kind).toBe('dato');
  expect(activityPlan(ask({ view: 'comparar' }))).toMatchObject({ kind: 'bars', by: 'semana' });
  expect(activityPlan(ask({ view: 'evolucion', by: 'deporte' }))).toMatchObject({ kind: 'line', by: 'mes' });
  expect(activityPlan(ask({ view: 'reparto', by: 'mes', metric: 'duracion' }))).toMatchObject({ kind: 'hbars', by: 'deporte' });
  expect(activityPlan(ask({ view: 'ranking', order: 'desnivel', limit: 5 }))).toMatchObject({ kind: 'table', limit: 5 });
 });
 it('una tabla nunca pasa de 10 filas', () => {
  expect(activityPlan(ask({ view: 'listado', limit: 40 })).limit).toBe(10);
 });
 it('el acumulado solo existe para medidas que se suman', () => {
  expect(activityPlan(ask({ view: 'evolucion', metric: 'distancia', cumulative: true })).cumulative).toBe(true);
  expect(activityPlan(ask({ view: 'evolucion', metric: 'pulso', cumulative: true })).cumulative).toBe(false);
 });
});

describe('Periodos de un gráfico', () => {
 it('«las últimas 8 semanas» por semana son 8 semanas de lunes a domingo que acaban en la actual', () => {
  const question = 'compara mi volumen semanal en bici de las últimas 8 semanas';
  const range = chartRange(question, activityRange(question, now), 'semana', now)!;
  expect(range).toMatchObject({ from: '2026-10-19', to: '2026-12-09' });
  expect(bucketKeys(range.from, range.to, 'semana')).toEqual(['2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07']);
 });
 it('«los últimos 6 meses» por mes son 6 meses naturales', () => {
  const question = 'km por mes de los últimos 6 meses';
  const range = chartRange(question, activityRange(question, now), 'mes', now)!;
  expect(bucketKeys(range.from, range.to, 'mes')).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
 });
 it('si no caben los puntos, agrupa por una unidad mayor', () => {
  expect(fitBucket('2015-08-13', '2026-12-09', 'semana')).toBe('año');
  expect(fitBucket('2026-01-01', '2026-12-09', 'semana')).toBe('semana');
 });
});

describe('Respuesta escrita con las cifras de la base de datos', () => {
 const range = { from: '2026-10-19', to: '2026-12-09', label: 'en las últimas 8 semanas' };
 it('comparar semanas: una barra por semana, también las vacías, con su valor y unidad', () => {
  const found = stats([{ key: '2026-10-19', ...sums(2, 100.5) }, { key: '2026-11-16', ...sums(3, 158.24) }, { key: '2026-12-07', ...sums(1, 54.7) }], sums(6, 313.44));
  const shown = shownAnswer(activityPlan(ask({ view: 'comparar' })), ask(), found, range, '2026-12-09');
  expect(shown.visual).toMatchObject({ kind: 'bars', unit: 'km', title: 'Distancia por semana en bici (km)' });
  expect(shown.visual?.points.map(p => p.value)).toEqual([100.5, 0, 0, 0, 158.2, 0, 0, 54.7]);
  expect(shown.visual?.points[4]).toMatchObject({ label: '16 nov', text: '158,2 km' });
  expect(shown.text).toContain('**313,4 km** en 6 actividades en bici en las últimas 8 semanas.');
  expect(shown.text).toContain('La semana con más distancia fue la del 16 nov (158,2 km)');
  expect(shown.text).toContain('La semana actual aún está en curso.');
 });
 it('el pulso de un grupo es la media ponderada por duración, y un periodo sin pulso no dibuja un cero', () => {
  const found = stats([{ key: '2026-11', ...sums(2, 80, { hr_x: 130 * 3600 + 150 * 7200, hr_t: 10800 }) }], sums(2, 80, { hr_x: 130 * 3600 + 150 * 7200, hr_t: 10800 }));
  const shown = shownAnswer(activityPlan(ask({ view: 'evolucion', metric: 'pulso', by: 'mes' })), ask(), found, { from: '2026-10-01', to: '2026-11-30', label: 'x' }, '2026-12-09');
  expect(shown.visual).toMatchObject({ kind: 'line', unit: 'ppm' });
  expect(shown.visual?.points).toEqual([{ label: 'oct', value: null, text: 'sin datos' }, { label: 'nov', value: 143, text: '143 ppm' }]);
 });
 it('reparto por deporte: junta los tipos de Garmin de una misma familia y ordena de mayor a menor', () => {
  const found = stats([{ key: 'running', ...sums(4, 40) }, { key: 'road_biking', ...sums(3, 200) }, { key: 'mountain_biking', ...sums(1, 30) }], sums(8, 270));
  const shown = shownAnswer(activityPlan(ask({ view: 'reparto', metric: 'duracion', by: 'deporte' })), ask({ sports: [] }), found, range, '2026-12-09');
  expect(shown.visual).toMatchObject({ kind: 'hbars', unit: 'h' });
  expect(shown.visual?.points.map(p => p.label)).toEqual(['Bici', 'Correr']);
  expect(shown.visual?.points[0]?.text).toBe('9,6 h');
 });
 it('ranking: tabla con las filas pedidas y aviso de cuántas quedan fuera', () => {
  const found = stats([], sums(12, 900), all);
  const shown = shownAnswer(activityPlan(ask({ view: 'ranking', order: 'desnivel', limit: 3 })), ask(), found, range, '2026-12-09');
  expect(shown.visual).toMatchObject({ kind: 'table', more: 9 });
  expect(shown.visual?.rows).toHaveLength(3);
  expect(shown.visual?.columns.slice(0, 5)).toEqual(['Actividad', 'Fecha', 'Desnivel +', 'Distancia', 'Tiempo']);
  expect(shown.documentIds).toEqual(['a', 'b', 'c']);
  expect(shown.visual?.rowIds).toEqual(['a', 'b', 'c']);
 });
 it('sin datos de la medida en el periodo, lo dice en texto y no dibuja un gráfico vacío', () => {
  const found = stats([{ key: '2026-11-16', ...sums(2, 0, { distance: null, sp_d: null, sp_t: null }) }], sums(2, 0, { distance: null }));
  const shown = shownAnswer(activityPlan(ask({ view: 'comparar' })), ask(), found, range, '2026-12-09');
  expect(shown.visual).toBeNull();
  expect(shown.text).toContain('ninguna tiene datos de distancia');
 });
 it('lo que ve el modelo no lleva coordenadas y los totales son los de la consulta', () => {
  const found = stats([{ key: 'road_biking', ...sums(2, 110.5) }], sums(2, 110.5), all);
  expect(promptTotals(found)).toMatchObject({ activities: 2, distance: '110,5 km' });
  const sent = JSON.stringify([promptActivity(all[0]!), promptTotals(found)]);
  expect(sent).not.toContain('41.47');
  expect(promptActivity(all[0]!)).toMatchObject({ start_zone: 'Sant Cugat del Vallès · Vallès Occidental · Barcelona', distance: '80 km' });
 });
 it('la zona se compara sin acentos, mayúsculas ni «zona de»', () => {
  expect(zoneWords('zona de Vallès Occidental')).toBe('valles occidental');
 });
 it('sin resultados por zona, lo dice y nombra las zonas de inicio que sí hay', () => {
  const text = noActivitiesAnswer({ sports: ['bici'], zone: 'Vic' }, null, [{ name: 'Sant Cugat del Vallès', activities: 2 }]);
  expect(text).toContain('No he encontrado actividades en bici con inicio en la zona de «Vic»');
  expect(text).toContain(ZONE_NOTE);
  expect(text).toContain('Sant Cugat del Vallès (2)');
 });
});

describe('Transparencia', () => {
 it('siempre dice el periodo y la última sincronización, y qué es la zona cuando se habla de ella', () => {
  const note = visualFootnote({ period: 'del 1 de diciembre de 2026 al 9 de diciembre de 2026', synced: '2026-12-09T19:07:00Z', zoneNote: true });
  expect(note).toContain('Periodo consultado: del 1 de diciembre de 2026 al 9 de diciembre de 2026.');
  expect(note).toContain('Última sincronización con Garmin: 9 dic 2026, 20:07.');
  expect(note).toContain(ZONE_NOTE);
 });
 it('un gráfico guardado con un formato que no se reconoce no se dibuja', () => {
  expect(readVisual({ visual: { kind: 'tarta', title: 'x' } })).toBeNull();
  expect(readVisual({})).toBeNull();
 });
});
