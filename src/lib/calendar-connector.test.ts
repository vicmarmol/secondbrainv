import { beforeEach, describe, expect, it, vi } from 'vitest';
import { calendarSummaryOf, type RawEvent } from './calendar-events';

type Row = Record<string, any>;
const google = { events: {} as Record<string, RawEvent[]>, calls: [] as string[], revoked: false, failing: false };

vi.mock('./calendar.server', () => {
 class CalendarError extends Error {}
 class CalendarReconnectError extends CalendarError {}
 return {
  CalendarError, CalendarReconnectError, REAUTH_MESSAGE: 'Reautoriza', calendarConfigured: async () => true,
  calendarRequest: async (_db: unknown, _user: string, path: string) => {
   google.calls.push(path);
   if (google.revoked) throw new CalendarReconnectError('Reautoriza');
   if (google.failing) throw new CalendarError('Google Calendar no ha respondido correctamente. Inténtalo de nuevo.');
   const url = new URL(path, 'https://calendar.test');
   const id = decodeURIComponent(/^\/calendar\/v3\/calendars\/([^/]+)\/events$/.exec(url.pathname)?.[1] ?? '');
   const all = google.events[id];
   if (!all) return new Response('{}', { status: 404 });
   // Two events per page, to exercise continuation.
   const start = Number(url.searchParams.get('pageToken') ?? 0);
   return Response.json({ items: all.slice(start, start + 2), ...(start + 2 < all.length ? { nextPageToken: String(start + 2) } : {}) });
  },
 };
});

function fakeDb(tables: Record<string, Row[]>) {
 const query = (table: string) => {
  const state = { op: 'select', values: {} as Row | Row[], filters: [] as ((row: Row) => boolean)[] };
  const run = () => {
   const rows = (tables[table] ??= []);
   if (state.op === 'upsert') {
    const added: Row[] = [];
    for (const v of state.values as Row[]) {
     if (rows.some(r => r['user_id'] === v['user_id'] && r['source'] === v['source'] && r['external_id'] === v['external_id'])) continue;
     const row = { id: `doc-${rows.length + 1}`, excluded: false, is_sample: false, ...v };
     rows.push(row); added.push(row);
    }
    return { data: added, error: null };
   }
   const matched = rows.filter(row => state.filters.every(f => f(row)));
   if (state.op === 'update') matched.forEach(row => Object.assign(row, state.values));
   return { data: matched, error: null };
  };
  const q: Row = {
   select: () => q, order: () => q,
   update: (values: Row) => { state.op = 'update'; state.values = values; return q; },
   upsert: (values: Row[]) => { state.op = 'upsert'; state.values = values; return q; },
   eq: (key: string, value: unknown) => { state.filters.push(row => row[key] === value); return q; },
   in: (key: string, values: unknown[]) => { state.filters.push(row => values.includes(row[key])); return q; },
   then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return q;
 };
 return {
  from: query,
  rpc: async (name: string, args: Row) => {
   if (name !== 'finish_calendar_sync') return { data: null, error: new Error('otra función') };
   const p = args['sync_progress'];
   if (!p.started || p.queue.length) return { data: null, error: new Error('incompleto') };
   const before = tables['documents']!.length;
   tables['documents'] = tables['documents']!.filter(d => d['user_id'] !== args['owner'] || d['source'] !== 'calendar' || d['is_sample'] || d['seen_sync_id'] === args['sync_id']);
   const removed = before - tables['documents']!.length;
   Object.assign(tables['sync_runs']!.find(r => r['id'] === args['sync_id'])!, { status: 'completada', new_documents: args['new_count'], updated_documents: args['updated_count'], progress: { ...p, summary: { ...p.summary, removed } } });
   return { data: removed, error: null };
  },
 };
}

let tables: Record<string, Row[]>;
async function sync(runId: string) {
 const { calendarConnector } = await import('./calendar-connector.server');
 const db = fakeDb(tables);
 tables['sync_runs']!.push({ id: runId, user_id: 'u1', status: 'en_curso', new_documents: 0, updated_documents: 0, progress: calendarConnector.initialProgress({} as never) });
 const run = () => tables['sync_runs']!.find(r => r['id'] === runId)!;
 for (let i = 0; i < 20; i++) {
  const outcome = await calendarConnector.step({ db: db as never, userId: 'u1', run: run() as never, connection: { id: 'c1', needs_reauth: false } as never });
  if (outcome.done) return { outcome, run: run() };
 }
 throw new Error('no termina');
}
const titles = () => tables['documents']!.filter(d => d['source'] === 'calendar').map(d => d['title']).sort();
const timed = (id: string, summary: string, extra: RawEvent = {}): RawEvent => ({ id, summary, start: { dateTime: '2026-12-09T09:00:00Z' }, end: { dateTime: '2026-12-09T10:00:00Z' }, ...extra });

beforeEach(() => {
 google.calls = []; google.revoked = false; google.failing = false;
 google.events = {
  personal: [timed('a', 'Revisión'), { id: 'b', summary: 'Festivo', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } }, timed('c', 'Rechazado', { attendees: [{ self: true, responseStatus: 'declined' }] }), timed('s_1', 'Semanal', { recurringEventId: 's' }), timed('s_2', 'Semanal', { recurringEventId: 's', start: { dateTime: '2026-12-16T09:00:00Z' }, end: { dateTime: '2026-12-16T10:00:00Z' } })],
  equipo: [timed('t', 'Demo')],
 };
 tables = {
  connection_folders: [{ connection_id: 'c1', user_id: 'u1', folder_id: 'personal', name: 'Personal' }, { connection_id: 'c1', user_id: 'u1', folder_id: 'equipo', name: 'Equipo' }],
  sync_runs: [],
  documents: [{ id: 'n1', user_id: 'u1', source: 'notion', external_id: 'n1', title: 'Nota', is_sample: false, excluded: false }, { id: 'd1', user_id: 'u1', source: 'drive', external_id: 'd1', title: 'PDF', is_sample: false, excluded: false }],
 };
});

