import { describe, expect, it } from 'vitest';
import { EMPTY_STOP_DAYS, HEALTH_KINDS, HEALTH_READERS, applyResult, coverageText, healthDone, healthFloor, healthProgressSchema, healthUrl, nextChunk, startHealth, type HealthRow } from './garmin-health';

const fresh = (backfilled = false, stored = {}, oldestActivity: string | null = null) => { const health = healthProgressSchema.parse({}); startHealth(health, { backfilled, today: '2026-12-09', floor: healthFloor('2026-12-09', oldestActivity), stored }); return health; };
const row = (day: string): HealthRow => ({ day, steps: 1 });

describe('lo que se guarda de cada dato de salud', () => {
 it('sueño: duración y fases en segundos y las horas locales de acostarse y levantarse', () => {
  const [night] = HEALTH_READERS.sleep([{ calendarDate: '2026-12-03', sleepTimeSeconds: 28260, deepSleepSeconds: 4080, lightSleepSeconds: 18180, remSleepSeconds: 6000, awakeSleepSeconds: 0, sleepStartTimestampLocal: Date.UTC(2026, 11, 2, 23, 31), sleepEndTimestampLocal: Date.UTC(2026, 11, 3, 7, 22), userProfilePK: 1 }]);
  expect(night).toEqual({ day: '2026-12-03', sleep_seconds: 28260, deep_seconds: 4080, light_seconds: 18180, rem_seconds: 6000, awake_seconds: 0, bed_local: '2026-12-02T23:31:00', wake_local: '2026-12-03T07:22:00' });
 });
 it('no rellena días sin dato', () => {
  expect(HEALTH_READERS.sleep([{ calendarDate: '2026-12-03', sleepTimeSeconds: null }])).toEqual([]);
  expect(HEALTH_READERS.steps([{ calendarDate: '2026-12-03', totalSteps: null, stepGoal: 8910 }])).toEqual([]);
  expect(HEALTH_READERS.heart({ data: [{ calendarDate: '2026-12-03', heartRate: {}, bodyBattery: {} }] })).toEqual([]);
 });
 it('pasos, pulsaciones, estrés, intensidad y VO2 máx tal cual los da Garmin', () => {
  expect(HEALTH_READERS.steps([{ calendarDate: '2026-12-03', totalSteps: 7059, totalDistance: 5685, stepGoal: 8910 }])).toEqual([{ day: '2026-12-03', steps: 7059, step_distance: 5685, step_goal: 8910 }]);
  expect(HEALTH_READERS.heart({ data: [{ calendarDate: '2026-12-03', heartRate: { minValue: 36, maxValue: 101, restingValue: 52 }, stress: { avgLevel: 21 }, intensityMinutes: { moderate: 0, vigorous: 12 } }] }))
   .toEqual([{ day: '2026-12-03', resting_hr: 52, min_hr: 36, max_hr: 101, stress_avg: 21, intensity_moderate: 0, intensity_vigorous: 12 }]);
  expect(HEALTH_READERS.vo2([{ generic: null, cycling: { calendarDate: '2026-11-04', vo2MaxPreciseValue: 64.4, vo2MaxValue: 64 } }])).toEqual([{ day: '2026-11-04', vo2max: null, vo2max_cycling: 64.4 }]);
 });
});

