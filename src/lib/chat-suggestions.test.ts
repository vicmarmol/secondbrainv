import { describe, expect, it } from 'vitest';
import { buildSuggestions } from './chat-suggestions';

describe('empty chat suggestions', () => {
 it('builds all four cards from four titles with Notion', () => {
  expect(buildSuggestions(['A', 'B', 'C', 'D'], true).map(s => s.label)).toEqual(['Resúmeme «A»', '¿Qué tengo sobre B?', '¿Qué relación hay entre «C» y «D»?', 'Guarda en Notion: ']);
 });
 it('only builds the cards it can with fewer documents', () => {
  expect(buildSuggestions(['A', 'B', 'C'], false).map(s => s.kind)).toEqual(['RESUME', 'BUSCA']);
 });
 it('always includes GUARDA with Notion, which does not auto-send', () => {
  expect(buildSuggestions([], true)).toEqual([{ kind: 'GUARDA', label: 'Guarda en Notion: ', autoSend: false }]);
 });
});
