import { describe, expect, it } from 'vitest';
import { HEALTH_ASK_KEYS, HEALTH_METRIC_KEYS } from './garmin-health';
import { NO_HRV_ANSWER, healthAnswer, healthPlan, healthStatsSchema, nightsAnswer, nightsSchema } from './chat-health';

const empty = { days: 0, first_day: null, last_day: null, sleep: null, sleep_n: 0, deep: null, light: null, rem: null, awake: null, bed: null, wake: null, steps: null, steps_sum: null, steps_n: 0, distance_sum: null, goal: null, resting: null, resting_n: 0, hr_min: null, hr_min_n: 0, hr_max: null, hr_max_n: 0, vo2: null, vo2_n: 0, vo2_cycling: null, vo2_cycling_n: 0, stress: null, stress_n: 0, intensity: null, intensity_sum: null, intensity_n: 0 };
const stats = (totals: object, groups: object[]) => healthStatsSchema.parse({ totals: { ...empty, ...totals }, groups: groups.map(group => ({ ...empty, ...group })) });
const week = { from: '2026-12-07', to: '2026-12-09', label: 'esta semana' };

describe('formato de las respuestas de salud', () => {
 it('un dato es texto; comparar son barras; una evolución es una línea', () => {
  expect(healthPlan({ view: 'dato', healthMetric: 'sueno', by: 'semana' })).toEqual({ kind: 'dato', metric: 'sueno', by: 'dia' });
  expect(healthPlan({ view: 'comparar', healthMetric: 'sueno', by: 'semana' }).kind).toBe('bars');
  expect(healthPlan({ view: 'evolucion', healthMetric: 'pulso_reposo', by: 'deporte' })).toEqual({ kind: 'line', metric: 'pulso_reposo', by: 'semana' });
 });
 it('la media de sueño sale de la consulta, en horas y minutos, sin gráfico', () => {
  const answer = healthAnswer({ kind: 'dato', metric: 'sueno', by: 'dia' }, stats({ days: 3, sleep: 27120, sleep_n: 3, deep: 4200, light: 17000, rem: 5920, awake: 300 }, [
   { key: '2026-12-07', sleep: 25200, sleep_n: 1 }, { key: '2026-12-08', sleep: 28260, sleep_n: 1 }, { key: '2026-12-09', sleep: 27900, sleep_n: 1 },
  ]), week, '2026-12-09');
  expect(answer.visual).toBeNull();
  expect(answer.text).toBe('Dormiste de media **7 h 32 min** por noche esta semana (3 noches con datos): 1 h 10 min de sueño profundo, 4 h 43 min ligero, 1 h 39 min REM y 5 min despierto. La noche con más fue la que terminó el 8 de diciembre de 2026 (7 h 51 min) y la de menos, la del 7 de diciembre de 2026 (7 h 00 min).');
 });
 it('sin datos en el periodo lo dice en texto y no dibuja nada', () => {
  const answer = healthAnswer({ kind: 'line', metric: 'estres', by: 'semana' }, stats({}, []), week, '2026-12-09');
  expect(answer.visual).toBeNull();
  expect(answer.text).toBe('No hay datos de estrés esta semana. Solo consulto los datos de salud de Garmin Connect guardados en Second Brain.');
 });
 it('si preguntan por la HRV, la respuesta es que no hay datos de HRV', () => {
  expect(NO_HRV_ANSWER).toBe('No hay datos de HRV. Solo consulto los datos de salud de Garmin Connect guardados en Second Brain.');
  expect(HEALTH_ASK_KEYS).toContain('hrv');
  expect(HEALTH_METRIC_KEYS).not.toContain('hrv');
 });
 it('una evolución dibuja una línea con unidad, y un periodo sin dato queda vacío en vez de inventarse', () => {
  const answer = healthAnswer({ kind: 'line', metric: 'pulso_reposo', by: 'mes' }, stats({ days: 60, resting: 51.5, resting_n: 60 }, [{ key: '2026-10', resting: 53, resting_n: 31 }, { key: '2026-12', resting: 50, resting_n: 9 }]), { from: '2026-10-01', to: '2026-12-09', label: 'en los últimos 3 meses' }, '2026-12-09');
  expect(answer.visual).toMatchObject({ kind: 'line', unit: 'ppm', title: 'Pulso en reposo medio por mes (ppm)' });
  expect(answer.visual?.points).toEqual([{ label: 'oct', value: 53, text: '53 ppm' }, { label: 'nov', value: null, text: 'sin datos' }, { label: 'dic', value: 50, text: '50 ppm' }]);
  expect(answer.text).toContain('media de **52 ppm**');
 });
 it('comparar el sueño por semanas son barras en horas con el valor de cada semana', () => {
  const answer = healthAnswer({ kind: 'bars', metric: 'sueno', by: 'semana' }, stats({ days: 9, sleep: 27000, sleep_n: 9 }, [{ key: '2026-11-30', sleep: 26100, sleep_n: 7 }, { key: '2026-12-07', sleep: 28800, sleep_n: 2 }]), { from: '2026-11-30', to: '2026-12-09', label: 'en las últimas 2 semanas' }, '2026-12-09');
  expect(answer.visual).toMatchObject({ kind: 'bars', unit: 'h' });
  expect(answer.visual?.points).toEqual([{ label: '30 nov', value: 7.25, text: '7 h 15 min' }, { label: '7 dic', value: 8, text: '8 h 00 min' }]);
 });
});

