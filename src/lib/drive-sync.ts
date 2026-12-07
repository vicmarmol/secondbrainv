import { z } from 'zod';
import { escapeQueryValue, FOLDER_MIME } from './drive-folders';
import { isHtml, MAX_HTML_BYTES } from './html-slides';
import { isVtt, MAX_VTT_BYTES, VTT_RULES_VERSION } from './vtt';

/** Google Drive sync: pure rules shared by the connector, the card and the history. */
export const DOC_MIME = 'application/vnd.google-apps.document';
export const SLIDES_MIME = 'application/vnd.google-apps.presentation';
export const PDF_MIME = 'application/pdf';
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const DRIVE_FILE_PAGE_SIZE = 100;
export type DriveKind = 'documento' | 'presentacion' | 'pdf' | 'transcripcion' | 'presentacion_html';

/** Only these types are indexed for now; everything else is counted, never stored. A .vtt name is a transcript and a .html/.htm name an HTML presentation, whatever MIME type Drive reports. */
export function driveKind(mimeType: string, name = ''): DriveKind | null {
 if (isVtt(name) && !mimeType.startsWith('application/vnd.google-apps.')) return 'transcripcion';
 if (isHtml(name) && !mimeType.startsWith('application/vnd.google-apps.')) return 'presentacion_html';
 return mimeType === DOC_MIME ? 'documento' : mimeType === SLIDES_MIME ? 'presentacion' : mimeType === PDF_MIME ? 'pdf' : null;
}
export const isFolder = (mimeType: string) => mimeType === FOLDER_MIME;
/** Size limits: PDF 25 MB, transcripts and HTML presentations 5 MB. */
export const tooLarge = (kind: DriveKind, size: number | null) => size !== null && ((kind === 'pdf' && size > MAX_PDF_BYTES) || (kind === 'transcripcion' && size > MAX_VTT_BYTES) || (kind === 'presentacion_html' && size > MAX_HTML_BYTES));

/** One page of everything directly inside a folder (files and subfolders), never the bin, any owner, any drive. */
export function fileListParams(folderId: string, pageToken: string | null): Record<string, string> {
 return {
  q: `'${escapeQueryValue(folderId)}' in parents and trashed = false`,
  fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink)',
  pageSize: String(DRIVE_FILE_PAGE_SIZE), supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
  ...(pageToken ? { pageToken } : {}),
 };
}

export type FileChange = 'insert' | 'update' | 'unchanged' | 'skip';
/** A file is read again only when it is new or Drive reports a different modification time. Excluded documents are left alone. */
/** What is stored to recognise an unchanged file: Drive's modification time, plus the cleaning rules for transcripts. */
export const sourceVersion = (kind: DriveKind, modifiedTime: string) => kind === 'transcripcion' ? `${modifiedTime}|vtt${VTT_RULES_VERSION}` : modifiedTime;
export function fileChange(existing: { source_modified_at: string | null; source_version?: string | null; excluded: boolean } | null, modifiedTime: string, version = modifiedTime): FileChange {
 if (!existing) return 'insert';
 if (existing.excluded) return 'skip';
 // Older rows have no source_version; their source_modified_at is Drive's modification time.
 if (existing.source_version != null) return existing.source_version === version ? 'unchanged' : 'update';
 return existing.source_modified_at !== null && Date.parse(existing.source_modified_at) === Date.parse(modifiedTime) ? 'unchanged' : 'update';
}

