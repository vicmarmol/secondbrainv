import { describe, expect, it } from 'vitest';
import { actionText, isOpen, readAction, type ChatAction } from './chat-action';

const eventDraft = { title: 'Prueba Second Brain', date: '2026-12-09', endDate: '2026-12-09', allDay: false, start: '08:00', end: '09:00', endProposed: true, timeMissing: false, part: null, location: null, description: null, people: [], calendars: [{ id: 'vicmarmol@gmail.com', label: 'vicmarmol@gmail.com' }], calendarId: 'vicmarmol@gmail.com' };
const event = (extra: Partial<Extract<ChatAction, { type: 'event' }>>): ChatAction => ({ type: 'event', status: 'pending', draft: eventDraft, ...extra });
const noteDraft = { title: 'Idea', content: 'Llamar a Ana', source: 'notion' as const, destinationId: 'p1', options: [{ source: 'notion' as const, name: 'Notion', destinations: [{ id: 'p1', label: 'Notas' }] }] };
const note = (extra: Partial<Extract<ChatAction, { type: 'note' }>>): ChatAction => ({ type: 'note', status: 'pending', draft: noteDraft, ...extra });

describe('a request to create, as a message of the conversation', () => {
 it('reads as the draft while it waits', () => {
  expect(actionText(event({}))).toBe('Borrador de evento: «Prueba Second Brain» · miércoles, 9 de diciembre de 2026 · 08:00–09:00. Pendiente de confirmar.');
  expect(actionText(note({}))).toBe('Borrador para guardar: «Idea». Pendiente de confirmar.');
 });
 it('becomes the confirmation when saved', () => {
  const done = event({ status: 'done', result: { url: 'https://calendar.google.com/x', calendar: 'vicmarmol@gmail.com', title: 'Prueba Second Brain', when: 'miércoles, 9 de diciembre de 2026 · 08:00–09:00', guests: [], indexed: true } });
  expect(actionText(done)).toMatch(/^Evento creado en vicmarmol@gmail\.com: «Prueba Second Brain» · miércoles, 9 de diciembre de 2026 · 08:00–09:00\./);
  expect(actionText(note({ status: 'done', result: { url: 'https://www.notion.so/x', source: 'Notion', title: 'Idea' } }))).toBe('Guardado en Notion: «Idea». Ya aparece en tu Biblioteca.');
 });
 it('says who was invited only when invitations went out', () => {
  const result = { url: 'https://calendar.google.com/x', calendar: 'Personal', title: 'Cena', when: 'x', indexed: true };
  expect(actionText(event({ status: 'done', result: { ...result, guests: ['laura@x.com'] } }))).toContain('Google ha enviado la invitación a: laura@x.com.');
  expect(actionText(event({ status: 'done', result: { ...result, guests: [] } }))).not.toContain('invitación');
 });
 it('stays as "Borrador descartado" when discarded and as the error when it fails', () => {
  expect(actionText(event({ status: 'discarded' }))).toBe('Borrador descartado.');
  expect(actionText(event({ status: 'failed', error: 'Google Calendar no ha podido crear el evento. No se ha creado nada.' }))).toBe('Google Calendar no ha podido crear el evento. No se ha creado nada.');
 });
 it('can be saved or discarded only while pending or after a failure', () => {
  expect(['pending', 'failed', 'saving', 'done', 'discarded'].map(status => isOpen(event({ status: status as ChatAction['status'] })))).toEqual([true, true, false, false, false]);
 });
 it('never claims a creation it could not confirm', () => {
  expect(actionText(event({ status: 'saving' }))).toBe('No he podido confirmar si se llegó a crear. Compruébalo en Google Calendar antes de pedirlo otra vez.');
 });
 it('is read back from the history, and ordinary answers are not actions', () => {
  expect(readAction({ action: JSON.parse(JSON.stringify(event({}))) })).toEqual(event({}));
  expect(readAction({ retrieved: [] })).toBeNull();
  expect(readAction({ action: { type: 'event', status: 'done' } })).toBeNull();
  expect(readAction({ action: { ...event({ status: 'done' }), result: { url: 'javascript:alert(1)', calendar: 'x', title: 'x', when: 'x', guests: [], indexed: true } } })).toBeNull();
 });
});
