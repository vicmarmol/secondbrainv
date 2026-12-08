import { describe, expect, it } from 'vitest';
import { isEventsView, activeFilter, filterOptionLabel, libraryFilterOptions, sourceFromParam, syncResultMessage } from './library-links';
const docs = [{ source: 'Notion', type: 'nota' }, { source: 'Drive', type: 'PDF' }, { source: 'Drive', type: 'PDF' }, { source: 'Drive', type: 'PDF' }, { source: 'Drive', type: 'transcripción' }];
describe('library links', () => {
 it('offers only sources and types that have documents, with their count', () => {
  const { sources, types } = libraryFilterOptions(docs);
  expect(sources.map(filterOptionLabel)).toEqual(['Google Drive (4)', 'Notion (1)']);
  expect(types.map(filterOptionLabel)).toEqual(['PDF (3)', 'Nota (1)', 'Transcripción (1)']);
  expect(types.some(t => t.value === 'reunión' || t.value === 'entreno')).toBe(false);
 });
 it('drops a source and its types from the filters when its documents are gone', () => {
  const left = libraryFilterOptions(docs.filter(d => d.source !== 'Drive'));
  expect(left.sources.map(filterOptionLabel)).toEqual(['Notion (1)']);
  expect(left.types.map(filterOptionLabel)).toEqual(['Nota (1)']);
  expect(activeFilter('PDF', left.types)).toBe('all');
  expect(sourceFromParam('drive', left.sources)).toBe('all');
 });
 it('maps ?fuente to a source that has documents', () => {
  const { sources } = libraryFilterOptions(docs);
  expect(sourceFromParam('notion', sources)).toBe('Notion'); expect(sourceFromParam('x', sources)).toBe('all'); expect(sourceFromParam(undefined, sources)).toBe('all');
 });
 it('summarises sync results', () => { expect(syncResultMessage(3, 1)).toBe('3 nuevos · 1 actualizado'); expect(syncResultMessage(0, 0)).toBe('Todo al día. Sin cambios'); expect(syncResultMessage(1, 0)).toBe('1 nuevo'); });
 it('los eventos de Calendar solo se ven con su propio filtro', () => {
  expect(isEventsView('calendar')).toBe(true);
  expect(isEventsView('Calendar')).toBe(true);
  expect(isEventsView('drive')).toBe(false);
  expect(isEventsView(undefined)).toBe(false);
 });
});
