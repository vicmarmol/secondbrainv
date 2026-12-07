import { describe, it, expect, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { groupFor, resolveCitation } from './chat';
describe('Conversation groups in Europe/Madrid', () => {
 const now = new Date('2026-11-13T18:49:00Z');
 it('00:30 Madrid today (23:30 UTC yesterday) is Hoy', () => expect(groupFor('2026-11-12T23:30:00Z', now)).toBe('Hoy'));
 it('22:30 UTC yesterday is Ayer', () => expect(groupFor('2026-11-12T22:30:00Z', now)).toBe('Ayer'));
 it('two days ago is Anteriores', () => expect(groupFor('2026-11-11T10:00:00Z', now)).toBe('Anteriores'));
});

describe('Citations of documents removed from the library', () => {
 const removed = { title: 'Módulo 1', source: 'drive', type: 'pdf', url: 'https://drive.google.com/file/d/x/view', date: '2026-10-09T10:00:00Z' };
 it('keeps the citation, marked as removed, with its link to the original source', () => {
  const [citation] = resolveCitation({ document_id: 'd1', removed }, new Map());
  expect(citation?.removed).toBe(true);
  expect(citation?.document).toMatchObject({ title: 'Módulo 1', source: 'Drive', type: 'PDF', date: '2026-10-09', externalUrl: 'https://drive.google.com/file/d/x/view' });
 });
 it('prefers the live document when the source was connected and indexed again', () => {
  const live = { id: 'd1', title: 'Módulo 1', source: 'Drive' as const, type: 'PDF' as const, date: '2026-10-09', status: 'Indexado' as const, summary: '', tags: [], chunks: [] };
  const [citation] = resolveCitation({ document_id: 'd1', removed }, new Map([['d1', live]]));
  expect(citation?.removed).toBeUndefined();
  expect(citation?.document).toBe(live);
 });
 it('drops a citation with no document and no snapshot, as before', () => expect(resolveCitation({ document_id: 'd1' }, new Map())).toEqual([]));
});
