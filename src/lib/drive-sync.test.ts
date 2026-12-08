import { describe, expect, it } from 'vitest';
import { DOC_MIME, PDF_MIME, SLIDES_MIME, MAX_PDF_BYTES, cleanText, driveKind, driveProgressSchema, driveSummaryLines, driveSummaryOf, driveSummarySchema, fileChange, fileListParams, pdfText, slidesText, tooLarge, unsupportedLabel, driveTypeLabel, noteUnsupported, MAX_UNSUPPORTED_LISTED } from './drive-sync';

describe('sincronización de Google Drive', () => {
 it('solo indexa Google Docs, Google Slides y PDF', () => {
  expect(driveKind(DOC_MIME)).toBe('documento');
  expect(driveKind(SLIDES_MIME)).toBe('presentacion');
  expect(driveKind(PDF_MIME)).toBe('pdf');
  expect(driveKind('application/vnd.google-apps.spreadsheet')).toBeNull();
  expect(driveKind('image/png')).toBeNull();
  expect(driveKind('application/octet-stream', 'Clase.HTM')).toBe('presentacion_html');
  expect(tooLarge('presentacion_html', 25 * 1024 * 1024)).toBe(false);
  expect(tooLarge('presentacion_html', 25 * 1024 * 1024 + 1)).toBe(true);
  expect(driveSummaryLines(driveSummarySchema.parse({ htmls: 2, review: 1 }))[1]).toContain('2 presentaciones HTML (1 para revisar)');
 });
 it('los PDF tienen un límite de 25 MB', () => {
  expect(MAX_PDF_BYTES).toBe(25 * 1024 * 1024);
  expect(tooLarge('pdf', MAX_PDF_BYTES)).toBe(false);
  expect(tooLarge('pdf', MAX_PDF_BYTES + 1)).toBe(true);
  expect(tooLarge('documento', MAX_PDF_BYTES + 1)).toBe(false);
 });
 it('recorre la carpeta sin papelera, con archivos ajenos y unidades compartidas', () => {
  const params = fileListParams("abc'd", 'next');
  expect(params['q']).toBe("'abc\\'d' in parents and trashed = false");
  expect(params['supportsAllDrives']).toBe('true');
  expect(params['includeItemsFromAllDrives']).toBe('true');
  expect(params['pageToken']).toBe('next');
  expect(fileListParams('abc', null)).not.toHaveProperty('pageToken');
 });
 it('solo vuelve a leer un archivo nuevo o con otra fecha de modificación', () => {
  expect(fileChange(null, '2026-12-01T10:00:00.000Z')).toBe('insert');
  expect(fileChange({ source_modified_at: '2026-12-01T10:00:00+00:00', excluded: false }, '2026-12-01T10:00:00.000Z')).toBe('unchanged');
  expect(fileChange({ source_modified_at: '2026-12-01T10:00:00+00:00', excluded: false }, '2026-12-02T10:00:00.000Z')).toBe('update');
 });
 it('respeta los documentos excluidos aunque hayan cambiado', () => {
  expect(fileChange({ source_modified_at: '2026-12-01T10:00:00+00:00', excluded: true }, '2026-12-02T10:00:00.000Z')).toBe('skip');
 });
 it('separa cada slide de una presentación', () => {
  expect(slidesText(['Título\r\nSubtítulo', ' Cierre '])).toBe('Slide 1: Título\nSubtítulo\n\nSlide 2: Cierre');
 });
 it('un PDF escaneado no tiene texto y el texto se guarda completo', () => {
  expect(pdfText(['', '  \n'])).toBe('');
  const long = 'a'.repeat(200_000);
  expect(pdfText([long, 'fin'])).toBe(`${long}\n\nfin`);
  expect(cleanText('a\u0000b')).toBe('ab');
 });
 it('resume la sincronización con los archivos no compatibles', () => {
  const summary = driveSummarySchema.parse({ found: 12, documents: 4, presentations: 1, pdfs: 3, noText: 1, unsupported: 4 });
  expect(driveSummaryLines(summary)).toEqual(['12 archivos encontrados', 'Indexados: 4 documentos · 1 presentación · 3 PDF (1 sin texto)', '4 archivos no compatibles']);
  expect(unsupportedLabel(1)).toBe('1 archivo no compatible');
  expect(driveSummaryOf({ summary })).toEqual(summary);
  expect(driveSummaryOf({ discovery: {} })).toBeNull();
 });
 it('una sincronización nueva empieza sin carpetas recorridas', () => {
  expect(driveProgressSchema.parse({})).toMatchObject({ started: false, queue: [], pending: [], attempting: null });
 });
 it('guarda nombre y tipo de cada archivo no compatible, con recuento exacto y lista acotada', () => {
  const summary = driveSummarySchema.parse({});
  for (let i = 0; i < MAX_UNSUPPORTED_LISTED + 5; i++) noteUnsupported(summary, `Hoja ${i}`, 'application/vnd.google-apps.spreadsheet');
  expect(summary.unsupported).toBe(MAX_UNSUPPORTED_LISTED + 5);
  expect(summary.unsupportedFiles).toHaveLength(MAX_UNSUPPORTED_LISTED);
  expect(summary.unsupportedFiles[0]).toEqual({ name: 'Hoja 0', mimeType: 'application/vnd.google-apps.spreadsheet' });
 });
 it('nombra el tipo de un archivo no compatible en lenguaje llano', () => {
  expect(driveTypeLabel('application/vnd.google-apps.spreadsheet')).toBe('Hoja de cálculo de Google');
  expect(driveTypeLabel('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('Word');
  expect(driveTypeLabel('image/png', 'Foto.png')).toBe('Imagen');
  expect(driveTypeLabel('application/octet-stream', 'datos.sqlite')).toBe('Archivo .sqlite');
  expect(driveTypeLabel('application/octet-stream', 'sin extension')).toBe('Otro tipo de archivo');
 });
});
