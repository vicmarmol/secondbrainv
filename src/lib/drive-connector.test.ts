import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DOC_MIME, PDF_MIME, SLIDES_MIME, driveSummaryOf } from './drive-sync';

type Row = Record<string, any>;
interface DriveNode { id: string; name: string; mimeType: string; modifiedTime?: string; size?: string; parent: string; body?: string }
const drive = { nodes: [] as DriveNode[], calls: [] as string[], refuseListing: false };

vi.mock('./drive.server', () => {
 class DriveError extends Error {}
 class DriveReconnectError extends DriveError {}
 return {
  DriveError, DriveReconnectError, REAUTH_MESSAGE: 'Reautoriza', driveConfigured: async () => true, requireDriveAllowed: async () => undefined,
  driveRequest: async (_db: unknown, _user: string, path: string, options: { allowMissing?: boolean } = {}) => {
   drive.calls.push(path);
   const url = new URL(path, 'https://drive.test');
   const file = /^\/drive\/v3\/files\/([^/]+)/.exec(url.pathname)?.[1];
   if (!file) {
    if (drive.refuseListing) { if (options.allowMissing) return new Response('{}', { status: 403 }); throw new DriveError('x'); }
    const parent = /^'(.+)' in parents/.exec(url.searchParams.get('q') ?? '')?.[1];
    const all = drive.nodes.filter(node => node.parent === parent);
    if (!drive.nodes.some(node => node.id === parent) && parent !== 'F') return new Response('{}', { status: 404 });
    // Two files per page, to exercise continuation.
    const start = Number(url.searchParams.get('pageToken') ?? 0);
    const files = all.slice(start, start + 2).map(({ parent: _parent, body: _body, ...rest }) => ({ ...rest, webViewLink: `https://drive.test/${rest.id}` }));
    return Response.json({ files, ...(start + 2 < all.length ? { nextPageToken: String(start + 2) } : {}) });
   }
   const node = drive.nodes.find(n => n.id === file);
   if (!node) throw new DriveError('missing');
   return new Response(node.body ?? '');
  },
 };
});
// One PDF page per form feed, so the test controls the text of each page.
vi.mock('unpdf', () => ({ getDocumentProxy: async (bytes: Uint8Array) => bytes, extractText: async (bytes: Uint8Array) => ({ text: new TextDecoder().decode(bytes).split('\f') }) }));

