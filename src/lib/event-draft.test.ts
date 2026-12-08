import { describe, expect, it } from 'vitest';
import { calendarCallAllowed } from './calendar';
import type { EventDetails } from './calendar-events';
import { buildDraft, candidateQuestion, createEventSchema, draftProblem, draftWhen, eventBody, eventTimes, guestCandidates, looksLikeEventRequest, ownWordsTitle, sendUpdates, verbatim, type EventProposal } from './event-draft';

// Tuesday 8 December 2026, 20:37 in Spain.
const now = new Date('2026-12-08T19:37:00Z');
const calendars = [{ id: 'me@gmail.com', label: 'Personal' }];
const proposal = (extra: Partial<EventProposal>): EventProposal => ({ event: true, title: null, location: null, description: null, calendar: null, people: [], ...extra });
const attendee = (name: string, email: string | null): EventDetails['attendees'][number] => ({ name, email, response: 'pendiente' });
const none = () => [];

describe('which messages are asked about creating an event', () => {
 it('takes the examples', () => {
  for (const message of ['crea un evento mañana a las 10 con Laura', 'apúntame dentista el jueves a las 18:30 en Calle Colón 20, Valencia', 'bloquea el viernes por la tarde para preparar la demo', 'añade el cumpleaños de Ana el 3 de marzo, todo el día', 'cena el sábado a las 21 con pedro@gmail.com en Casa Montaña'])
   expect(looksLikeEventRequest(message, now), message).toBe(true);
 });
 it('takes requests to create written as questions: the verb counts, not the question marks', () => {
  for (const message of ['¿me creas un evento mañana a las 10?', '¿puedes apuntarme el dentista el jueves a las 18:30?', '¿me bloqueas el viernes por la tarde?', '¿Podrías agendarme una reunión el lunes a las 12?', 'me reservas el sábado por la mañana?', '¿puedes añadir el cumpleaños de Ana el 3 de marzo?'])
   expect(looksLikeEventRequest(message, now), message).toBe(true);
 });
 it('keeps questions that consult on their usual path', () => {
  for (const message of ['¿qué tengo mañana?', '¿tengo hueco el jueves?', '¿Tengo dos horas libres el viernes?', '¿cuándo tengo libre el jueves?', '¿qué hay en mi agenda mañana?', '¿puedes mirar mi agenda el jueves?', '¿cena el sábado a las 21?', '¿cuándo es la reserva del viernes?', '¿tengo algo apuntado el jueves a las 10?'])
   expect(looksLikeEventRequest(message, now), message).toBe(false);
 });
 it('leaves questions and notes on their usual path', () => {
  for (const message of ['¿Qué tengo mañana a las 10?', 'qué tengo el jueves a las 10', 'Guarda en Notion: reunión el jueves a las 10 con Laura', 'apunta una nota: llamar el jueves a las 10', 'resume la reunión del jueves a las 10', 'crea un resumen de mis notas'])
   expect(looksLikeEventRequest(message, now), message).toBe(false);
 });
});

describe('hours of a new event, read in code', () => {
 it('proposes one hour when only the start is given', () => {
  expect(eventTimes('crea un evento mañana a las 10 con Laura')).toMatchObject({ allDay: false, start: '10:00', end: '11:00', endProposed: true });
  expect(eventTimes('dentista el jueves a las 18:30')).toMatchObject({ start: '18:30', end: '19:30', endProposed: true });
  expect(eventTimes('cena el sábado a las 21')).toMatchObject({ start: '21:00', end: '22:00' });
 });
 it('takes 1 to 7 as afternoon unless it says morning', () => {
  expect(eventTimes('café mañana a las 5')).toMatchObject({ start: '17:00' });
  expect(eventTimes('vuelo el lunes a las 6 de la mañana')).toMatchObject({ start: '06:00' });
  expect(eventTimes('cena el viernes a las 9 de la noche')).toMatchObject({ start: '21:00' });
 });
 it('uses the end or the duration the user gives', () => {
  expect(eventTimes('reunión el lunes de 10 a 12')).toMatchObject({ start: '10:00', end: '12:00', endProposed: false });
  expect(eventTimes('taller el lunes a las 16 durante 2 horas')).toMatchObject({ start: '16:00', end: '18:00', endProposed: false });
 });
 it('never invents an hour: all day when none is given', () => {
  expect(eventTimes('añade el cumpleaños de Ana el 3 de marzo, todo el día')).toMatchObject({ allDay: true, start: null, timeMissing: false });
  expect(eventTimes('apúntame dentista el jueves')).toMatchObject({ allDay: true, start: null, end: null, timeMissing: true });
 });
 it('takes a part of the day as its hours', () => {
  expect(eventTimes('bloquea el viernes por la tarde para preparar la demo')).toMatchObject({ allDay: false, start: '16:00', end: '20:00', part: 'por la tarde (16:00–20:00)' });
 });
 it('does not read hours from an email address', () => {
  expect(eventTimes('cena el sábado con pedro21@gmail.com')).toMatchObject({ allDay: true, timeMissing: true });
 });
});

