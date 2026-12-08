import { describe, expect, it } from 'vitest';
import { readEvent, type EventDetails } from './calendar-events';
import { agendaRange, type AgendaEvent } from './chat-agenda';
import { blocksTime, durationLabel, freeAnswer, freeDays, freeDuration, freePlan, freeRequest, madridInstant } from './chat-free';

// Tuesday 8 December 2026, 20:37 in Spain.
const now = new Date('2026-12-08T19:37:00Z');
const details = (start: string, end: string, extra: Partial<EventDetails> = {}): EventDetails => ({ start, end, allDay: !start.includes('T'), calendarId: 'c', calendar: 'Personal', location: null, attendees: [], attendeeCount: 0, recurring: false, ...extra });
const event = (title: string, start: string, end: string, extra: Partial<EventDetails> = {}): AgendaEvent => { const d = details(start, end, extra); return { id: title, title, details: d, text: '', url: null, calendars: [d.calendar] }; };
const at = (day: string, time: string) => `${day}T${time}:00+01:00`;
const day = { from: '2026-12-09', to: '2026-12-09' };
const clock = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hour12: false });
const gaps = (days: ReturnType<typeof freeDays>) => days.map(d => d.slots.map(s => `${clock.format(s.start)}-${clock.format(s.end)}`));

describe('hours a free-time question asks about', () => {
 it('looks at 8:00–22:00 when it names none', () => {
  expect(freeRequest('¿Cuándo tengo libre el jueves?')).toEqual({ windows: [{ from: 480, to: 1320 }], label: 'entre las 8:00 y las 22:00', minutes: null });
 });
 it('knows the parts of the day', () => {
  expect(freeRequest('¿Tengo hueco mañana por la mañana?').windows).toEqual([{ from: 480, to: 780 }]);
  expect(freeRequest('¿Tengo hueco el jueves a mediodía?').windows).toEqual([{ from: 780, to: 960 }]);
  expect(freeRequest('¿Tengo hueco mañana por la tarde?')).toMatchObject({ windows: [{ from: 960, to: 1200 }], label: 'por la tarde (16:00–20:00)' });
  expect(freeRequest('¿Estoy libre esta noche?').windows).toEqual([{ from: 1200, to: 1440 }]);
  expect(freeRequest('¿Tengo hueco el viernes por la mañana o por la tarde?').windows).toEqual([{ from: 480, to: 780 }, { from: 960, to: 1200 }]);
 });
 it('does not take tomorrow for the morning', () => {
  expect(freeRequest('¿Tengo hueco mañana?').windows).toEqual([{ from: 480, to: 1320 }]);
 });
 it('reads explicit hours, taking 1 to 7 as afternoon', () => {
  expect(freeRequest('¿Tengo hueco el jueves entre las 10 y las 12?')).toMatchObject({ windows: [{ from: 600, to: 720 }], label: 'entre las 10:00 y las 12:00' });
  expect(freeRequest('¿Estoy libre mañana de 4 a 6?').windows).toEqual([{ from: 960, to: 1080 }]);
  expect(freeRequest('¿Tengo hueco mañana a partir de las 17:30?').windows).toEqual([{ from: 1050, to: 1320 }]);
  expect(freeRequest('¿Tengo hueco mañana antes de las 12?').windows).toEqual([{ from: 480, to: 720 }]);
  expect(freeRequest('¿Tengo hueco mañana por la tarde a partir de las 18?').windows).toEqual([{ from: 1080, to: 1200 }]);
 });
 it('reads the duration asked for', () => {
  expect(freeDuration('¿Tengo una hora libre esta semana para una llamada?')).toBe(60);
  expect(freeDuration('¿Tengo media hora mañana?')).toBe(30);
  expect(freeDuration('un hueco de hora y media')).toBe(90);
  expect(freeDuration('un hueco de dos horas y media')).toBe(150);
  expect(freeDuration('¿me caben 45 minutos el jueves?')).toBe(45);
  expect(freeDuration('un hueco de 1,5 horas')).toBe(90);
  expect(freeDuration('¿A qué hora estoy libre mañana?')).toBeNull();
  expect(freeDuration('¿Tengo hueco a las 10 horas?')).toBeNull();
  expect(freeDuration('¿Tengo hueco de 10 a 12h?')).toBeNull();
 });
});

describe('days a free-time question looks at', () => {
 it('uses the next 7 days when it names none', () => {
  expect(freePlan('¿Tengo una hora libre?', null, now)).toMatchObject({ range: { from: '2026-12-08', to: '2026-12-14' }, clip: true, free: { minutes: 60 } });
 });
 it('starts today and stops after 14 days', () => {
  expect(freePlan('¿Tengo hueco esta semana?', agendaRange('¿Tengo hueco esta semana?', now), now)).toMatchObject({ range: { from: '2026-12-08', to: '2026-12-13' }, shortened: false });
  expect(freePlan('¿Tengo hueco en enero?', agendaRange('¿Tengo hueco en enero?', now), now)).toMatchObject({ range: { from: '2027-01-01', to: '2027-01-14' }, shortened: true });
 });
});