/** Postgres cannot store NUL; line endings are normalised so the same file always gives the same text. Nothing is trimmed away. */
export const cleanText = (text: string) => text.replace(/\u0000/g, '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
/** One block per slide, in order: "Slide 1: …". */
export const slidesText = (pages: string[]) => pages.map((page, index) => `Slide ${index + 1}: ${cleanText(page)}`).join('\n\n');
export const pdfText = (pages: string[]) => cleanText(pages.map(cleanText).filter(Boolean).join('\n\n'));
export const fallbackUrl = (id: string) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

const count = z.number().int().nonnegative().default(0);
export const driveSummarySchema = z.object({
 /** Every file seen inside the chosen folders, whatever its type. */
 found: count,
 /** Files of each type that are in the index after this run (new, updated or unchanged). */
 documents: count, presentations: count, pdfs: count, transcripts: count, htmls: count,
 /** HTML presentations with too little text ("Revisar"); a subset of `htmls`. */
 review: count,
 /** PDFs without selectable text; a subset of `pdfs`. */
 noText: count,
 unsupported: count, tooLarge: count, failed: count, excluded: count, removed: count,
 /** Names and types behind `unsupported`, capped so the saved progress stays small. */
 unsupportedFiles: z.array(z.object({ name: z.string(), mimeType: z.string() })).default([]),
 /** Names and sizes behind `tooLarge`, capped like the list above. */
 tooLargeFiles: z.array(z.object({ name: z.string(), size: z.number().nullable() })).default([]),
});
export const MAX_UNSUPPORTED_LISTED = 200;
/** Remembers one unsupported file for "Ver cuáles"; the count is always exact, the list is capped. */
export function noteUnsupported(summary: z.infer<typeof driveSummarySchema>, name: string, mimeType: string) {
 summary.unsupported++;
 if (summary.unsupportedFiles.length < MAX_UNSUPPORTED_LISTED) summary.unsupportedFiles.push({ name: name.slice(0, 200), mimeType: mimeType.slice(0, 120) });
}
/** Counts one file over its size limit and remembers its name. */
export function noteTooLarge(summary: z.infer<typeof driveSummarySchema>, name: string, size: number | null) {
 summary.tooLarge++;
 if (summary.tooLargeFiles.length < MAX_UNSUPPORTED_LISTED) summary.tooLargeFiles.push({ name: name.slice(0, 200), size });
}
const GOOGLE_TYPES: Record<string, string> = { spreadsheet: 'Hoja de cálculo de Google', form: 'Formulario de Google', drawing: 'Dibujo de Google', shortcut: 'Acceso directo', site: 'Sitio de Google', jam: 'Pizarra de Google', map: 'Mapa de Google', script: 'Apps Script', vid: 'Vídeo de Google Vids' };
const FILE_TYPES: [RegExp, string][] = [
 [/wordprocessingml|msword/, 'Word'], [/spreadsheetml|ms-excel/, 'Excel'], [/presentationml|ms-powerpoint/, 'PowerPoint'],
 [/^image\//, 'Imagen'], [/^video\//, 'Vídeo'], [/^audio\//, 'Audio'], [/^text\/csv/, 'CSV'], [/^text\/markdown/, 'Markdown'], [/^text\/html/, 'HTML'], [/^text\//, 'Texto'],
 [/zip|compressed|x-tar|x-rar/, 'Archivo comprimido'], [/json/, 'JSON'], [/epub/, 'EPUB'],
];
/** Plain-language type of a file that is not indexed, for the "Ver cuáles" list. */
export function driveTypeLabel(mimeType: string, name = ''): string {
 const google = /^application\/vnd\.google-apps\.(.+)$/.exec(mimeType)?.[1];
 if (google) return GOOGLE_TYPES[google] ?? 'Archivo de Google';
 const known = FILE_TYPES.find(([pattern]) => pattern.test(mimeType))?.[1];
 if (known) return known;
 const extension = /\.([A-Za-z0-9]{1,6})$/.exec(name)?.[1];
 return extension ? `Archivo .${extension.toLowerCase()}` : 'Otro tipo de archivo';
}
export type DriveSummary = z.infer<typeof driveSummarySchema>;
const pendingFile = z.object({ id: z.string(), name: z.string(), kind: z.enum(['documento', 'presentacion', 'pdf', 'transcripcion', 'presentacion_html']), modifiedTime: z.string(), url: z.string(), path: z.string(), /** Name of the folder holding the file; part of a transcript's title. */ folder: z.string().default(''),
 /** Change marker when it is more than Drive's modification time (HTML decks). */ version: z.string().default(''),
 /** Files of a deck split into numbered HTML files, in order; empty for a single file. */ parts: z.array(z.object({ id: z.string(), name: z.string() })).default([]) });
export type PendingFile = z.infer<typeof pendingFile>;
export const driveProgressSchema = z.object({
 started: z.boolean().default(false),
 /** Folders still to list; `token` continues a folder with more than one page. */
 queue: z.array(z.object({ id: z.string(), path: z.string(), name: z.string().default(''), token: z.string().nullable().default(null),
  /** HTML files seen so far in this folder; grouped into documents once the folder is fully listed. */ html: z.array(z.object({ id: z.string(), name: z.string(), modifiedTime: z.string(), url: z.string() })).default([]) })).default([]),
 visited: z.array(z.string()).default([]),
 /** New or changed files waiting to be exported or downloaded. */
 pending: z.array(pendingFile).default([]),
 /** File being read; if a step dies on it, the next step skips it instead of retrying forever. */
 attempting: z.string().nullable().default(null),
 summary: driveSummarySchema.default({}),
});
export type DriveProgress = z.infer<typeof driveProgressSchema>;

export function countIndexed(summary: DriveSummary, kind: DriveKind, status: string) {
 if (kind === 'documento') summary.documents++; else if (kind === 'presentacion') summary.presentations++; else if (kind === 'transcripcion') summary.transcripts++; else if (kind === 'presentacion_html') summary.htmls++; else summary.pdfs++;
 if (status === 'sin_texto') summary.noText++;
 if (status === 'revisar') summary.review++;
}

/** Summary stored with a Drive run, or null for runs of other sources. */
export function driveSummaryOf(progress: unknown): DriveSummary | null {
 if (!progress || typeof progress !== 'object' || !('summary' in progress)) return null;
 const parsed = driveSummarySchema.safeParse((progress as { summary: unknown }).summary);
 return parsed.success ? parsed.data : null;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const unsupportedLabel = (n: number) => plural(n, 'archivo no compatible', 'archivos no compatibles');
/** Lines shown after a sync: what was found, what is indexed by type and what was left out. */
export function driveSummaryLines(s: DriveSummary): string[] {
 const lines = [
  `${plural(s.found, 'archivo encontrado', 'archivos encontrados')}`,
  `Indexados: ${plural(s.documents, 'documento', 'documentos')} · ${plural(s.presentations, 'presentación', 'presentaciones')} · ${plural(s.pdfs, 'PDF', 'PDF')}${s.noText ? ` (${s.noText} sin texto)` : ''}${s.transcripts ? ` · ${plural(s.transcripts, 'transcripción', 'transcripciones')}` : ''}${s.htmls ? ` · ${plural(s.htmls, 'presentación HTML', 'presentaciones HTML')}${s.review ? ` (${s.review} para revisar)` : ''}` : ''}`,
  unsupportedLabel(s.unsupported),
 ];
 const extra: string[] = [];
 if (s.tooLarge) extra.push(plural(s.tooLarge, 'archivo demasiado grande', 'archivos demasiado grandes'));
 if (s.failed) extra.push(plural(s.failed, 'archivo no se pudo leer', 'archivos no se pudieron leer'));
 if (s.excluded) extra.push(plural(s.excluded, 'excluido por ti', 'excluidos por ti'));
 if (s.removed) extra.push(plural(s.removed, 'retirado del índice', 'retirados del índice'));
 return extra.length ? [...lines, extra.join(' · ')] : lines;
}
