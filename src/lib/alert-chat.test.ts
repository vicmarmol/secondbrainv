import { describe, expect, it } from 'vitest';
import { alertBody, alertHintLine, alertText, alertVisual, introIsFaithful, ONLY_HERE, replyStep, templateIntro, weekQuestionMetric, type AlertState } from './alert-chat';
import { stepsAlert, trainingAlert, type AlertResult } from './alerts';
import { DEFAULT_GOAL_SETTINGS, weeklyTraining } from './goals';

// Friday 11 December 2026, 12:00 in Spain; one session done on Monday, three by now the week before.
const NOW = new Date('2026-12-11T11:00:00Z');
const DONE = ['2026-12-07T18:00:00Z', '2026-11-30T18:00:00Z', '2026-12-01T18:00:00Z', '2026-12-03T18:00:00Z'];
const SYNCED = { calendar: null, garmin: '2026-12-11T08:00:00Z' };
const week = (target: number, avoid = {}, done = DONE) => trainingAlert('6 entrenos por semana', weeklyTraining({ ...DEFAULT_GOAL_SETTINGS, target }, done, [], NOW, SYNCED, avoid));
const state = (result: AlertResult, extra: Partial<AlertState> = {}): AlertState => ({ result, week: '2026-12-07', weekTarget: null, skipDays: [], blocked: [], pending: null, pendingTarget: null, ...extra });
const reply = (intent: 'anadir' | 'cambiar' | 'objetivo' | 'si' | 'no' | 'otra', extra = {}) => ({ intent, days: [], slots: [], target: 0, ...extra });

describe('texto del aviso', () => {
 it('por detrás en entrenos: propone los huecos y pregunta si los añade al calendario', () => {
  const behind = week(6);
  expect(behind.onPace).toBe(false);
  const text = alertText(templateIntro(behind), behind);
  expect(text).toContain('llevas 1 de 6 entrenos');
  expect(text).toContain('llevabas 3');
  expect(text).toContain('- viernes, 11 de diciembre, 18:00–19:00');
  expect(text.endsWith('¿Los añado a tu calendario?')).toBe(true);
 });
 it('a ritmo: solo ánimo, sin huecos ni preguntas', () => {
  const fine = week(1);
  expect(fine.onPace).toBe(true);
  expect(alertBody(fine)).toBe('');
  expect(alertText(templateIntro(fine), fine)).not.toMatch(/[?¿]/);
 });
 it('por detrás en pasos: da la media diaria que necesita', () => {
  const steps = stepsAlert('70.000 pasos por semana', { target: 70_000, reminderDays: [1], reminderTime: '08:00' }, [{ day: '2026-12-07', steps: 8000 }, { day: '2026-12-08', steps: 6000 }], NOW, null);
  expect(alertBody(steps)).toBe('Te faltan 56.000 pasos: unos 18.700 al día hasta el domingo.');
 });
});

describe('texto redactado por la IA', () => {
 const behind = week(6);
 it('se acepta si solo usa las cifras calculadas', () => {
  expect(introIsFaithful('Ya es viernes y llevas 1 de 6 entrenos. La semana pasada a estas alturas ibas por 3, así que vas 2 por detrás. ¡Ánimo, que aún hay margen!', behind)).toBe(true);
 });
 it('se descarta si inventa o cambia una cifra, en dígitos o en palabras', () => {
  expect(introIsFaithful('Es viernes y llevas 2 de 6 entrenos, vas un poco por detrás pero bien.', { ...behind, done: 1, previousByNow: 3, remaining: 5 })).toBe(true);
  expect(introIsFaithful('Es viernes y llevas 4 de 6 entrenos, vas un poco por detrás pero bien.', behind)).toBe(false);
  expect(introIsFaithful('Es viernes y llevas 1 de 6 entrenos: te quedan cuatro por hacer esta semana.', behind)).toBe(false);
  expect(introIsFaithful('Es viernes y llevas 1 de 6 entrenos, un 17% del objetivo de la semana.', behind)).toBe(false);
 });
 it('se descarta si hace preguntas', () => {
  expect(introIsFaithful('Es viernes y llevas 1 de 6 entrenos. ¿Te animas a salir hoy un rato?', behind)).toBe(false);
 });
});

