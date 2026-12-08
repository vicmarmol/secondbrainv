import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEvent, type RawEvent } from './calendar-events';
import { resolveAgenda, type AgendaCalendar } from './chat-agenda.server';
import { agendaRange } from './chat-agenda';
import { freePlan } from './chat-free';

const google = vi.hoisted(() => ({ events: [] as RawEvent[], calls: [] as string[] }));
vi.mock('./calendar.server', () => ({ calendarRequest: async (_db: unknown, _user: string, path: string) => {
 google.calls.push(path);
 return Response.json({ items: google.events });
} }));
vi.mock('./sync/engine.server', () => ({ startSync: vi.fn(), stepSync: vi.fn() }));

const now = new Date('2026-12-08T20:12:00Z');
const calendar: AgendaCalendar = { connectionId: 'c', needsReauth: false, syncedAt: now.toISOString(), calendars: [{ id: 'personal', name: 'Personal' }] };
const rawVacation = (year: number): RawEvent => ({ id: 'vacation', summary: 'Vacaciones', start: { date: `${year}-12-14` }, end: { date: `${year}-12-19` } });
function row(raw: RawEvent, id = 'vacation') {
 const parsed = readEvent(raw, calendar.calendars[0] ?? { id: 'personal', name: 'Personal' });
 if (!('event' in parsed)) throw new Error('Invalid fixture');
 const e = parsed.event;
 return { id, title: e.title, source: 'calendar', type: 'evento', content: e.content, source_modified_at: e.date, external_url: e.url, excluded: false, inaccessible: false, event: e.details };
}
type Row = ReturnType<typeof row>;
function fakeDb(rows: Row[]) {
 const pages: number[] = [];
 const from = () => {
  let selected = [...rows];
  const value = (r: Row, key: string): unknown => key === 'event->>end' ? r.event.end : r[key as keyof Row];
  const q = {
   select: () => q,
   eq: (key: string, target: unknown) => { selected = selected.filter(r => value(r, key) === target); return q; },
   gte: (key: string, target: string) => { selected = selected.filter(r => String(value(r, key)) >= target); return q; },
   lt: (key: string, target: string) => { selected = selected.filter(r => String(value(r, key)) < target); return q; },
   order: () => { selected.sort((a, b) => a.source_modified_at.localeCompare(b.source_modified_at) || a.id.localeCompare(b.id)); return q; },
   range: async (start: number, end: number) => { pages.push(start); return { data: selected.slice(start, end + 1), error: null }; },
  };
  return q;
 };
 return { db: { from }, pages };
}
beforeEach(() => { google.events = []; google.calls = []; });

describe('agenda overlap on both retrieval paths', () => {
 it('retrieves indexed Monday-to-Friday Vacaciones on Wednesday even after a full candidate page', async () => {
  const past = Array.from({ length: 500 }, (_, i) => row({ id: `old-${i}`, summary: 'Anterior', start: { date: '2026-12-01' }, end: { date: '2026-12-16' } }, `old-${i}`));
  const { db, pages } = fakeDb([...past, row(rawVacation(2026))]);
  const answer = await resolveAgenda(db as never, 'user', calendar, { kind: 'range', range: { from: '2026-12-16', to: '2026-12-16', label: 'el miércoles' }, terms: [] }, now);
  expect(answer?.documents.map(d => d.document_id)).toEqual(['vacation']);
  expect(answer?.emptyText).toBeNull();
  expect(answer?.context).toMatchObject({ days: [{ events: 1 }] });
  expect(pages).toEqual([0, 500]);
  expect(google.calls).toHaveLength(0);
 });
 it('retains live Vacaciones that began before the queried day outside the indexing window', async () => {
  google.events = [rawVacation(2028), { id: 'finished', summary: 'Anterior', start: { date: '2028-12-14' }, end: { date: '2028-12-16' } }];
  const { db } = fakeDb([]);
  const answer = await resolveAgenda(db as never, 'user', calendar, { kind: 'range', range: { from: '2028-12-16', to: '2028-12-16', label: 'el 16 de diciembre' }, terms: [] }, now);
  expect(answer?.live).toBe(true);
  expect(answer?.documents.map(d => d.title)).toEqual(['Vacaciones']);
  expect(answer?.context).toMatchObject({ days: [{ events: 1 }] });
  const url = new URL(google.calls[0] ?? '', 'https://calendar.test');
  expect(url.searchParams.get('timeMin')).toBe('2028-12-15T23:00:00.000Z');
  expect(url.searchParams.get('timeMax')).toBe('2028-12-16T23:00:00.000Z');
 });
 it('answers free time from code, citing the events that bound each gap, without the model', async () => {
  const { db } = fakeDb([
   row({ id: 'call', summary: 'Llamada con Ana', start: { dateTime: '2026-12-09T17:00:00+01:00' }, end: { dateTime: '2026-12-09T18:00:00+01:00' } }, 'call'),
   row({ id: 'morning', summary: 'Dentista', start: { dateTime: '2026-12-09T10:00:00+01:00' }, end: { dateTime: '2026-12-09T11:00:00+01:00' } }, 'morning'),
  ]);
  const plan = freePlan('¿Tengo hueco mañana por la tarde?', agendaRange('¿Tengo hueco mañana por la tarde?', now), now);
  const answer = await resolveAgenda(db as never, 'user', calendar, plan, now);
  expect(answer?.fixed?.documentIds).toEqual(['call']);
  expect(answer?.fixed?.text).toContain('Tienes 2 huecos libres el miércoles, 9 de diciembre de 2026, por la tarde (16:00–20:00):');
  expect(answer?.fixed?.text).toContain('- **16:00–17:00** (1 h) · hasta «Llamada con Ana» (empieza a las 17:00)');
  expect(answer?.fixed?.text).toContain('- **18:00–20:00** (2 h) · después de «Llamada con Ana» (termina a las 18:00)');
  expect(answer?.documents.map(d => d.document_id)).toEqual(['call']);
 });
});