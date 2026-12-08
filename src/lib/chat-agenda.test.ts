import { describe, expect, it } from 'vitest';
import { agendaDays, agendaPlan, agendaRange, dedupeEvents, emptyAgendaAnswer, eventTime, insideIndexedWindow, isNear, matchesTerms, needsRefresh, overlapsRange, pickEvents, rangeBounds, sortEvents, type AgendaEvent } from './chat-agenda';
import type { EventDetails } from './calendar-events';

// Tuesday 8 December 2026, 20:37 in Spain.
const now = new Date('2026-12-08T19:37:00Z');
const days = (question: string, at = now) => { const range = agendaRange(question, at); return range ? [range.from, range.to] : null; };
const details = (start: string, end: string, extra: Partial<EventDetails> = {}): EventDetails => ({ start, end, allDay: !start.includes('T'), calendarId: 'c', calendar: 'Personal', location: null, attendees: [], attendeeCount: 0, recurring: false, ...extra });
const event = (id: string, title: string, start: string, end: string, extra: Partial<EventDetails> = {}): AgendaEvent => { const d = details(start, end, extra); return { id, title, details: d, text: '', url: null, calendars: [d.calendar] }; };

describe('dates in agenda questions, relative to today in Spain', () => {
 it('understands hoy, mañana and pasado mañana', () => {
  expect(days('¿Qué tengo hoy?')).toEqual(['2026-12-08', '2026-12-08']);
  expect(days('¿Qué tengo mañana?')).toEqual(['2026-12-09', '2026-12-09']);
  expect(days('¿Mañana tengo algo?')).toEqual(['2026-12-09', '2026-12-09']);
  expect(days('¿qué tengo pasado mañana?')).toEqual(['2026-12-10', '2026-12-10']);
 });
 it('does not take the morning for tomorrow', () => {
  expect(days('¿qué tengo el jueves por la mañana?')).toEqual(['2026-12-10', '2026-12-10']);
  expect(days('¿qué tengo esta mañana?')).toEqual(['2026-12-08', '2026-12-08']);
  expect(days('¿qué tengo mañana por la mañana?')).toEqual(['2026-12-09', '2026-12-09']);
 });
 it('uses Spain\'s date late at night, not the UTC one', () => {
  expect(days('¿qué tengo hoy?', new Date('2026-12-08T23:30:00Z'))).toEqual(['2026-12-09', '2026-12-09']);
 });
 it('understands weekdays', () => {
  expect(days('¿qué tengo el jueves?')).toEqual(['2026-12-10', '2026-12-10']);
  expect(days('¿qué tengo el martes?')).toEqual(['2026-12-08', '2026-12-08']);
  expect(days('¿qué tengo el lunes?')).toEqual(['2026-12-14', '2026-12-14']);
  expect(days('¿qué tengo el jueves que viene?')).toEqual(['2026-12-10', '2026-12-10']);
  expect(days('¿qué tengo el martes que viene?')).toEqual(['2026-12-15', '2026-12-15']);
  expect(days('¿qué tuve el jueves pasado?')).toEqual(['2026-12-03', '2026-12-03']);
  expect(days('¿qué tuve el jueves?')).toEqual(['2026-12-03', '2026-12-03']);
  expect(days('¿qué tengo el jueves de la semana que viene?')).toEqual(['2026-12-17', '2026-12-17']);
 });
 it('understands weekends and weeks, Monday to Sunday', () => {
  expect(days('¿qué tengo este fin de semana?')).toEqual(['2026-12-12', '2026-12-13']);
  expect(days('¿qué tengo el fin de semana que viene?')).toEqual(['2026-12-19', '2026-12-20']);
  expect(days('¿qué tengo la semana que viene?')).toEqual(['2026-12-14', '2026-12-20']);
  expect(days('¿qué tengo esta semana?')).toEqual(['2026-12-07', '2026-12-13']);
  expect(days('¿qué tuve la semana pasada?')).toEqual(['2026-11-30', '2026-12-06']);
 });
 it('understands months and written dates, taking the next one to come', () => {
  expect(days('¿qué tengo en enero?')).toEqual(['2027-01-01', '2027-01-31']);
  expect(days('¿qué tengo en diciembre?')).toEqual(['2026-12-01', '2026-12-31']);
  expect(days('¿qué tengo el 14 de marzo?')).toEqual(['2027-03-14', '2027-03-14']);
  expect(days('¿qué tengo el 20 de diciembre?')).toEqual(['2026-12-20', '2026-12-20']);
  expect(days('¿qué tengo el 14 de marzo de 2028?')).toEqual(['2028-03-14', '2028-03-14']);
  expect(days('¿qué tengo del 14 al 20 de marzo?')).toEqual(['2027-03-14', '2027-03-20']);
  expect(days('¿qué tengo el mes que viene?')).toEqual(['2027-01-01', '2027-01-31']);
  expect(days('¿qué tengo el 14/03?')).toEqual(['2027-03-14', '2027-03-14']);
 });
 it('takes the last one gone when the question is in the past', () => {
  expect(days('¿qué tuve en octubre?')).toEqual(['2026-10-01', '2026-10-31']);
  expect(days('¿qué reuniones tuve el 14 de marzo?')).toEqual(['2026-03-14', '2026-03-14']);
  expect(days('¿qué tuve ayer?')).toEqual(['2026-12-07', '2026-12-07']);
 });
 it('finds no date where there is none, or an impossible one', () => {
  expect(days('¿cuándo es la boda de Sandra?')).toBeNull();
  expect(days('¿qué tengo el 31 de febrero?')).toBeNull();
 });
});