describe('gráfico del aviso', () => {
 it('es una línea con esta semana hasta hoy, la semana pasada y el ritmo del objetivo', () => {
  const visual = alertVisual(week(6));
  expect(visual.kind).toBe('line');
  expect(visual.series?.map(line => line.name)).toEqual(['Esta semana', 'Semana pasada', 'Ritmo del objetivo']);
  expect(visual.series?.[0]?.values).toEqual([1, 1, 1, 1, 1, null, null]);
  expect(visual.series?.[1]?.values).toEqual([1, 2, 2, 3, 3, 3, 3]);
  expect(visual.series?.[2]).toMatchObject({ dashed: true, values: [0.9, 1.7, 2.6, 3.4, 4.3, 5.1, 6] });
  expect(visual.period).toBe('semana del 7 de diciembre al 13 de diciembre');
 });
});

describe('respuestas en la conversación de un aviso', () => {
 const behind = week(6);
 it('«sí» tras la pregunta del calendario pide los borradores; nada más', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('si'), '2026-12-07')).toEqual({ kind: 'drafts' });
  expect(replyStep(state(behind), reply('si'), '2026-12-07')).toEqual({ kind: 'text', text: ONLY_HERE });
 });
 it('«el viernes no puedo» descarta ese día y los huecos se recalculan con las mismas reglas', () => {
  const step = replyStep(state(behind), reply('cambiar', { days: [4] }), '2026-12-07');
  expect(step).toMatchObject({ kind: 'change', skipDays: ['2026-12-11'], note: 'Entendido, sin el viernes.' });
  const again = week(6, { skipDays: ['2026-12-11'] });
  expect(again.proposals.some(item => item.start.startsWith('2026-12-11'))).toBe(false);
  expect(again.proposals.length).toBe(4);
  expect(again.unplaced).toBe(1);
 });
 it('una hora descartada no se vuelve a proponer', () => {
  const first = behind.proposals[0]!;
  const again = week(6, { blocked: [{ start: first.start, end: first.end }] });
  expect(again.proposals.some(item => item.start < first.end && item.end > first.start)).toBe(false);
 });
 it('el objetivo de la semana se cambia solo tras confirmarlo', () => {
  expect(replyStep(state(behind), reply('objetivo', { target: 4 }), '2026-12-07')).toEqual({ kind: 'askTarget', target: 4 });
  expect(replyStep(state(behind, { pending: 'target', pendingTarget: 4 }), reply('si'), '2026-12-07')).toEqual({ kind: 'setTarget', target: 4 });
  expect(replyStep(state(behind, { pending: 'target', pendingTarget: 4 }), reply('no'), '2026-12-07')).toMatchObject({ kind: 'text' });
  expect(replyStep(state(behind), reply('objetivo', { target: 40 }), '2026-12-07')).toMatchObject({ kind: 'text' });
 });
 it('cualquier otra cosa se manda al chat', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('otra'), '2026-12-07')).toEqual({ kind: 'text', text: ONLY_HERE });
 });
 it('un aviso de una semana anterior no cambia nada', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('si'), '2026-12-14')).toMatchObject({ kind: 'text' });
 });
});

describe('línea de Avisos bajo una respuesta del chat', () => {
 it('solo en preguntas sobre entrenos o pasos de esta semana', () => {
  expect(weekQuestionMetric('¿Cómo voy con mis entrenos?')).toBe('entrenos');
  expect(weekQuestionMetric('¿Cuántos entrenos llevo esta semana?')).toBe('entrenos');
  expect(weekQuestionMetric('¿cuántos pasos llevo esta semana?')).toBe('pasos');
  expect(weekQuestionMetric('¿Cuántos pasos di ayer?')).toBeNull();
  expect(weekQuestionMetric('¿Cuántos entrenos hice el mes pasado?')).toBeNull();
  expect(weekQuestionMetric('¿Cuántos km en bici llevo esta semana?')).toBeNull();
  expect(weekQuestionMetric('¿Cuánto dormí esta semana?')).toBeNull();
 });
 it('enlaza a la conversación del aviso si hay regla, o a Reglas si no', () => {
  expect(alertHintLine('abc', true)).toBe('[Tienes un aviso para este objetivo](/avisos?aviso=abc)');
  expect(alertHintLine(null, false)).toBe('¿Quieres que te avise de cómo vas? [Crea una regla en Avisos](/avisos?tab=reglas)');
 });
});
