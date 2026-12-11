import { describe, expect, it } from 'vitest';
import { draftFromParsed, dueStep, nextCheck, onPace, ruleSchedule, ruleTitle, scheduleAfter, scheduleAfterFailure, stepsAlert, trainingAlert } from './alerts';
import { alertNotes, draftLabel } from './alert-chat';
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
 it('is on pace when what is done reaches target × days gone by counting today ÷ 7, rounded down', () => {
  // Friday is the fifth day: 3 × 5 ÷ 7 rounds down to 2.
  expect(onPace(3, 1, 4)).toBe(false);
  expect(onPace(3, 2, 4)).toBe(true);
  expect(onPace(6, 4, 4)).toBe(true);
  expect(onPace(6, 3, 4)).toBe(false);
  expect(onPace(70000, 49999, 4)).toBe(false);
  expect(onPace(70000, 50000, 4)).toBe(true);
  expect(onPace(3, 0, 0)).toBe(true);
 });
 it('proposes no gaps when training is on pace and lists them when it is behind', () => {
  const run = (done: string[]) => trainingAlert('6 entrenos por semana', weeklyTraining(DEFAULT_GOAL_SETTINGS, done, [], friday, { calendar: null, garmin: null }));
  const ahead = run(['2026-12-07T07:00:00Z', '2026-12-08T07:00:00Z', '2026-12-09T07:00:00Z', '2026-12-10T07:00:00Z']);
  expect(ahead.onPace).toBe(true); expect(ahead.proposals).toEqual([]); expect(alertNotes(ahead)).toBe('');
  const behind = run(['2026-12-07T07:00:00Z']);
  expect(behind.onPace).toBe(false); expect(behind.proposals.length).toBe(5);
  expect(draftLabel(behind)).toBe('Te he buscado 5 huecos');
 });
 it('adds up the steps of the week and says what is left a day until Sunday', () => {
  const rows = [{ day: '2026-12-07', steps: 8000 }, { day: '2026-12-08', steps: 6000 }, { day: '2026-12-09', steps: 7000 }, { day: '2026-12-10', steps: 5000 }, { day: '2026-12-11', steps: 2000 }, { day: '2026-11-30', steps: 10000 }, { day: '2026-12-04', steps: 24000 }];
  const alert = stepsAlert('70.000 pasos por semana', { target: 70000, reminderDays: [1, 3, 5], reminderTime: '08:00' }, rows, friday, null);
  expect(alert.done).toBe(28000); expect(alert.remaining).toBe(42000); expect(alert.daysLeft).toBe(3); expect(alert.perDay).toBe(14000);
  expect(alert.onPace).toBe(false);
  expect(alertNotes(alert)).toBe('Te faltan 42.000 pasos: unos 14.000 al día hasta el domingo.');
  // Last week by Friday 11:00: Monday whole plus 11/24 of Friday.
  expect(alert.previousByNow).toBe(21000);
 });
 it('finds the next chosen day and time', () => {
  expect(nextCheck({ reminderDays: [1, 3, 5], reminderTime: '08:00' }, friday)).toBe('2026-12-12T07:00:00.000Z');
  expect(nextCheck({ reminderDays: [], reminderTime: '08:00' }, friday)).toBeNull();
 });
});

describe('scheduled checks', () => {
 const settings = { reminderDays: [1, 3, 5], reminderTime: '08:00' };
 const idle = { next_check_at: null as string | null, check_attempts: 0, check_lease_until: null as string | null, check_garmin: null as string | null };
 // Saturday 12 December 2026, 08:00 in Spain.
 const due = '2026-12-12T07:00:00.000Z';
 it('«martes, jueves y sábado a las 8:00» runs on the first round after 8:00 in Spain, not before', () => {
  expect(nextCheck(settings, friday)).toBe(due);
  expect(dueStep({ ...idle, next_check_at: due }, new Date('2026-12-12T06:00:05Z'))).toBe('wait');
  expect(dueStep({ ...idle, next_check_at: due }, new Date('2026-12-12T07:00:05Z'))).toBe('sync');
  expect(dueStep({ ...idle, next_check_at: due, check_attempts: 1, check_garmin: 'al_dia' }, new Date('2026-12-12T07:00:40Z'))).toBe('check');
 });
 it('follows the clock of Spain in summer too', () => {
  expect(nextCheck(settings, new Date('2026-07-06T10:00:00Z'))).toBe('2026-07-07T06:00:00.000Z');
 });
 it('moves to the next chosen day once a check is done', () => {
  expect(scheduleAfter(settings, new Date('2026-12-12T07:00:50Z'))).toMatchObject({ next_check_at: '2026-12-15T07:00:00.000Z', check_attempts: 0, last_check_error: null });
 });
 it('does nothing with a rule another round is working on, or that has no date yet', () => {
  expect(dueStep(idle, friday)).toBe('wait');
  expect(dueStep({ ...idle, next_check_at: due, check_attempts: 1, check_lease_until: '2026-12-12T07:03:00Z' }, new Date('2026-12-12T07:01:00Z'))).toBe('wait');
 });
 it('records a failure and retries once, on the next round, then moves to the next date', () => {
  const failedAt = new Date('2026-12-12T07:00:50Z');
  const first = scheduleAfterFailure(settings, 2, 'Sin conexión', failedAt);
  expect(first).toMatchObject({ last_check_error: 'Sin conexión', check_attempts: 2, check_garmin: null });
  expect(first).not.toHaveProperty('next_check_at');
  const row = { ...idle, next_check_at: due, ...first } as { next_check_at: string; check_attempts: number; check_lease_until: string; check_garmin: null };
  // Not again in the same round…
  expect(dueStep(row, new Date('2026-12-12T07:05:00Z'))).toBe('wait');
  // …but in the next one, from the start.
  expect(dueStep(row, new Date('2026-12-12T08:00:05Z'))).toBe('sync');
  expect(scheduleAfterFailure(settings, 4, 'Sin conexión', new Date('2026-12-12T08:00:50Z'))).toMatchObject({ next_check_at: '2026-12-15T07:00:00.000Z', check_attempts: 0, check_lease_until: null, last_check_error: 'Sin conexión' });
 });
 it('gives up on a check whose two tries were cut short without an answer', () => {
  expect(dueStep({ ...idle, next_check_at: due, check_attempts: 4, check_garmin: 'al_dia' }, new Date('2026-12-12T09:00:05Z'))).toBe('give_up');
 });
});
