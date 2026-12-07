import { describe, expect, it } from 'vitest';
import { sharedCountLabel, sharedRoots, toSharedItem, type SharedItem } from './notion-shared';

const page = (id: string, parent: Record<string, unknown>, title = id) => ({ object: 'page', id, url: `https://notion.so/${id}`, parent, properties: { Nombre: { type: 'title', title: [{ plain_text: title }] } } });
const items = (raw: unknown[]) => raw.map(toSharedItem).filter((item): item is SharedItem => item !== null);

describe('Páginas compartidas de Notion (qué se indexa)', () => {
 it('cuenta solo las páginas principales: en la raíz o cuyo padre no está compartido', () => {
  const roots = sharedRoots(items([
   page('A', { type: 'workspace', workspace: true }, 'Proyectos'),
   page('A1', { type: 'page_id', page_id: 'A' }),
   page('B', { type: 'page_id', page_id: 'no-compartida' }, 'Recetas'),
   page('C', { type: 'block_id', block_id: 'bloque-de-A' }),
  ]));
  expect(roots.map(root => root.title)).toEqual(['Proyectos', 'Recetas']);
 });
 it('una base de datos compartida es una página principal y sus filas no', () => {
  const roots = sharedRoots(items([
   { object: 'data_source', id: 'DS', title: [{ plain_text: 'Tareas' }], parent: { type: 'database_id', database_id: 'DB' }, database_parent: { type: 'workspace', workspace: true } },
   page('R1', { type: 'data_source_id', data_source_id: 'DS', database_id: 'DB' }),
   page('R2', { type: 'database_id', database_id: 'DB' }),
  ]));
  expect(roots.map(root => root.title)).toEqual(['Tareas']);
 });
 it('escribe el recuento en singular, plural y parcial', () => {
  expect(sharedCountLabel(1)).toBe('1 página compartida');
  expect(sharedCountLabel(12)).toBe('12 páginas compartidas');
  expect(sharedCountLabel(40, true)).toBe('Más de 40 páginas compartidas');
 });
});
