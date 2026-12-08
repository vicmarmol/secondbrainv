import { describe, expect, it } from 'vitest';
import { calendarSummaryLines, calendarSummarySchema, eventDay, eventListParams, eventMoment, eventWindow, plainText, readEvent, type IndexedEvent, type RawEvent } from './calendar-events';

const calendar = { id: 'yo@example.com', name: 'Personal' };
const indexed = (raw: RawEvent): IndexedEvent => { const read = readEvent({ id: 'e1', ...raw }, calendar); if ('skip' in read) throw new Error(read.skip); return read.event; };
const skipped = (raw: RawEvent) => { const read = readEvent({ id: 'e1', ...raw }, calendar); return 'skip' in read ? read.skip : null; };

describe('eventos de Google Calendar', () => {
 it('indexa de 12 meses atrás a 6 meses adelante', () => {
  const window = eventWindow(new Date('2026-12-08T19:00:00Z'));
  expect(window.timeMin).toBe('2025-12-08T00:00:00.000Z');
  expect(window.timeMax).toBe('2027-06-09T00:00:00.000Z');
 });
 it('pide cada repetición como evento suelto, sin borrados y en hora de España', () => {
  const params = eventListParams({ timeMin: 'a', timeMax: 'b' }, 'siguiente');
  expect(params).toMatchObject({ singleEvents: 'true', showDeleted: 'false', timeZone: 'Europe/Madrid', timeMin: 'a', timeMax: 'b', pageToken: 'siguiente' });
 });
 it('un evento con hora usa su inicio como fecha y se muestra en hora de España', () => {
  const event = indexed({ summary: 'Revisión', start: { dateTime: '2026-12-09T09:00:00Z' }, end: { dateTime: '2026-12-09T10:30:00Z' }, location: 'Sala 2' });
  expect(event.date).toBe('2026-12-09T09:00:00.000Z');
  expect(event.details).toMatchObject({ allDay: false, calendar: 'Personal', location: 'Sala 2' });
  expect(event.content).toContain('Cuándo: miércoles, 9 de diciembre de 2026, 10:00 – 11:30 (hora de España)');
  expect(eventMoment(event.details, 'start')).toContain('10:00');
 });
 it('un evento de madrugada cuenta en su día de España, no en el día UTC', () => {
  const event = indexed({ summary: 'Vuelo', start: { dateTime: '2026-07-14T22:30:00Z' }, end: { dateTime: '2026-07-15T01:00:00Z' } });
  expect(eventDay(event.details)).toBe('2026-07-15');
 });
 it('un evento de todo el día es una fecha: sin hora, sin conversión de zona y con el último día incluido', () => {
  const one = indexed({ summary: 'Festivo', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } });
  expect(one.details).toMatchObject({ allDay: true, start: '2026-12-08', end: '2026-12-08' });
  expect(eventDay(one.details)).toBe('2026-12-08');
  expect(one.date.slice(0, 10)).toBe('2026-12-08');
  expect(one.content).toContain('Cuándo: Todo el día · martes, 8 de diciembre de 2026');
  const several = indexed({ summary: 'Viaje', start: { date: '2026-10-21' }, end: { date: '2026-10-24' } });
  expect(several.details).toMatchObject({ start: '2026-10-21', end: '2026-10-23' });
  expect(eventMoment(several.details, 'end')).toBe('23 oct 2026');
 });
 it('no indexa eventos cancelados ni los que el usuario ha rechazado', () => {
  expect(skipped({ status: 'cancelled', start: { date: '2026-12-08' } })).toBe('cancelled');
  expect(skipped({ start: { date: '2026-12-08' }, attendees: [{ email: 'yo@example.com', self: true, responseStatus: 'declined' }] })).toBe('declined');
  expect(skipped({ start: { date: '2026-12-08' }, attendees: [{ email: 'otra@example.com', responseStatus: 'declined' }, { email: 'yo@example.com', self: true, responseStatus: 'accepted' }] })).toBeNull();
 });
 it('guarda asistentes con su respuesta y limpia la descripción', () => {
  const event = indexed({ summary: 'Comité', start: { dateTime: '2026-12-09T09:00:00Z' }, end: { dateTime: '2026-12-09T10:00:00Z' }, description: '<p>Orden del día</p><ul><li>Uno &amp; dos</li></ul>', attendees: [{ email: 'ana@example.com', displayName: 'Ana', responseStatus: 'accepted' }, { email: 'luis@example.com', responseStatus: 'needsAction' }] });
  expect(event.details.attendees).toEqual([{ name: 'Ana', email: 'ana@example.com', response: 'aceptado' }, { name: 'luis@example.com', email: 'luis@example.com', response: 'pendiente' }]);
  expect(event.content).toContain('Asistentes: Ana (aceptado), luis@example.com');
  expect(event.content).toContain('Descripción:\nOrden del día\nUno & dos');
  expect(plainText('a<br>b')).toBe('a\nb');
 });
 it('cada repetición y cada calendario dan un evento distinto; sin título no se pierde', () => {
  const first = indexed({ id: 'serie_20261209T090000Z', recurringEventId: 'serie', start: { dateTime: '2026-12-09T09:00:00Z' } });
  expect(first.externalId).toBe('yo@example.com/serie_20261209T090000Z');
  expect(first.details.recurring).toBe(true);
  expect(first.title).toBe('Sin título');
 });
 it('resume la sincronización', () => {
  expect(calendarSummaryLines(calendarSummarySchema.parse({ events: 12, allDay: 2, declined: 1, removed: 3 }))).toEqual(['12 eventos indexados (2 de todo el día)', '1 rechazado por ti, sin indexar · 3 retirados del índice']);
 });
});