describe('only the user\'s own words', () => {
 it('accepts a title made of words in the message, and nothing else', () => {
  expect(ownWordsTitle('crea un evento mañana a las 10 con Laura', 'evento con Laura')).toBe('Evento con Laura');
  expect(ownWordsTitle('apúntame dentista el jueves', 'Dentista')).toBe('Dentista');
  expect(ownWordsTitle('apúntame dentista el jueves', 'Revisión dental')).toBe('');
 });
 it('keeps the place exactly as written', () => {
  expect(verbatim('dentista el jueves a las 18:30 en Calle Colón 20, Valencia', 'calle colón 20, valencia')).toBe('Calle Colón 20, Valencia');
  expect(verbatim('dentista el jueves', 'Clínica Dental Sonrisa')).toBeNull();
 });
});

describe('guests', () => {
 const events = [[attendee('Laura García', 'laura.garcia@gmail.com'), attendee('Yo', 'me@gmail.com')], [attendee('Laura García', 'laura.garcia@gmail.com')], [attendee('laura.garcia@gmail.com', 'laura.garcia@gmail.com')], [attendee('Laura Pérez', 'lperez@empresa.com')], [attendee('Mariana', 'mariana@x.com'), attendee('Sin correo', null)]];
 it('finds the addresses a name may be among the attendees of indexed events, most frequent first', () => {
  expect(guestCandidates('Laura', events, ['me@gmail.com'])).toEqual([{ email: 'laura.garcia@gmail.com', name: 'Laura García', events: 3 }, { email: 'lperez@empresa.com', name: 'Laura Pérez', events: 1 }]);
  expect(guestCandidates('Laura García', events)).toHaveLength(1);
  expect(guestCandidates('Ana', events)).toEqual([]);
  expect(guestCandidates('Yo', events, ['me@gmail.com'])).toEqual([]);
 });
 it('asks before using a found address', () => {
  expect(candidateQuestion('Laura', { email: 'laura.garcia@gmail.com', name: 'Laura García', events: 3 })).toBe('¿Laura es laura.garcia@gmail.com? Aparece en 3 eventos.');
 });
 it('uses an address the user wrote as it is, and never one the interpreter made up', () => {
  const draft = buildDraft('cena el sábado a las 21 con pedro@gmail.com en Casa Montaña', proposal({ title: 'Cena', location: 'Casa Montaña', people: [{ name: null, email: 'pedro@gmail.com' }, { name: 'Marta', email: 'marta@inventado.com' }] }), now, calendars, none);
  expect(draft.people).toEqual([{ name: 'pedro@gmail.com', email: 'pedro@gmail.com', candidates: [] }]);
  expect(draft).toMatchObject({ title: 'Cena', date: '2026-12-12', start: '21:00', end: '22:00', location: 'Casa Montaña', calendarId: 'me@gmail.com' });
 });
 it('leaves a name without address to be confirmed', () => {
  const draft = buildDraft('crea un evento mañana a las 10 con Laura', proposal({ title: 'Evento con Laura', people: [{ name: 'Laura', email: null }] }), now, calendars, name => guestCandidates(name, events));
  expect(draft.people).toEqual([{ name: 'Laura', email: null, candidates: [{ email: 'laura.garcia@gmail.com', name: 'Laura García', events: 3 }, { email: 'lperez@empresa.com', name: 'Laura Pérez', events: 1 }] }]);
  expect(draft).toMatchObject({ date: '2026-12-09', start: '10:00', end: '11:00', endProposed: true, location: null, description: null });
 });
});