describe('sueño antes de las actividades', () => {
 const ask = { sports: ['bici' as const], minKm: 100 };
 it('da la media de esas noches frente a la del periodo y una tabla de como mucho 10 filas', () => {
  const result = nightsSchema.parse({ activities: 12, with_sleep: 11, nights: 11, sleep: 25500, deep: 4000, light: 16000, rem: 5500, awake: 0, baseline: 27000, baseline_n: 300, first_day: '2026-01-10', last_day: '2026-11-20',
   rows: [{ id: 'a1', title: 'Gran fondo', activity: {}, day: '2026-11-20', distance: 158500, sleep_seconds: 24000, deep_seconds: 3600, rem_seconds: 5000, bed: '2026-11-19T23:40', wake: '2026-11-20T06:20' }] });
  const answer = nightsAnswer(result, ask, { from: '2026-01-01', to: '2026-12-09', label: 'en 2026, hasta hoy' });
  expect(answer.text).toBe('La noche antes de tus 12 actividades en bici de más de 100 km en 2026, hasta hoy dormiste de media **7 h 05 min** (11 noches con datos): 1 h 07 min de sueño profundo, 4 h 27 min ligero, 1 h 32 min REM y 0 min despierto. Tu media en todas las noches con datos del mismo periodo es de 7 h 30 min: 25 min menos antes de esas actividades. De 1 no hay datos de sueño. La noche anterior es la que termina la mañana de la actividad.');
  expect(answer.visual).toMatchObject({ kind: 'table', more: 10, rowIds: ['a1'] });
  expect(answer.visual?.rows[0]).toEqual(['Gran fondo', '6 h 40 min', '20 nov 2026', '158,5 km', '1 h 00 min', '1 h 23 min', '23:40', '06:20']);
 });
 it('sin actividades o sin noches con datos lo dice en texto', () => {
  const none = nightsSchema.parse({ activities: 0, with_sleep: 0, nights: 0, sleep: null, deep: null, light: null, rem: null, awake: null, baseline: null, baseline_n: 0, first_day: null, last_day: null, rows: [] });
  expect(nightsAnswer(none, ask, null).visual).toBeNull();
  expect(nightsAnswer({ ...none, activities: 3 }, ask, null).text).toContain('no hay datos de sueño de la noche anterior');
 });
});
