import { describe, expect, it } from 'vitest';
import { disconnectWarning } from './disconnect';

describe('disconnect confirmation', () => {
 it('states the exact number of documents and that the source files stay', () => {
  expect(disconnectWarning('Notion', 13)).toBe('Se quitarán 13 documentos de tu biblioteca. Tus archivos en Notion no se tocan.');
  expect(disconnectWarning('Google Drive', 6)).toBe('Se quitarán 6 documentos de tu biblioteca. Tus archivos en Google Drive no se tocan.');
  expect(disconnectWarning('Google Calendar', 0, 0, 'eventos')).toBe('Se quitarán 0 documentos de tu biblioteca. Tus eventos en Google Calendar no se tocan.');
 });
 it('uses the singular and mentions hidden documents that are removed too', () => {
  expect(disconnectWarning('Notion', 1)).toBe('Se quitará 1 documento de tu biblioteca. Tus archivos en Notion no se tocan.');
  expect(disconnectWarning('Notion', 13, 32)).toBe('Se quitarán 13 documentos de tu biblioteca y 32 más que tenías ocultos (excluidos o sin acceso). Tus archivos en Notion no se tocan.');
 });
});
