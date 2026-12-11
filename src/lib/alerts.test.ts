import { describe, expect, it } from 'vitest';
import { alertMessage, deltaLabel, draftFromParsed, nextCheck, onPace, ruleSchedule, ruleTitle, stepsAlert, trainingAlert } from './alerts';
import { DEFAULT_GOAL_SETTINGS, weeklyTraining } from './goals';

const parsed = { metric: 'entrenos' as const, other: '', period: 'semana' as const, target: 6, days: [] as number[], time: '' };
// Friday 11 December 2026, 11:00 in Spain.
const friday = new Date('2026-12-11T10:00:00Z');

describe('rule drafts', () => {
 it('uses Tuesday, Thursday and Saturday at 8:00 and the default training hours when the sentence gives none', () => {
  const draft = draftFromParsed({ ...parsed, days: [1, 3, 5], time: '08:00' });
  expect(draft).toEqual({ kind: 'draft', rule: { metric: 'entrenos', settings: { target: 6, reminderDays: [1, 3, 5], reminderTime: '08:00', weekdays: { from: '18:00', to: '22:00' }, weekend: { from: '08:00', to: '15:00' } } } });
  expect(draftFromParsed(parsed)).toEqual(draft);
 });
 it('drafts a weekly steps rule and names it', () => {
  const draft = draftFromParsed({ ...parsed, metric: 'pasos', target: 70000 });
  if (draft.kind !== 'draft') throw new Error('no draft');
  expect(draft.rule).toEqual({ metric: 'pasos', settings: { target: 70000, reminderDays: [1, 3, 5], reminderTime: '08:00' } });
  expect(ruleTitle(draft.rule)).toBe('70.000 pasos por semana');
  expect(ruleSchedule(draft.rule)).toBe('Aviso martes, jueves y sábado a las 8:00');
 });
 it('saves nothing for a metric that cannot be measured yet', () => {
  const draft = draftFromParsed({ ...parsed, metric: 'otra', other: 'horas de sueño' });
  expect(draft.kind).toBe('unsupported');
  if (draft.kind === 'unsupported') expect(draft.message).toContain('Todavía no se puede medir «horas de sueño»');
 });
});

describe('alerts', () => {
 it('is on pace with the even pace of the finished days, rounding sessions down', () => {
  expect(onPace(6, 3, 4, true)).toBe(true);
  expect(onPace(6, 2, 4, true)).toBe(false);
  expect(onPace(70000, 39999, 4, false)).toBe(false);
  expect(onPace(70000, 40000, 4, false)).toBe(true);
 });
 it('proposes no gaps when training is on pace and lists them when it is behind', () => {
  const run = (done: string[]) => trainingAlert('6 entrenos por semana', weeklyTraining(DEFAULT_GOAL_SETTINGS, done, [], friday, { calendar: null, garmin: null }));
  const ahead = run(['2026-12-07T07:00:00Z', '2026-12-08T07:00:00Z', '2026-12-09T07:00:00Z']);
  expect(ahead.onPace).toBe(true); expect(ahead.proposals).toEqual([]); expect(alertMessage(ahead)).toBe('Vas a ritmo');
  const behind = run(['2026-12-07T07:00:00Z']);
  expect(behind.onPace).toBe(false); expect(behind.proposals.length).toBe(5);
  expect(alertMessage(behind)).toBe('Vas por detrás: te quedan 5 entrenos esta semana');
 });
 it('adds up the steps of the week and says what is left a day until Sunday', () => {
  const rows = [{ day: '2026-12-07', steps: 8000 }, { day: '2026-12-08', steps: 6000 }, { day: '2026-12-09', steps: 7000 }, { day: '2026-12-10', steps: 5000 }, { day: '2026-12-11', steps: 2000 }, { day: '2026-11-30', steps: 10000 }, { day: '2026-12-04', steps: 24000 }];
  const alert = stepsAlert('70.000 pasos por semana', { target: 70000, reminderDays: [1, 3, 5], reminderTime: '08:00' }, rows, friday, null);
  expect(alert.done).toBe(28000); expect(alert.remaining).toBe(42000); expect(alert.daysLeft).toBe(3); expect(alert.perDay).toBe(14000);
  expect(alert.onPace).toBe(false);
  expect(alertMessage(alert)).toBe('Te faltan 42.000, unos 14.000 al día hasta el domingo');
  // Last week by Friday 11:00: Monday whole plus 11/24 of Friday.
  expect(alert.previousByNow).toBe(21000);
  expect(deltaLabel(alert)).toEqual({ text: '+7.000', tone: 'ahead' });
 });
 it('finds the next chosen day and time', () => {
  expect(nextCheck({ reminderDays: [1, 3, 5], reminderTime: '08:00' }, friday)).toBe('2026-12-12T07:00:00.000Z');
  expect(nextCheck({ reminderDays: [], reminderTime: '08:00' }, friday)).toBeNull();
 });
});