describe('gaps worked out from the events', () => {
 const whole = freeRequest('¿cuándo tengo libre?');
 it('offers the whole range on a day without events', () => {
  expect(gaps(freeDays(day, whole, [], null))).toEqual([['08:00-22:00']]);
 });
 it('takes out what each event overlaps and names the events that bound each gap', () => {
  const a = event('Dentista', at('2026-12-09', '10:00'), at('2026-12-09', '11:00'));
  const b = event('Comida', at('2026-12-09', '14:00'), at('2026-12-09', '15:30'));
  const [first] = freeDays(day, whole, [b, a], null);
  expect(gaps([first!])).toEqual([['08:00-10:00', '11:00-14:00', '15:30-22:00']]);
  expect(first!.slots.map(s => [s.after?.title ?? null, s.before?.title ?? null])).toEqual([[null, 'Dentista'], ['Dentista', 'Comida'], ['Comida', null]]);
 });
 it('merges overlapping events and those that start before or end after the range', () => {
  const events = [event('Madrugón', at('2026-12-09', '07:00'), at('2026-12-09', '09:00')), event('A', at('2026-12-09', '12:00'), at('2026-12-09', '13:00')), event('B', at('2026-12-09', '12:30'), at('2026-12-09', '14:00')), event('Cena', at('2026-12-09', '21:00'), at('2026-12-09', '23:30'))];
  expect(gaps(freeDays(day, whole, events, null))).toEqual([['09:00-12:00', '14:00-21:00']]);
 });
 it('blocks every day of an event that spans several days', () => {
  const trip = event('Viaje', at('2026-12-09', '18:00'), at('2026-12-11', '10:00'));
  expect(gaps(freeDays({ from: '2026-12-09', to: '2026-12-11' }, whole, [trip], null))).toEqual([['08:00-18:00'], [], ['10:00-22:00']]);
 });
 it('never lets all-day events block, even when Google marks them as busy, and always names them', () => {
  const birthday = event('Cumpleaños', '2026-12-09', '2026-12-09', { busy: false });
  const holidays = event('Vacaciones', '2026-12-08', '2026-12-10', { busy: true });
  expect(blocksTime(birthday.details)).toBe(false);
  expect(blocksTime(holidays.details)).toBe(false);
  const meeting = event('Dentista', at('2026-12-09', '10:00'), at('2026-12-09', '11:00'));
  const free = freeDays(day, whole, [birthday, holidays, meeting], null);
  expect(gaps(free)).toEqual([['08:00-10:00', '11:00-22:00']]);
  expect(free[0]!.passive.map(e => e.title)).toEqual(['Cumpleaños', 'Vacaciones']);
  const answer = freeAnswer({ calendars: [], live: false, stale: false, syncedAt: null, shortened: false, label: 'el miércoles', request: whole, days: free });
  expect(answer.text).toContain('Ese día también tienes: «Cumpleaños» (todo el día), «Vacaciones» (todo el día, del martes, 8 de diciembre de 2026 al jueves, 10 de diciembre de 2026).');
  expect(answer.cited.map(e => e.title)).toEqual(['Dentista', 'Cumpleaños', 'Vacaciones']);
  // Named on every day it covers, also a day without gaps to list.
  expect(freeDays({ from: '2026-12-08', to: '2026-12-11' }, whole, [holidays], null).map(d => d.passive.length)).toEqual([1, 1, 1, 0]);
 });
 it('lets a timed event marked as free not block', () => {
  expect(gaps(freeDays(day, whole, [event('Recordatorio', at('2026-12-09', '10:00'), at('2026-12-09', '11:00'), { busy: false })], null))).toEqual([['08:00-22:00']]);
 });
 it('only offers gaps of at least the duration asked for', () => {
  const events = [event('A', at('2026-12-09', '08:30'), at('2026-12-09', '12:00')), event('B', at('2026-12-09', '12:45'), at('2026-12-09', '20:00'))];
  expect(gaps(freeDays(day, { ...whole, minutes: 60 }, events, null))).toEqual([['20:00-22:00']]);
  expect(gaps(freeDays(day, whole, events, null))).toEqual([['08:00-08:30', '12:00-12:45', '20:00-22:00']]);
 });
 it('does not offer time already gone today', () => {
  const today = freeDays({ from: '2026-12-08', to: '2026-12-08' }, whole, [], now);
  expect(gaps(today)).toEqual([['20:37-22:00']]);
  expect(freeDays({ from: '2026-12-08', to: '2026-12-08' }, freeRequest('¿tengo hueco hoy por la mañana?'), [], now)[0]).toMatchObject({ slots: [], elapsed: true });
 });
 it('keeps Spain\'s clock on the day the clocks change', () => {
  expect(new Date(madridInstant('2027-03-28', 8 * 60)).toISOString()).toBe('2027-03-28T06:00:00.000Z');
  expect(new Date(madridInstant('2027-03-27', 8 * 60)).toISOString()).toBe('2027-03-27T07:00:00.000Z');
  expect(new Date(madridInstant('2026-12-09', 24 * 60)).toISOString()).toBe('2026-12-09T23:00:00.000Z');
 });
 it('reads busy or free from Google and writes the unusual cases in the event text', () => {
  const calendar = { id: 'c', name: 'Personal' };
  const free = readEvent({ id: '1', summary: 'Festivo', start: { date: '2026-12-08' }, end: { date: '2026-12-09' }, transparency: 'transparent' }, calendar);
  const busy = readEvent({ id: '2', summary: 'Vacaciones', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } }, calendar);
  expect('event' in free && free.event.details.busy).toBe(false);
  expect('event' in busy && busy.event.details.busy).toBe(true);
  expect('event' in busy && busy.event.content).toContain('Disponibilidad: ocupado');
  expect('event' in free && free.event.content).not.toContain('Disponibilidad');
 });
});

