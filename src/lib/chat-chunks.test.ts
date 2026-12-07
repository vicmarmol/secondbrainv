import { describe, expect, it } from 'vitest';
import { FRAGMENT_SEPARATOR, fitChunks, groupChunks, pickFocusDocument, WHOLE_DOCUMENT_LIMIT, type ChunkRow } from './chat-chunks';

const row = (document_id: string, chunk_index: number, content: string, rank: number, overlap = 0, chunk_count = 10): ChunkRow =>
 ({ document_id, title: `Doc ${document_id}`, source: 'drive', modified_at: '2026-10-09T10:00:00Z', chunk_index, content, overlap, rank, chunk_count });

describe('chunks grouped by document', () => {
 it('groups the best chunks per document, in order of appearance inside each', () => {
  const docs = groupChunks([row('a', 7, 'final', 0.9), row('b', 0, 'otro', 0.5), row('a', 2, 'principio', 0.4)]);
  expect(docs.map(d => d.document_id)).toEqual(['a', 'b']);
  expect(docs[0]?.excerpt).toBe(`principio${FRAGMENT_SEPARATOR}final`);
  expect(docs[0]).toMatchObject({ coverage: 'parcial', fragments: 2, total_fragments: 10, rank: 0.9 });
 });
 it('stitches consecutive chunks without repeating their overlap', () => {
  const [doc] = groupChunks([row('a', 0, 'uno dos tres', 1, 0, 2), row('a', 1, 'tres\n\ncuatro cinco', 1, 6, 2)]);
  expect(doc?.excerpt).toBe('uno dos tres\n\ncuatro cinco');
  expect(doc?.coverage).toBe('completo');
 });
 it('keeps the date order it is given for questions by date', () => {
  expect(groupChunks([row('a', 0, 'x', 0.9), row('b', 0, 'y', 0)], ['b', 'a']).map(d => d.document_id)).toEqual(['b', 'a']);
 });
 it('fits the most relevant chunks of a long document in 40,000 characters', () => {
  const rows = Array.from({ length: 30 }, (_, i) => row('a', i, 'x'.repeat(2000), i === 29 ? 1 : 0, 0, 100));
  const kept = fitChunks(rows);
  expect(kept.reduce((n, c) => n + c.content.length, 0)).toBeLessThanOrEqual(WHOLE_DOCUMENT_LIMIT);
  expect(kept).toHaveLength(20);
  expect(kept.some(c => c.chunk_index === 29)).toBe(true);
  expect(groupChunks(kept)[0]?.coverage).toBe('parcial');
 });
});

describe('document named in the question', () => {
 const docs = [
  { document_id: 'tenth', title: 'Módulo 1 · Fundamentos de IA 2026-10-10 09_48(GMT+2_00).pdf' },
  { document_id: 'ninth', title: 'Módulo 1 · Fundamentos de IA 2026-10-09.pdf' },
  { document_id: 'other', title: 'Discovery' },
 ];
 it('picks the session whose title carries the date asked about', () => {
  expect(pickFocusDocument({ name: 'sesión del Módulo 1 de Fundamentos de IA', date: '10-09' }, docs)).toBe('ninth');
  expect(pickFocusDocument({ name: 'Módulo 1 Fundamentos de IA', date: '2026-10-10' }, docs)).toBe('tenth');
 });
 it('does not guess between two documents that match equally', () => {
  expect(pickFocusDocument({ name: 'Módulo 1 de Fundamentos de IA', date: '' }, docs)).toBeNull();
 });
 it('picks a document by name and ignores questions that name none', () => {
  expect(pickFocusDocument({ name: 'transcripción del Módulo 1', date: '2026-10-09' }, [{ document_id: 'a', title: 'Transcripción · Módulo 1 · 9 oct 2026, 17:03' }, { document_id: 'b', title: 'Transcripción · Módulo 1 · 19 oct 2026, 17:00' }])).toBe('a');
  expect(pickFocusDocument({ name: 'documento Discovery', date: '' }, docs)).toBe('other');
  expect(pickFocusDocument({ name: '', date: '' }, docs)).toBeNull();
  expect(pickFocusDocument({ name: 'Product Builder', date: '' }, docs)).toBeNull();
 });
});
