import { describe, expect, it } from 'vitest';
import { buildSuggestions, cleanSuggestionTitle, SAVE_PREFIX } from './chat-suggestions';

describe('empty chat suggestions', () => {
 it('prioritizes the requested source combinations, latest document, agenda and creation', () => {
  const suggestions = buildSuggestions([{ title: 'Último', source: 'drive' }, { title: 'Anterior', source: 'notion' }], ['calendar', 'garmin', 'notion', 'drive']);
  expect(suggestions.map(s => s.sources)).toEqual([['calendar', 'garmin'], ['drive'], ['calendar'], ['notion']]);
  expect(suggestions.map(s => s.kind)).toEqual(['CONECTA', 'RESUME', 'AGENDA', 'GUARDA']);
 });
 it('never uses disconnected sources or their documents', () => {
  const suggestions = buildSuggestions([{ title: 'Oculto', source: 'notion' }, { title: 'Reciente', source: 'drive' }], ['drive']);
  expect(suggestions.find(s => s.kind === 'RESUME')?.input).toContain('Reciente');
  expect(suggestions.every(s => s.sources.every(source => source === 'drive'))).toBe(true);
  expect(buildSuggestions([{ title: 'A', source: 'drive' }], [])).toEqual([]);
 });
 it('uses the complete creation prefix rather than its display label', () => {
  expect(buildSuggestions([], ['notion']).find(s => s.kind === 'GUARDA')?.input).toBe(SAVE_PREFIX);
  expect(SAVE_PREFIX).toBe('Guarda en Notion: ');
 });
 it('fills missing combinations using connected sources up to a maximum of four', () => {
  const suggestions = buildSuggestions([], ['calendar', 'garmin']);
  expect(suggestions).toHaveLength(4);
  expect(new Set(suggestions.map(s => s.input)).size).toBe(4);
  expect(buildSuggestions([], ['garmin'])).toHaveLength(3);
 });
 it('removes document extensions, underscores and repeated whitespace', () => {
  for (const extension of ['pdf', 'html', 'docx', 'pptx', 'xlsx', 'vtt']) {
   expect(cleanSuggestionTitle(`  Plan_de\n  equipo.${extension}  `)).toBe('Plan de equipo');
  }
 });
 it('limits titles to 40 characters and adds an ellipsis only when longer', () => {
  expect(cleanSuggestionTitle('a'.repeat(40))).toBe('a'.repeat(40));
  expect(cleanSuggestionTitle('a'.repeat(41))).toBe(`${'a'.repeat(40)}…`);
 });
});