describe('conector de Google Calendar', () => {
 it('indexa los eventos de los calendarios elegidos, cada repetición por separado, sin los rechazados', async () => {
  const { outcome, run } = await sync('run-1');
  expect(outcome).toMatchObject({ done: true, newDocuments: 5, updatedDocuments: 0 });
  expect(titles()).toEqual(['Demo', 'Festivo', 'Revisión', 'Semanal', 'Semanal']);
  expect(calendarSummaryOf(run['progress'])).toMatchObject({ found: 6, events: 5, allDay: 1, declined: 1, removed: 0 });
  const festivo = tables['documents']!.find(d => d['title'] === 'Festivo')!;
  expect(festivo).toMatchObject({ type: 'evento', source: 'calendar', status: 'indexado' });
  expect(festivo['event']).toMatchObject({ allDay: true, start: '2026-12-08', end: '2026-12-08', calendar: 'Personal' });
  expect(google.calls.every(call => call.startsWith('/calendar/v3/calendars/') && call.includes('singleEvents=true'))).toBe(true);
 });
 it('una segunda sincronización sin cambios no escribe nada; un evento modificado se actualiza', async () => {
  await sync('run-1');
  const second = await sync('run-2');
  expect(second.outcome).toMatchObject({ newDocuments: 0, updatedDocuments: 0 });
  google.events['personal']![0] = timed('a', 'Revisión', { location: 'Sala 3' });
  const third = await sync('run-3');
  expect(third.outcome).toMatchObject({ newDocuments: 0, updatedDocuments: 1 });
  expect(tables['documents']!.find(d => d['title'] === 'Revisión')!['event'].location).toBe('Sala 3');
  expect(calendarSummaryOf(third.run['progress'])).toMatchObject({ events: 5, removed: 0 });
 });
 it('retira del índice los eventos borrados, cancelados o recién rechazados, sin tocar otras fuentes', async () => {
  await sync('run-1');
  google.events['personal'] = [timed('a', 'Revisión', { status: 'cancelled' }), timed('s_1', 'Semanal', { recurringEventId: 's', attendees: [{ self: true, responseStatus: 'declined' }] }), timed('s_2', 'Semanal', { recurringEventId: 's' })];
  const { run } = await sync('run-2');
  expect(titles()).toEqual(['Demo', 'Semanal']);
  expect(calendarSummaryOf(run['progress'])).toMatchObject({ removed: 3 });
  expect(tables['documents']!.filter(d => d['source'] !== 'calendar').map(d => d['id'])).toEqual(['n1', 'd1']);
 });
 it('al quitar un calendario de la selección, sus eventos salen del índice', async () => {
  await sync('run-1');
  tables['connection_folders'] = tables['connection_folders']!.filter(f => f['folder_id'] !== 'personal');
  await sync('run-2');
  expect(titles()).toEqual(['Demo']);
  tables['connection_folders'] = [];
  await sync('run-3');
  expect(titles()).toEqual([]);
 });
 it('no vuelve a indexar un evento que el usuario excluyó', async () => {
  await sync('run-1');
  const demo = tables['documents']!.find(d => d['title'] === 'Demo')!;
  demo['excluded'] = true; demo['content'] = 'excluido';
  const { run } = await sync('run-2');
  expect(demo['content']).toBe('excluido');
  expect(calendarSummaryOf(run['progress'])).toMatchObject({ excluded: 1, events: 4 });
 });
 it('si Google falla a mitad, no se retira ningún evento', async () => {
  await sync('run-1');
  google.failing = true;
  await expect(sync('run-2')).rejects.toThrow('Google Calendar no ha respondido');
  expect(titles()).toHaveLength(5);
 });
 it('si Google revoca el acceso, la sincronización pide reautorizar y conserva los eventos', async () => {
  await sync('run-1');
  google.revoked = true;
  const { calendarConnector } = await import('./calendar-connector.server');
  const error = await sync('run-2').catch(e => e);
  expect(calendarConnector.describeError(error)).toEqual({ message: 'Reautoriza', disconnect: false });
  expect(titles()).toHaveLength(5);
  const flagged = await calendarConnector.step({ db: fakeDb(tables) as never, userId: 'u1', run: { id: 'x', progress: {}, new_documents: 0, updated_documents: 0 } as never, connection: { id: 'c1', needs_reauth: true } as never }).catch(e => e);
  expect(calendarConnector.describeError(flagged).message).toBe('Reautoriza');
  expect(google.calls.every(call => !call.startsWith('/drive/'))).toBe(true);
 });
 it('un calendario que ya no existe en la cuenta pierde sus eventos y se avisa', async () => {
  await sync('run-1');
  delete google.events['equipo'];
  const { run } = await sync('run-2');
  expect(titles()).not.toContain('Demo');
  expect(calendarSummaryOf(run['progress'])?.missing).toEqual(['Equipo']);
 });
});