describe('draft', () => {
 it('reads the date with the agenda rules, always the next one', () => {
  expect(buildDraft('añade el cumpleaños de Ana el 3 de marzo, todo el día', proposal({ title: 'Cumpleaños de Ana' }), now, calendars, none)).toMatchObject({ title: 'Cumpleaños de Ana', date: '2027-03-03', endDate: '2027-03-03', allDay: true, people: [] });
  expect(buildDraft('apúntame dentista el jueves a las 18:30 en Calle Colón 20, Valencia', proposal({ title: 'Dentista', location: 'Calle Colón 20, Valencia' }), now, calendars, none)).toMatchObject({ date: '2026-12-10', start: '18:30', end: '19:30', location: 'Calle Colón 20, Valencia' });
 });
 it('asks for the calendar when there are several and none is named', () => {
  const two = [...calendars, { id: 'work', label: 'Trabajo' }];
  expect(buildDraft('reunión mañana a las 10', proposal({ title: 'Reunión' }), now, two, none).calendarId).toBeNull();
  expect(buildDraft('reunión mañana a las 10 en el calendario de trabajo', proposal({ title: 'Reunión', calendar: 'Trabajo' }), now, two, none).calendarId).toBe('work');
 });
 it('shows the date with its weekday', () => {
  expect(draftWhen({ date: '2026-12-10', endDate: '2026-12-10', allDay: false, start: '18:30', end: '19:30' })).toBe('jueves, 10 de diciembre de 2026 · 18:30–19:30');
  expect(draftWhen({ date: '2027-03-03', endDate: '2027-03-03', allDay: true, start: null, end: null })).toBe('miércoles, 3 de marzo de 2027 · todo el día');
 });
 it('says what is missing', () => {
  expect(draftProblem({ title: '', date: '2026-12-10', endDate: null, allDay: true, start: null, end: null })).toBe('Falta el título.');
  expect(draftProblem({ title: 'Cena', date: null, endDate: null, allDay: true, start: null, end: null })).toBe('Falta la fecha.');
  expect(draftProblem({ title: 'Cena', date: '2026-12-10', endDate: null, allDay: false, start: '21:00', end: '20:00' })).toBe('La hora de fin debe ser posterior a la de inicio.');
 });
});

describe('what is sent to Google', () => {
 const input = createEventSchema.parse({ calendarId: 'me@gmail.com', title: 'Dentista', date: '2026-12-10', endDate: null, allDay: false, start: '18:30', end: '19:30', location: 'Calle Colón 20, Valencia', description: null, guests: [] });
 it('keeps the place as written and Spain\'s hours', () => {
  expect(eventBody(input)).toEqual({ summary: 'Dentista', start: { dateTime: '2026-12-10T18:30:00', timeZone: 'Europe/Madrid' }, end: { dateTime: '2026-12-10T19:30:00', timeZone: 'Europe/Madrid' }, location: 'Calle Colón 20, Valencia' });
 });
 it('sends invitations only when the confirmed draft has guests', () => {
  expect(sendUpdates(input)).toBe('none');
  expect(eventBody(input)).not.toHaveProperty('attendees');
  const invited = { ...input, guests: ['laura@x.com'] };
  expect(sendUpdates(invited)).toBe('all');
  expect(eventBody(invited)).toMatchObject({ attendees: [{ email: 'laura@x.com' }] });
 });
 it('gives all-day events an exclusive end', () => {
  expect(eventBody({ ...input, allDay: true, start: null, end: null, endDate: '2026-12-11' })).toMatchObject({ start: { date: '2026-12-10' }, end: { date: '2026-12-12' } });
 });
 it('only ever creates: modifying and deleting stay blocked', () => {
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/me%40gmail.com/events?sendUpdates=all')).toBe(true);
  for (const method of ['PUT', 'PATCH', 'DELETE']) expect(calendarCallAllowed(method, '/calendar/v3/calendars/me%40gmail.com/events/abc')).toBe(false);
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/me%40gmail.com/events/abc/move')).toBe(false);
 });
});