describe('free-time answer', () => {
 const base = { calendars: ['Personal'], live: false, stale: false, syncedAt: null, shortened: false };
 it('says clearly when there is no gap and what takes the time', () => {
  const request = freeRequest('¿Tengo una hora libre mañana por la tarde?');
  const meeting = event('Taller', at('2026-12-09', '15:00'), at('2026-12-09', '19:30'));
  const answer = freeAnswer({ ...base, label: 'el miércoles, 9 de diciembre de 2026', request, days: freeDays(day, request, [meeting], null) });
  expect(answer.text).toContain('No tienes ningún hueco libre de al menos 1 h el miércoles, 9 de diciembre de 2026, por la tarde (16:00–20:00).');
  expect(answer.text).toContain('Sin huecos de al menos 1 h. Ocupado por «Taller» (15:00–19:30). Solo queda 19:30–20:00 (30 min), menos de lo que pides (1 h).');
  expect(answer.text).toContain('Solo tengo en cuenta los calendarios conectados (Personal). Si tienes eventos en otros calendarios, no los veo.');
  expect(answer.cited.map(e => e.title)).toEqual(['Taller']);
  expect(answer.slots).toBe(0);
 });
 it('lists several days in order, each with its gaps', () => {
  const request = freeRequest('¿cuándo tengo libre?');
  const answer = freeAnswer({ ...base, label: 'del 9 al 10', request, days: freeDays({ from: '2026-12-09', to: '2026-12-10' }, request, [event('Comida', at('2026-12-10', '14:00'), at('2026-12-10', '16:00'))], null) });
  expect(answer.text).toContain('Tienes 3 huecos libres del 9 al 10, entre las 8:00 y las 22:00:');
  expect(answer.text.indexOf('miércoles, 9 de diciembre')).toBeLessThan(answer.text.indexOf('jueves, 10 de diciembre'));
  expect(answer.text).toContain('- **08:00–22:00** (14 h) · sin eventos en esa franja');
  expect(answer.text).toContain('- **16:00–22:00** (6 h) · después de «Comida» (termina a las 16:00)');
 });
 it('explains what takes the rest of the day and cites every event that bounds or rules out a gap', () => {
  const friday = { from: '2026-12-11', to: '2026-12-11' };
  const request = freeRequest('¿Tengo dos horas libres el viernes?');
  const events = [event('Sesión 6', at('2026-12-11', '15:45'), at('2026-12-11', '16:45')), event('Módulo 4', at('2026-12-11', '17:00'), at('2026-12-11', '21:00'))];
  const answer = freeAnswer({ ...base, label: 'el viernes', request, days: freeDays(friday, request, events, null) });
  expect(answer.text).toContain('- **08:00–15:45** (7 h 45 min) · hasta «Sesión 6» (empieza a las 15:45)');
  expect(answer.text).toContain('El resto del día está ocupado: «Sesión 6» (15:45–16:45) y «Módulo 4» (17:00–21:00). Entre ellos solo quedan 16:45–17:00 (15 min) y 21:00–22:00 (1 h), menos de lo que pides (2 h).');
  expect(answer.cited.map(e => e.title)).toEqual(['Sesión 6', 'Módulo 4']);
  expect(answer.slots).toBe(1);
 });
 it('formats durations', () => {
  expect([45, 60, 90].map(durationLabel)).toEqual(['45 min', '1 h', '1 h 30 min']);
 });
});
