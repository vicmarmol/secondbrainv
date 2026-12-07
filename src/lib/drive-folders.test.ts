import { describe, expect, it } from 'vitest';
import { addChoice, coveringChoice, folderCountLabel, folderListParams, removeChoice, type DriveFolderChoice } from './drive-folders';

const choice = (id: string, ancestors: string[] = []): DriveFolderChoice => ({ id, name: id, path: `Mi unidad / ${id}`, ancestors });

describe('Drive folder listing', () => {
 it('lists only folders and never the bin, at every level', () => {
  for (const target of [{ kind: 'children', parentId: 'root' }, { kind: 'shared' }, { kind: 'search', term: 'actas' }] as const) {
   const q = folderListParams(target)['q'];
   expect(q).toContain("mimeType = 'application/vnd.google-apps.folder'");
   expect(q).toContain('trashed = false');
  }
 });
 it('loads one level at a time: only the direct subfolders of the opened folder', () => {
  expect(folderListParams({ kind: 'children', parentId: 'abc12345' })['q']).toMatch(/^'abc12345' in parents and /);
 });
 it('includes folders owned by others and shared drives', () => {
  expect(folderListParams({ kind: 'shared' })['q']).toContain('sharedWithMe = true');
  expect(folderListParams({ kind: 'children', parentId: 'f1', driveId: 'd1' })).toMatchObject({ corpora: 'drive', driveId: 'd1', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' });
  expect(folderListParams({ kind: 'search', term: 'x' })).toMatchObject({ corpora: 'allDrives', includeItemsFromAllDrives: 'true' });
 });
 it('searches by folder name without letting the text break the query', () => {
  expect(folderListParams({ kind: 'search', term: "l'any \\ 2026" })['q']).toContain("name contains 'l\\'any \\\\ 2026'");
 });
});

describe('Drive folder selection', () => {
 it('choosing a folder includes its subfolders: chosen subfolders are dropped', () => {
  expect(addChoice([choice('child', ['parent']), choice('other')], choice('parent')).map(c => c.id)).toEqual(['other', 'parent']);
 });
 it('a subfolder of a chosen folder is already included and is not added again', () => {
  const selection = [choice('parent')];
  expect(coveringChoice(selection, 'child', ['root', 'parent'])?.id).toBe('parent');
  expect(addChoice(selection, choice('child', ['parent']))).toBe(selection);
 });
 it('does not duplicate and can remove a folder', () => {
  expect(addChoice([choice('a')], choice('a'))).toHaveLength(1);
  expect(removeChoice([choice('a'), choice('b')], 'a').map(c => c.id)).toEqual(['b']);
 });
 it('labels the count', () => {
  expect(folderCountLabel(1)).toBe('1 carpeta seleccionada');
  expect(folderCountLabel(3)).toBe('3 carpetas seleccionadas');
 });
});
