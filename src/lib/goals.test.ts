import { describe, expect, it } from 'vitest';
import type { AgendaEvent } from './chat-agenda';
import { DEFAULT_GOAL_SETTINGS, goalSettingsSchema, weeklyTraining } from './goals';

// Wednesday 9 December 2026, 10:00 in Spain (UTC+1). The week runs Monday 7 to Sunday 13.
const NOW = new Date('2026-12-09T09:00:00Z');
const synced = { calendar: null, garmin: null };
const event = (start: string, end: string): AgendaEvent => ({ id: start, title: 'Reunión', text: '', url: null, calendars: ['Personal'], details: { allDay: false, start, end, calendar: 'Personal', busy: true } as AgendaEvent['details'] });
const run = (starts: string[], events: AgendaEvent[] = [], settings = DEFAULT_GOAL_SETTINGS, now = NOW) => weeklyTraining(settings, starts, events, now, synced);

describe('entreno semanal', () => {
 it('defaults: 6 a week, reminders Tuesday, Thursday and Saturday at 8:00, 18–22 on weekdays and 8–15 at weekends', () => {
  expect(DEFAULT_GOAL_SETTINGS).toEqual({ target: 6, reminderDays: [1, 3, 5], reminderTime: '08:00', weekdays: { from: '18:00', to: '22:00' }, weekend: { from: '08:00', to: '15:00' } });
  expect(goalSettingsSchema.safeParse({ ...DEFAULT_GOAL_SETTINGS, weekdays: { from: '22:00', to: '18:00' } }).success).toBe(false);
 });
 it('counts this Monday–Sunday week in Spain against the target', () => {
  // Sunday 6 at 23:30 Spain belongs to last week; Monday 7 at 00:30 Spain (still Sunday in UTC) to this one.
  const result = run(['2026-12-06T22:30:00Z', '2026-12-06T23:30:00Z', '2026-12-08T07:24:29Z']);
  expect(result.done).toBe(2);
  expect(result.remaining).toBe(4);
  expect(result.text).toContain('Llevas 2 de 6, te quedan 4.');
  expect(result.days.map(day => day.current)).toEqual([1, 1, 0, 0, 0, 0, 0]);
 });
 it('compares with last week at the same weekday and time', () => {
  // Last week: Monday, Wednesday 09:00 (before 10:00), Wednesday 19:00 (after) and Saturday.
  const result = run(['2026-11-30T08:00:00Z', '2026-12-02T08:00:00Z', '2026-12-02T18:00:00Z', '2026-12-05T09:00:00Z', '2026-12-07T08:00:00Z']);
  expect(result.previousByNow).toBe(2);
  expect(result.previousTotal).toBe(4);
  expect(result.text).toContain('La semana pasada a estas alturas llevabas 2: vas 1 por detrás.');
  expect(result.days.map(day => day.previous)).toEqual([1, 0, 2, 0, 0, 1, 0]);
 });
 it('proposes one hour inside the hours, one a day, from today to Sunday', () => {
  const result = run(['2026-12-07T08:00:00Z', '2026-12-08T08:00:00Z']);
  expect(result.remaining).toBe(4);
  expect(result.proposals).toEqual([
   { day: '2026-12-09', start: '2026-12-09T17:00:00.000Z', end: '2026-12-09T18:00:00.000Z' },
   { day: '2026-12-10', start: '2026-12-10T17:00:00.000Z', end: '2026-12-10T18:00:00.000Z' },
   { day: '2026-12-11', start: '2026-12-11T17:00:00.000Z', end: '2026-12-11T18:00:00.000Z' },
   { day: '2026-12-12', start: '2026-12-12T07:00:00.000Z', end: '2026-12-12T08:00:00.000Z' },
  ]);
  expect(result.text).toContain('Hay hueco para los 4 que te quedan.');
 });
 it('never proposes a day that already has a Garmin activity', () => {
  const result = run(['2026-12-09T07:00:00Z'], [], { ...DEFAULT_GOAL_SETTINGS, target: 2 });
  expect(result.proposals.map(slot => slot.day)).toEqual(['2026-12-10']);
 });
 it('works around calendar events and says so when not every session fits', () => {
  const busy = [event('2026-12-09T17:00:00Z', '2026-12-09T21:00:00Z'), event('2026-12-10T17:00:00Z', '2026-12-10T18:30:00Z'), event('2026-12-11T17:30:00Z', '2026-12-11T20:30:00Z'), event('2026-12-12T06:00:00Z', '2026-12-12T15:00:00Z')];
  const result = run(['2026-12-07T08:00:00Z', '2026-12-08T08:00:00Z'], busy);
  // Wednesday is full, Thursday is free from 19:30, Friday has no whole hour, Saturday is taken, Sunday is free.
  expect(result.proposals.map(slot => slot.start)).toEqual(['2026-12-10T18:30:00.000Z', '2026-12-13T07:00:00.000Z']);
  expect(result.text).toContain('Caben 2 de los 4 que te quedan.');
 });
 it('does not offer time already gone today', () => {
  const result = run([], [], { ...DEFAULT_GOAL_SETTINGS, target: 1 }, new Date('2026-12-09T18:07:00Z'));
  expect(result.proposals).toEqual([{ day: '2026-12-09', start: '2026-12-09T18:15:00.000Z', end: '2026-12-09T19:15:00.000Z' }]);
 });
 it('says the goal is met and proposes nothing', () => {
  const result = run(['2026-12-07T08:00:00Z'], [], { ...DEFAULT_GOAL_SETTINGS, target: 1 });
  expect(result.remaining).toBe(0);
  expect(result.proposals).toEqual([]);
  expect(result.text).toContain('objetivo de la semana cumplido');
 });
});
