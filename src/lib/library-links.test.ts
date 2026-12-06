import { describe, expect, it } from 'vitest';
import { sourceFromParam, syncResultMessage } from './library-links';
describe('library links', () => {
 it('maps ?fuente to a source', () => { expect(sourceFromParam('notion')).toBe('Notion'); expect(sourceFromParam('x')).toBe('all'); expect(sourceFromParam(undefined)).toBe('all'); });
 it('summarises sync results', () => { expect(syncResultMessage(3, 1)).toBe('3 nuevos · 1 actualizado'); expect(syncResultMessage(0, 0)).toBe('Todo al día. Sin cambios'); expect(syncResultMessage(1, 0)).toBe('1 nuevo'); });
});
