import { describe, expect, it } from 'vitest';
import type { AgendaEvent } from './chat-agenda';
import { DEFAULT_GOAL_SETTINGS, goalConversationTitle, goalSettingsSchema, reminderDue, weeklyTraining } from './goals';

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
 it('gives every free day one session before a day that already has an activity', () => {
  const result = run(['2026-12-09T07:00:00Z'], [], { ...DEFAULT_GOAL_SETTINGS, target: 2 });
  expect(result.proposals.map(slot => slot.day)).toEqual(['2026-12-10']);
  expect(result.unplaced).toBe(0);
 });
 it('adds a second session a day only when one a day is not enough, latest days first', () => {
  // Wednesday 10:00, nothing done, 7 wanted: five days left, so two of them take a second session.
  const result = run([], [], { ...DEFAULT_GOAL_SETTINGS, target: 7 });
  expect(result.proposals.map(slot => slot.start)).toEqual([
   '2026-12-09T17:00:00.000Z', '2026-12-10T17:00:00.000Z', '2026-12-11T17:00:00.000Z',
   '2026-12-12T07:00:00.000Z', '2026-12-12T10:00:00.000Z', '2026-12-13T07:00:00.000Z', '2026-12-13T10:00:00.000Z',
  ]);
  expect(result.unplaced).toBe(0);
 });
 it('proposes on a day with one activity, never on a day with two, and never more than two a day', () => {
  // Friday 11 at 12:00: one activity today, two on Saturday is impossible yet, so: Fri has 1, Sat and Sun are free.
  const now = new Date('2026-12-11T11:00:00Z');
  const result = run(['2026-12-11T07:00:00Z'], [], { ...DEFAULT_GOAL_SETTINGS, target: 9 }, now);
  expect(result.remaining).toBe(8);
  expect(result.proposals.map(slot => slot.start)).toEqual(['2026-12-11T17:00:00.000Z', '2026-12-12T07:00:00.000Z', '2026-12-12T10:00:00.000Z', '2026-12-13T07:00:00.000Z', '2026-12-13T10:00:00.000Z']);
  expect(result.unplaced).toBe(3);
  const two = run(['2026-12-11T06:00:00Z', '2026-12-11T07:00:00Z'], [], { ...DEFAULT_GOAL_SETTINGS, target: 9 }, now);
  expect(two.proposals.some(slot => slot.day === '2026-12-11')).toBe(false);
 });
 it('keeps the second session of a day clear of events and of the first one', () => {
  // Sunday 13 at 7:00: free 8:00–9:30 and 11:00–15:00, so the second session waits for the later gap.
  const result = run([], [event('2026-12-13T08:30:00Z', '2026-12-13T10:00:00Z')], { ...DEFAULT_GOAL_SETTINGS, target: 2 }, new Date('2026-12-13T06:00:00Z'));
  expect(result.proposals.map(slot => slot.start)).toEqual(['2026-12-13T07:00:00.000Z', '2026-12-13T10:00:00.000Z']);
 });
 it('leaves two hours between two sessions of the same day, done or proposed', () => {
  // Proposed and proposed: Saturday 8:00–9:00, so the second cannot start before 11:00.
  const both = run([], [], { ...DEFAULT_GOAL_SETTINGS, target: 7 });
  expect(both.proposals.filter(slot => slot.day === '2026-12-12').map(slot => slot.start)).toEqual(['2026-12-12T07:00:00.000Z', '2026-12-12T10:00:00.000Z']);
  // Done and proposed: Wednesday 18:30, an activity ended at 18:00, so today's session waits until 20:00.
  const now = new Date('2026-12-09T17:30:00Z');
  const after = weeklyTraining({ ...DEFAULT_GOAL_SETTINGS, target: 12 }, [{ start: '2026-12-09T16:00:00Z', end: '2026-12-09T17:00:00Z' }], [], now, synced);
  expect(after.proposals.filter(slot => slot.day === '2026-12-09').map(slot => slot.start)).toEqual(['2026-12-09T19:00:00.000Z']);
  // It ended at 19:30: two hours later there is no whole hour left before 22:00.
  const late = weeklyTraining({ ...DEFAULT_GOAL_SETTINGS, target: 12 }, [{ start: '2026-12-09T17:30:00Z', end: '2026-12-09T18:30:00Z' }], [], new Date('2026-12-09T18:40:00Z'), synced);
  expect(late.proposals.some(slot => slot.day === '2026-12-09')).toBe(false);
 });
 it('runs the reminder once on its days, from its time on, in Spain', () => {
  // Defaults: Tuesday, Thursday and Saturday at 8:00. Thursday 10 December 2026.
  expect(reminderDue(DEFAULT_GOAL_SETTINGS, new Date('2026-12-10T06:59:00Z'), null)).toBe(false);
  expect(reminderDue(DEFAULT_GOAL_SETTINGS, new Date('2026-12-10T07:00:10Z'), null)).toBe(true);
  expect(reminderDue(DEFAULT_GOAL_SETTINGS, new Date('2026-12-10T15:00:00Z'), '2026-12-08')).toBe(true);
  expect(reminderDue(DEFAULT_GOAL_SETTINGS, new Date('2026-12-10T15:00:00Z'), '2026-12-10')).toBe(false);
  expect(reminderDue(DEFAULT_GOAL_SETTINGS, new Date('2026-12-09T07:00:10Z'), null)).toBe(false);
  expect(reminderDue({ ...DEFAULT_GOAL_SETTINGS, reminderDays: [] }, new Date('2026-12-10T07:00:10Z'), null)).toBe(false);
 });
 it('names the weekly conversation after its Monday', () => {
  expect(goalConversationTitle('2026-12-07')).toBe('Entreno · semana del 7 de diciembre');
 });
 it('says which weekday it is and whether the calendar could not be refreshed', () => {
  expect(run([]).today).toBe(2);
  expect(run([]).calendarStale).toBe(false);
  expect(weeklyTraining(DEFAULT_GOAL_SETTINGS, [], [], NOW, { ...synced, calendarStale: true }).calendarStale).toBe(true);
 });
 it('works around calendar events and says so when not every session fits', () => {
  const busy = [event('2026-12-09T17:00:00Z', '2026-12-09T21:00:00Z'), event('2026-12-10T17:00:00Z', '2026-12-10T20:00:00Z'), event('2026-12-11T17:30:00Z', '2026-12-11T20:30:00Z'), event('2026-12-12T06:00:00Z', '2026-12-12T15:00:00Z')];
  const result = run(['2026-12-07T08:00:00Z', '2026-12-08T08:00:00Z'], busy);
  // Wednesday is full, Thursday has one hour from 21:00, Friday has no whole hour, Saturday is taken, Sunday is free.
  // Not enough with one a day, so Sunday takes a second one.
  expect(result.proposals.map(slot => slot.start)).toEqual(['2026-12-10T20:00:00.000Z', '2026-12-13T07:00:00.000Z', '2026-12-13T10:00:00.000Z']);
  expect(result.text).toContain('Caben 3 de los 4 que te quedan.');
  expect(result.unplaced).toBe(1);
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