function fakeDb(tables: Record<string, Row[]>) {
 const query = (table: string) => {
  const state = { op: 'select', values: {} as Row, filters: [] as ((row: Row) => boolean)[], single: false };
  const run = () => {
   const rows = (tables[table] ??= []);
   if (state.op === 'upsert') {
    const v = state.values;
    if (rows.some(r => r['user_id'] === v['user_id'] && r['source'] === v['source'] && r['external_id'] === v['external_id'])) return { data: [], error: null };
    const row = { id: `doc-${rows.length + 1}`, excluded: false, is_sample: false, ...v };
    rows.push(row); return { data: [row], error: null };
   }
   const matched = rows.filter(row => state.filters.every(f => f(row)));
   if (state.op === 'update') matched.forEach(row => Object.assign(row, state.values));
   return { data: state.single ? matched[0] ?? null : matched, error: null };
  };
  const q: Row = {
   select: () => q, order: () => q,
   update: (values: Row) => { state.op = 'update'; state.values = values; return q; },
   upsert: (values: Row) => { state.op = 'upsert'; state.values = values; return q; },
   eq: (key: string, value: unknown) => { state.filters.push(row => row[key] === value); return q; },
   in: (key: string, values: unknown[]) => { state.filters.push(row => values.includes(row[key])); return q; },
   maybeSingle: () => { state.single = true; return q; },
   then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
  return q;
 };
 return {
  from: query,
  rpc: async (name: string, args: Row) => {
   if (name !== 'finish_drive_sync') return { data: true, error: null };
   const p = args['sync_progress'];
   if (!p.started || p.queue.length || p.pending.length) return { data: null, error: new Error('incompleto') };
   const before = tables['documents']!.length;
   tables['documents'] = tables['documents']!.filter(d => d['user_id'] !== args['owner'] || d['source'] !== 'drive' || d['is_sample'] || d['seen_sync_id'] === args['sync_id']);
   const removed = before - tables['documents']!.length;
   Object.assign(tables['sync_runs']!.find(r => r['id'] === args['sync_id'])!, { status: 'completada', new_documents: args['new_count'], updated_documents: args['updated_count'], progress: { ...p, summary: { ...p.summary, removed } } });
   return { data: removed, error: null };
  },
 };
}

const T1 = '2026-12-01T10:00:00.000Z', T2 = '2026-12-05T10:00:00.000Z';
const doc = (o: Row): Row => ({ user_id: 'u1', source: 'drive', excluded: false, is_sample: false, status: 'indexado', folder_path: 'Mi unidad / F', seen_sync_id: 'old-run', source_modified_at: T1, ...o });
let tables: Record<string, Row[]>;
let vtt: DriveNode;
async function sync(runId: string) {
 const { driveConnector } = await import('./drive-connector.server');
 const db = fakeDb(tables);
 tables['sync_runs']!.push({ id: runId, user_id: 'u1', status: 'en_curso', new_documents: 0, updated_documents: 0, progress: driveConnector.initialProgress({} as never) });
 const run = () => tables['sync_runs']!.find(r => r['id'] === runId)!;
 for (let i = 0; i < 20; i++) {
  const outcome = await driveConnector.step({ db: db as never, userId: 'u1', run: run() as never, connection: { id: 'c1', needs_reauth: false } as never });
  if (outcome.done) return { outcome, run: run() };
 }
 throw new Error('no termina');
}
const stored = (externalId: string) => tables['documents']!.find(d => d['external_id'] === externalId);

beforeEach(() => {
 drive.calls = []; drive.refuseListing = false;
 drive.nodes = [
  { id: 'D1', name: 'Plan', mimeType: DOC_MIME, modifiedTime: T1, parent: 'F', body: 'texto nuevo' },
  { id: 'S1', name: 'Deck', mimeType: SLIDES_MIME, modifiedTime: T1, parent: 'F', body: 'a\fb' },
  { id: 'P1', name: 'Informe.pdf', mimeType: PDF_MIME, modifiedTime: T1, size: '1000', parent: 'F', body: 'x'.repeat(50_000) },
  { id: 'P2', name: 'Escaneado.pdf', mimeType: PDF_MIME, modifiedTime: T1, size: '1000', parent: 'F', body: '' },
  { id: 'X1', name: 'Hoja', mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime: T1, parent: 'F' },
  { id: 'X2', name: 'Foto.png', mimeType: 'image/png', modifiedTime: T1, parent: 'F' },
  { id: 'B', name: 'Enorme.pdf', mimeType: PDF_MIME, modifiedTime: T1, size: String(30 * 1024 * 1024), parent: 'F' },
  { id: 'E', name: 'Excluido', mimeType: DOC_MIME, modifiedTime: T2, parent: 'F', body: 'no leer' },
  { id: 'G', name: 'Sub', mimeType: 'application/vnd.google-apps.folder', parent: 'F' },
  { id: 'D2', name: 'Acta', mimeType: DOC_MIME, modifiedTime: T1, parent: 'G', body: 'acta' },
 ];
 vtt = { id: 'V1', name: 'GMT20261009-150347_Recording.cc.vtt', mimeType: 'application/octet-stream', modifiedTime: T1, size: '900', parent: 'G', body: 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\nRamón: Hola a todos.\n\n2\n00:00:03.000 --> 00:00:05.000\nRamón: Empezamos.\n\n3\n00:00:05.000 --> 00:00:07.000\nAna: Perfecto.\n' };
 tables = {
  connection_folders: [{ connection_id: 'c1', user_id: 'u1', folder_id: 'F', name: 'F', path: 'Mi unidad / F' }],
  sync_runs: [],
  documents: [
   doc({ id: 'a', external_id: 'D1', content: 'texto anterior', type: 'documento' }),
   doc({ id: 'b', external_id: 'E', content: 'excluido', excluded: true }),
   doc({ id: 'c', external_id: 'Z', content: 'ya no está en la carpeta' }),
   doc({ id: 'd', external_id: 'sample', is_sample: true }),
   doc({ id: 'e', external_id: 'n1', source: 'notion' }),
  ],
 };
});

describe('conector de Google Drive', () => {
 it('recorre carpetas y subcarpetas, indexa por tipo y cuenta lo no compatible', async () => {
  const { outcome, run } = await sync('run-1');
  expect(outcome).toMatchObject({ done: true, newDocuments: 4, updatedDocuments: 0 });
  expect(driveSummaryOf(run['progress'])).toMatchObject({ found: 9, documents: 2, presentations: 1, pdfs: 2, noText: 1, unsupported: 2, tooLarge: 1, excluded: 1, removed: 1 });
  expect(driveSummaryOf(run['progress'])?.unsupportedFiles).toEqual([{ name: 'Hoja', mimeType: 'application/vnd.google-apps.spreadsheet' }, { name: 'Foto.png', mimeType: 'image/png' }]);
  expect(stored('S1')).toMatchObject({ type: 'presentacion', content: 'Slide 1: a\n\nSlide 2: b', external_url: 'https://drive.test/S1' });
  expect(stored('P1')).toMatchObject({ type: 'pdf', status: 'indexado' });
  expect(stored('P1')?.['content']).toHaveLength(50_000);
  expect(stored('P2')).toMatchObject({ type: 'pdf', status: 'sin_texto', content: '' });
  expect(stored('D2')).toMatchObject({ type: 'documento', content: 'acta', folder_path: 'Mi unidad / F / Sub' });
  expect(stored('X1')).toBeUndefined(); expect(stored('X2')).toBeUndefined(); expect(stored('B')).toBeUndefined();
 });
 it('no vuelve a exportar un archivo sin cambios ni toca uno excluido', async () => {
  await sync('run-1');
  expect(stored('D1')?.['content']).toBe('texto anterior');
  expect(stored('E')).toMatchObject({ content: 'excluido', excluded: true });
  expect(drive.calls.some(path => path.includes('/files/D1/') || path.includes('/files/E/'))).toBe(false);
 });
 it('un archivo modificado se vuelve a leer', async () => {
  drive.nodes.find(n => n.id === 'D1')!.modifiedTime = T2;
  const { outcome } = await sync('run-1');
  expect(outcome.updatedDocuments).toBe(1);
  expect(stored('D1')).toMatchObject({ content: 'texto nuevo', source_modified_at: T2 });
 });
 it('lo que sale de las carpetas elegidas desaparece del índice; ejemplos y otras fuentes no', async () => {
  await sync('run-1');
  expect(stored('Z')).toBeUndefined();
  expect(stored('sample')).toBeDefined(); expect(stored('n1')).toBeDefined();
  drive.nodes = drive.nodes.filter(n => n.id !== 'P1');
  tables['connection_folders'] = [{ connection_id: 'c1', user_id: 'u1', folder_id: 'G', path: 'Mi unidad / F / Sub' }];
  await sync('run-2');
  expect(tables['documents']!.filter(d => d['source'] === 'drive' && !d['is_sample']).map(d => d['external_id'])).toEqual(['D2']);
 });
 it('una transcripción .vtt se indexa con el título y la fecha de la sesión, y no cuenta como no compatible', async () => {
  drive.nodes.push(vtt, { id: 'V2', name: 'Enorme.vtt', mimeType: 'text/vtt', modifiedTime: T1, size: String(6 * 1024 * 1024), parent: 'G' }, { id: 'V3', name: 'Reunión de equipo.VTT', mimeType: 'text/plain', modifiedTime: T2, size: '10', parent: 'F', body: 'WEBVTT\n\n00:00.000 --> 00:02.000\n<v Laura>Buenas</v>' });
  const { run } = await sync('run-1');
  expect(driveSummaryOf(run['progress'])).toMatchObject({ found: 12, transcripts: 2, unsupported: 2, tooLarge: 2 });
  expect(stored('V1')).toMatchObject({ type: 'transcripcion', title: 'Transcripción · Sub · 9 oct 2026, 17:03', original_name: 'GMT20261009-150347_Recording.cc.vtt', source_modified_at: '2026-10-09T15:03:47.000Z', source_version: `${T1}|vtt2`, content: 'Ramón: Hola a todos. Empezamos.\n\nAna: Perfecto.', folder_path: 'Mi unidad / F / Sub' });
  expect(stored('V3')).toMatchObject({ type: 'transcripcion', title: 'Reunión de equipo', source_modified_at: T2, content: 'Laura: Buenas' });
  expect(stored('V2')).toBeUndefined();
  // The session date differs from Drive's modification time, yet an unchanged transcript is not downloaded again.
  drive.calls = [];
  const second = await sync('run-2');
  expect(second.outcome).toMatchObject({ newDocuments: 0, updatedDocuments: 0 });
  expect(drive.calls.some(path => path.includes('/files/V1'))).toBe(false);
 });
 it('si Drive rechaza el recorrido, no se borra nada', async () => {
  drive.refuseListing = true;
  await expect(sync('run-1')).rejects.toThrow();
  expect(stored('Z')).toBeDefined(); expect(stored('D1')).toBeDefined();
 });
});