describe('primera sincronización: histórico de 30 en 30 días', () => {
 it('el histórico llega hasta la actividad más antigua guardada, y como mínimo 3 años', () => {
  expect(healthFloor('2026-12-09', '2015-08-13')).toBe('2015-08-13');
  expect(healthFloor('2026-12-09', '2025-03-01')).toBe('2023-12-10');
  expect(healthFloor('2026-12-09', null)).toBe('2023-12-10');
 });
 it('un histórico que se quedó en 3 años continúa hacia atrás desde el día más antiguo guardado, hasta la actividad más antigua', () => {
  const health = fresh(false, { sleep: '2023-12-10' }, '2015-08-13');
  applyResult(health, 'sleep', nextChunk(health, 'sleep')!, 200, [row('2026-12-01')]);
  expect(nextChunk(health, 'sleep')).toEqual({ from: '2023-11-10', to: '2023-12-09' });
  for (let chunk = nextChunk(health, 'sleep'); chunk; chunk = nextChunk(health, 'sleep')) applyResult(health, 'sleep', chunk, 200, [row(chunk.from)]);
  expect(health.kinds.sleep.oldest).toBe('2015-08-13');
 });
 it('al continuar también para tras 90 días seguidos sin datos', () => {
  const health = fresh(false, { sleep: '2023-12-10' }, '2015-08-13');
  applyResult(health, 'sleep', nextChunk(health, 'sleep')!, 200, [row('2026-12-01')]);
  for (let i = 0; i < 3; i++) { expect(health.kinds.sleep.done).toBe(false); applyResult(health, 'sleep', nextChunk(health, 'sleep')!, 200, []); }
  expect(health.kinds.sleep.done).toBe(true);
  expect(nextChunk(health, 'sleep')).toBeNull();
 });
 it('empieza hoy y retrocede en tramos de 30 días hasta 3 años', () => {
  const health = fresh();
  expect(health.mode).toBe('historico');
  expect(nextChunk(health, 'sleep')).toEqual({ from: '2026-11-10', to: '2026-12-09' });
  applyResult(health, 'sleep', nextChunk(health, 'sleep')!, 200, [row('2026-11-10')]);
  expect(nextChunk(health, 'sleep')).toEqual({ from: '2026-10-11', to: '2026-11-09' });
  let calls = 1;
  for (let chunk = nextChunk(health, 'sleep'); chunk; chunk = nextChunk(health, 'sleep')) { applyResult(health, 'sleep', chunk, 200, [row(chunk.from)]); calls++; }
  expect(calls).toBe(37);
  expect(health.kinds.sleep.oldest).toBe(health.floor);
 });
 it('para tras 3 tramos seguidos sin datos, y un 204 cuenta como tramo sin datos', () => {
  const health = fresh();
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 204, []);
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 204, []);
  expect(health.kinds.vo2.done).toBe(false);
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 204, []);
  expect(health.kinds.vo2).toMatchObject({ done: true, skipped: null, days: 0, emptyDays: EMPTY_STOP_DAYS });
 });
 it('un tramo con datos reinicia la cuenta de tramos vacíos', () => {
  const health = fresh();
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 200, []);
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 200, []);
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 200, [row('2026-09-20')]);
  expect(health.kinds.vo2).toMatchObject({ done: false, emptyDays: 0 });
 });
 it('con un 400 por rango demasiado grande reduce el tramo a 7 días y sigue desde el mismo punto', () => {
  const health = fresh();
  applyResult(health, 'steps', nextChunk(health, 'steps')!, 400, []);
  expect(health.kinds.steps).toMatchObject({ done: false, size: 7, skipped: null });
  expect(nextChunk(health, 'steps')).toEqual({ from: '2026-12-03', to: '2026-12-09' });
  // Con tramos de 7 días la regla sigue siendo 90 días sin datos, no 3 semanas.
  for (let i = 0; i < 5; i++) applyResult(health, 'steps', nextChunk(health, 'steps')!, 200, []);
  expect(health.kinds.steps.done).toBe(false);
 });
 it('403 o 404 en un dato lo omite sin error y deja seguir a los demás', () => {
  const health = fresh();
  applyResult(health, 'vo2', nextChunk(health, 'vo2')!, 403, []);
  expect(health.kinds.vo2).toMatchObject({ done: true, skipped: 403 });
  expect(nextChunk(health, 'vo2')).toBeNull();
  expect(nextChunk(health, 'sleep')).not.toBeNull();
  expect(healthDone(health)).toBe(false);
 });
 it('un histórico interrumpido continúa desde el día más antiguo ya guardado', () => {
  const health = fresh(false, { sleep: '2025-03-01' });
  applyResult(health, 'sleep', nextChunk(health, 'sleep')!, 200, [row('2026-12-01')]);
  expect(nextChunk(health, 'sleep')).toEqual({ from: '2025-01-30', to: '2025-02-28' });
 });
});

describe('sincronización diaria', () => {
 it('pide los últimos 3 días una sola vez por dato', () => {
  const health = fresh(true);
  expect(health.mode).toBe('reciente');
  const chunk = nextChunk(health, 'sleep')!;
  expect(chunk).toEqual({ from: '2026-12-06', to: '2026-12-09' });
  applyResult(health, 'sleep', chunk, 200, [row('2026-12-09')]);
  expect(nextChunk(health, 'sleep')).toBeNull();
 });
});

describe('textos', () => {
 it('la HRV no se lee de Garmin', () => {
  expect(HEALTH_KINDS).toEqual(['sleep', 'steps', 'heart', 'vo2']);
  expect(HEALTH_KINDS.map(kind => healthUrl(kind, '2026-12-03', '2026-12-09')).join(' ')).not.toContain('hrv');
 });
 it('las direcciones usan fechas YYYY-MM-DD', () => {
  expect(healthUrl('steps', '2026-12-03', '2026-12-09')).toBe('https://personal.connectapi.garmin.com/usersummary-service/stats/steps/daily/2026-12-03/2026-12-09');
  expect(healthUrl('sleep', '2026-12-03', '2026-12-09')).toContain('dailySleepSummariesByDate?startDate=2026-12-03&endDate=2026-12-09');
 });
 it('la tarjeta dice desde cuándo hay cada dato y cuáles no existen', () => {
  expect(coverageText({ first: '2024-01-02', syncedAt: null, kinds: { sleep: '2024-01-02', steps: '2024-01-05', heart: null, vo2: null } }))
   .toBe('Sueño desde el 2 de enero de 2024; pasos desde el 5 de enero de 2024. Sin datos de pulsaciones ni de VO2 máx en Garmin.');
 });
});