describe('what an agenda question looks up', () => {
 const thursday = agendaRange('el jueves', now);
 it('leaves questions that are not about the agenda alone', () => { expect(agendaPlan({ agenda: false, mode: 'fechas', terms: [] }, thursday, now)).toBeNull(); });
 it('lists the day or period asked for', () => { expect(agendaPlan({ agenda: true, mode: 'fechas', terms: [] }, thursday, now)).toMatchObject({ kind: 'range', range: { from: '2026-12-10', to: '2026-12-10' } }); });
 it('looks for the last and the next meeting with someone', () => {
  expect(agendaPlan({ agenda: true, mode: 'ultima', terms: ['Ana'] }, null, now)).toEqual({ kind: 'last', terms: ['Ana'] });
  expect(agendaPlan({ agenda: true, mode: 'proxima', terms: ['Ana'] }, null, now)).toEqual({ kind: 'next', terms: ['Ana'] });
 });
 it('searches a named event without a date', () => { expect(agendaPlan({ agenda: true, mode: 'buscar', terms: ['boda', 'Sandra'] }, null, now)).toEqual({ kind: 'search', terms: ['boda', 'Sandra'] }); });
 it('looks seven days ahead when nothing is named', () => { expect(agendaPlan({ agenda: true, mode: 'fechas', terms: [] }, null, now)).toMatchObject({ kind: 'range', range: { from: '2026-12-08', to: '2026-12-14' } }); });
});

describe('indexed window and refresh', () => {
 const synced = '2026-12-08T19:00:00Z';
 it('is 12 months back and 6 ahead', () => {
  expect(insideIndexedWindow({ from: '2025-12-08', to: '2025-12-08' }, now, synced)).toBe(true);
  expect(insideIndexedWindow({ from: '2025-12-07', to: '2025-12-07' }, now, synced)).toBe(false);
  expect(insideIndexedWindow({ from: '2027-06-08', to: '2027-06-08' }, now, synced)).toBe(true);
  expect(insideIndexedWindow({ from: '2027-06-09', to: '2027-06-09' }, now, synced)).toBe(false);
  expect(insideIndexedWindow({ from: '2027-06-01', to: '2027-06-30' }, now, synced)).toBe(false);
 });
 it('refreshes near dates when the last sync is older than five minutes', () => {
  expect(isNear({ from: '2026-12-10', to: '2026-12-10' }, now)).toBe(true);
  expect(isNear({ from: '2027-01-01', to: '2027-01-31' }, now)).toBe(false);
  expect(isNear({ from: '2026-10-01', to: '2026-10-31' }, now)).toBe(false);
  expect(needsRefresh('2026-12-08T19:33:00Z', now)).toBe(false);
  expect(needsRefresh('2026-12-08T19:30:00Z', now)).toBe(true);
  expect(needsRefresh(null, now)).toBe(true);
 });
});

