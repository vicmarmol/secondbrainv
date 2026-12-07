import { describe, expect, it } from 'vitest';
import { boundedRetrieval, keywordQuery, searchTermsSchema, sourceRole, validateAnswer } from './chat-answer';

describe('chat topic retrieval', () => {
  it('joins individual words with OR and quotes only explicit names', () => {
   expect(keywordQuery(['formato de entrega', 'delivery format'], ['second brain'])).toBe('formato OR entrega OR delivery OR format OR "second brain"');
 });
  it('allows related words without the former six-term ceiling', () => {
   expect(keywordQuery(['precio', 'coste', 'costo', 'cuesta', 'mensual', 'mes'])).toBe('precio OR coste OR costo OR cuesta OR mensual OR mes');
   expect(searchTermsSchema.safeParse({ terms: [] }).success).toBe(false);
   expect(searchTermsSchema.safeParse({ terms: Array.from({ length: 25 }, (_, i) => `term${i}`) }).success).toBe(false);
 });
 it('retains the best eight documents', () => {
  const docs = Array.from({ length: 10 }, (_, id) => ({ id, excerpt: 'text' }));
  expect(boundedRetrieval(docs).map(d => d.id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
 });
 it('keeps the existing 3000 character excerpt limit', () => {
  expect(boundedRetrieval([{ excerpt: 'x'.repeat(3100) }])[0]?.excerpt).toBe('x'.repeat(3000));
 });
 it('prevents model terms from injecting OR or negation operators', () => {
   expect(keywordQuery(['Second brain" OR "everything', '-segundo cerebro', 'project'])).toBe('second OR brain OR everything OR segundo OR cerebro OR project');
 });
});
describe('complementary sources', () => {
 it('treats Slides, PDF and HTML as what was shown and transcripts as what was said', () => {
  expect(['presentacion', 'pdf', 'presentacion_html'].map(sourceRole)).toEqual(['presentación', 'presentación', 'presentación']);
  expect(sourceRole('transcripcion')).toBe('transcripción');
  expect(sourceRole('nota')).toBeNull();
 });
 it('shows a disagreement only when two different sources hold the versions', () => {
  const base = { text: 'Respuesta', document_ids: ['a'], difference: 'Difieren.', relation: 'incompatible' as const };
  const one = validateAnswer({ ...base, conflicts: [{ document_id: 'a', version: '372' }, { document_id: 'a', version: '722' }] }, ['a', 'b']);
  expect(one.conflicts).toEqual([]);
  expect(one.difference).toBe('');
  const detail = validateAnswer({ ...base, relation: 'detalle', conflicts: [{ document_id: 'a', version: '372 problemas' }, { document_id: 'b', version: '722 manuscritos en 372 familias' }] }, ['a', 'b']);
  expect(detail.conflicts).toEqual([]);
  expect(detail.difference).toBe('');
  const two = validateAnswer({ ...base, conflicts: [{ document_id: 'a', version: 'A' }, { document_id: 'b', version: 'no A' }] }, ['a', 'b']);
  expect(two.conflicts).toHaveLength(2);
  expect(two.document_ids).toEqual(['a', 'b']);
 });
});