describe('events in an answer', () => {
 const vacation = event('v', 'Vacaciones', '2026-12-14', '2026-12-18');
 it('includes Monday-to-Friday vacations on Wednesday and every covered day, not Saturday', () => {
  for (const day of ['14', '15', '16', '17', '18']) {
   expect(overlapsRange(vacation.details, rangeBounds({ from: `2026-12-${day}`, to: `2026-12-${day}` }))).toBe(true);
  }
  expect(overlapsRange(vacation.details, rangeBounds({ from: '2026-12-19', to: '2026-12-19' }))).toBe(false);
  expect(overlapsRange(vacation.details, rangeBounds({ from: '2026-12-13', to: '2026-12-13' }))).toBe(false);
 });
 it('includes events overlapping a range even when neither endpoint is inside it', () => {
  expect(overlapsRange(vacation.details, rangeBounds({ from: '2026-12-15', to: '2026-12-17' }))).toBe(true);
  expect(overlapsRange(vacation.details, rangeBounds({ from: '2026-12-18', to: '2026-12-20' }))).toBe(true);
 });
 it('uses exclusive timed ends and Madrid days, including overnight events', () => {
  const wednesday = rangeBounds({ from: '2026-12-16', to: '2026-12-16' });
  expect(overlapsRange(details('2026-12-15T22:00:00Z', '2026-12-16T01:00:00Z'), wednesday)).toBe(true);
  expect(overlapsRange(details('2026-12-15T22:00:00Z', '2026-12-15T23:00:00Z'), wednesday)).toBe(false);
  expect(overlapsRange(details('2026-12-16T23:00:00Z', '2026-12-17T01:00:00Z'), wednesday)).toBe(false);
  expect(overlapsRange(details('2026-12-16T12:00:00Z', '2026-12-16T12:00:00Z'), wednesday)).toBe(true);
 });
 it('counts a multi-day event on every overlapping day rather than declaring the middle empty', () => {
  expect(agendaDays({ from: '2026-12-16', to: '2026-12-19' }, [vacation])?.map(day => day.events)).toEqual([1, 1, 1, 0]);
 });
 const standup = event('a', 'Standup', '2026-12-10T08:00:00.000Z', '2026-12-10T08:30:00.000Z');
 const lunch = event('b', 'Comida con Ana', '2026-12-10T13:00:00.000Z', '2026-12-10T14:30:00.000Z', { attendees: [{ name: 'Ana López', email: 'ana@example.com', response: 'aceptado' }] });
 const holiday = event('c', 'Festivo', '2026-12-10', '2026-12-10');
 it('appear once when the same event is in two calendars', () => {
  const copy = event('z', 'Standup', '2026-12-10T08:00:00.000Z', '2026-12-10T08:30:00.000Z', { calendar: 'Equipo' });
  const unique = dedupeEvents([standup, copy, lunch]);
  expect(unique.map(e => e.id)).toEqual(['a', 'b']);
  expect(unique[0]?.calendars).toEqual(['Personal', 'Equipo']);
 });
 it('are ordered by time, all-day first', () => { expect(sortEvents([lunch, standup, holiday]).map(e => e.id)).toEqual(['c', 'a', 'b']); });
 it('show start and end in Spain\'s time, or todo el día', () => {
  expect(eventTime(standup.details)).toBe('09:00–09:30');
  expect(eventTime(holiday.details)).toBe('todo el día');
 });
 it('name the days without events', () => {
  expect(agendaDays({ from: '2026-12-10', to: '2026-12-11' }, [standup, lunch])).toEqual([{ day: 'jueves, 10 de diciembre de 2026', events: 2 }, { day: 'viernes, 11 de diciembre de 2026', events: 0 }]);
  expect(emptyAgendaAnswer(agendaRange('el viernes', now)!, ['Personal'], { live: false, stale: false, syncedAt: null })).toBe('No tienes ningún evento el viernes, 11 de diciembre de 2026. He mirado tu calendario: Personal.');
 });
 it('match by title and by attendee name or email, ignoring accents', () => {
  expect(matchesTerms(lunch, ['ana lopez'])).toBe(true);
  expect(matchesTerms(lunch, ['ana@example.com'])).toBe(true);
  expect(matchesTerms(lunch, ['reunión', 'Ana'])).toBe(true);
  expect(matchesTerms(standup, ['Ana'])).toBe(false);
 });
 it('give the most recent past one and the nearest to come', () => {
  const old = event('o', 'Comida con Ana', '2026-11-02T13:00:00.000Z', '2026-11-02T14:00:00.000Z');
  const older = event('p', 'Comida con Ana', '2026-10-02T13:00:00.000Z', '2026-10-02T14:00:00.000Z');
  const far = event('f', 'Comida con Ana', '2027-01-15T13:00:00.000Z', '2027-01-15T14:00:00.000Z');
  expect(pickEvents([older, far, lunch, old], 'last', now, 1).map(e => e.id)).toEqual(['o']);
  expect(pickEvents([older, far, lunch, old], 'next', now, 1).map(e => e.id)).toEqual(['b']);
  expect(pickEvents([older, far, lunch, old], 'search', now, 8).map(e => e.id)).toEqual(['b', 'f', 'o', 'p']);
 });
 it('count today\'s all-day event as still to come', () => { expect(pickEvents([event('t', 'Puente', '2026-12-08', '2026-12-08')], 'next', now, 1)).toHaveLength(1); });
});
