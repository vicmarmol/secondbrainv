import { DriveError, DriveReconnectError, REAUTH_MESSAGE, driveConfigured, driveRequest, requireDriveAllowed } from './drive.server';
import { joinPath } from './drive-folders';
import { cleanText, countIndexed, driveKind, driveProgressSchema, fallbackUrl, fileChange, fileListParams, isFolder, MAX_PDF_BYTES, noteTooLarge, noteUnsupported, pdfText, slidesText, sourceVersion, tooLarge, type DriveProgress, type PendingFile } from './drive-sync';
import { contentHash, SUMMARY_LENGTH } from './notion';
import { MAX_VTT_BYTES, transcriptMeta, vttText } from './vtt';
import { htmlDocuments, htmlTitle, isAuxiliary, MAX_HTML_BYTES, nameDate, originalName, presentationText, REVIEW_MIN_CHARS, reviewReason, type HtmlPage } from './html-slides';
import type { Json } from '@/integrations/supabase/types';
import type { Db, SourceConnector } from './sync/types';

/** Work time per step; the run is saved and continues in the next step or the next scheduled slice. */
const STEP_MS = 8000;
const DOWNLOAD_TIMEOUT_MS = 120000;
const DOWNLOAD_ATTEMPTS = 3;
const HTML_DOWNLOAD_CHUNK_BYTES = 4 * 1024 * 1024;
function checked<T>(result: { data: T; error: unknown }): T {
 if (result.error) throw new Error('No se ha podido guardar la sincronización.');
 return result.data;
}
const text = (value: unknown) => typeof value === 'string' && value ? value : null;

async function pdfPages(bytes: ArrayBuffer): Promise<string[]> {
 const { extractText, getDocumentProxy } = await import('unpdf');
 const pdf = await getDocumentProxy(new Uint8Array(bytes));
 return (await extractText(pdf, { mergePages: false })).text;
}

type Status = 'indexado' | 'sin_texto' | 'revisar';
type ReadResult = { content: string; status: Status; reason?: string; page?: HtmlPage | null } | 'tooLarge' | 'failed';
const HTML_DOWNLOADS_AT_ONCE = 6;
/** One HTML presentation: a single file, or the numbered files of a deck downloaded a few at a time and read in order. */
async function readHtml(download: (id: string) => Promise<ArrayBuffer>, file: PendingFile): Promise<ReadResult> {
 const { decodeHtml, htmlPage } = await import('./html-text');
 const parts = file.parts.length ? file.parts : [{ id: file.id, name: file.name }];
 const pages: (HtmlPage | null)[] = [];
 for (let at = 0; at < parts.length; at += HTML_DOWNLOADS_AT_ONCE) {
  pages.push(...await Promise.all(parts.slice(at, at + HTML_DOWNLOADS_AT_ONCE).map(async part => {
   const bytes = await download(part.id);
   return bytes.byteLength > MAX_HTML_BYTES ? null : htmlPage(decodeHtml(bytes));
  })));
 }
 const read = pages.filter((page): page is HtmlPage => page !== null);
 if (!read.length) return 'tooLarge';
 const { content } = presentationText(read);
 return content.length < REVIEW_MIN_CHARS ? { content, status: 'revisar', reason: reviewReason(content.length), page: read[0] ?? null } : { content, status: 'indexado', page: read[0] ?? null };
}
/** Exports or downloads one file. A file Drive refuses to hand over is reported, never fatal; a lost permission stops the run. */
async function readFile(db: Db, userId: string, file: PendingFile): Promise<ReadResult> {
 const id = encodeURIComponent(file.id);
 const exported = (mimeType: string) => driveRequest(db, userId, `/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(mimeType)}`, { timeoutMs: DOWNLOAD_TIMEOUT_MS });
 try {
  if (file.kind === 'documento') return { content: cleanText(await (await exported('text/plain')).text()), status: 'indexado' };
  if (file.kind === 'presentacion') {
   // One PDF page per slide keeps the slide order and boundaries; plain text is the fallback for decks too big to export that way.
   try { return { content: slidesText(await pdfPages(await (await exported('application/pdf')).arrayBuffer())), status: 'indexado' }; }
   catch (e) { if (e instanceof DriveReconnectError) throw e; }
   return { content: cleanText(await (await exported('text/plain')).text()), status: 'indexado' };
  }
  const downloadResponse = async (fileId: string, range?: string) => {
   let lastError: unknown;
   for (let attempt = 0; attempt < DOWNLOAD_ATTEMPTS; attempt++) {
    try {
    const response = await driveRequest(db, userId, `/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { timeoutMs: DOWNLOAD_TIMEOUT_MS, ...(range ? { headers: { Range: range } } : {}) });
    return { response, bytes: new Uint8Array(await response.arrayBuffer()) };
    } catch (e) {
    if (e instanceof DriveReconnectError) throw e;
    lastError = e;
    // A large response can be interrupted while its body is being read; a fresh request is safe because downloads are read-only.
    if (!(e instanceof TypeError)) throw e;
    }
   }
   throw lastError;
  };
  const download = async (fileId: string) => (await downloadResponse(fileId)).bytes.buffer as ArrayBuffer;
  /** Drive accepts byte ranges: smaller responses avoid the connection drops seen with multi-megabyte HTML decks. */
  const downloadHtml = async (fileId: string) => {
   const chunks: Uint8Array[] = [];
   let start = 0, total = Number.POSITIVE_INFINITY;
   while (start < total) {
    const end = start + HTML_DOWNLOAD_CHUNK_BYTES - 1;
    const { response, bytes } = await downloadResponse(fileId, `bytes=${start}-${end}`);
    // If a proxy does not pass the range through, this is already the complete file.
    if (response.status === 200) return bytes.buffer as ArrayBuffer;
    const contentRange = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') ?? '');
    if (response.status !== 206 || !contentRange || Number(contentRange[1]) !== start) throw new DriveError('Google Drive no ha podido descargar la presentación por partes.');
    const actualEnd = Number(contentRange[2]);
    if (actualEnd < start || bytes.byteLength !== actualEnd - start + 1) throw new DriveError('Google Drive no ha podido descargar la presentación por partes.');
    total = Number(contentRange[3]);
    if (total > MAX_HTML_BYTES) return new Uint8Array(MAX_HTML_BYTES + 1).buffer;
    chunks.push(bytes);
    start = actualEnd + 1;
   }
   const joined = new Uint8Array(total);
   let offset = 0;
   for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
   return joined.buffer as ArrayBuffer;
  };
  if (file.kind === 'presentacion_html') return await readHtml(downloadHtml, file);
  const bytes = await download(file.id);
  if (file.kind === 'transcripcion') {
   if (bytes.byteLength > MAX_VTT_BYTES) return 'tooLarge';
   const content = vttText(new TextDecoder().decode(bytes));
   return { content, status: content ? 'indexado' : 'sin_texto' };
  }
  if (bytes.byteLength > MAX_PDF_BYTES) return 'tooLarge';
  const content = pdfText(await pdfPages(bytes));
  return { content, status: content ? 'indexado' : 'sin_texto' };
 } catch (e) {
  if (e instanceof DriveReconnectError) throw e;
  console.error('Drive file could not be read', e instanceof Error ? `${e.name}: ${e.message}` : '');
  return 'failed';
 }
}

export const driveConnector: SourceConnector = {
 source: 'drive',
 capabilities: { read: true, create: false },
 isReady: driveConfigured,
 initialProgress() { return driveProgressSchema.parse({}); },
 describeError(error) {
  // A lost permission keeps the connection and its "Reautorizar" button; it is never disconnected from here.
  return { message: error instanceof DriveError ? error.message : 'La sincronización de Google Drive no ha podido completarse. Vuelve a intentarlo; tus documentos se conservan.', disconnect: false };
 },
 async step({ db, userId, run, connection }) {
  await requireDriveAllowed(db, userId);
  if (connection.needs_reauth) throw new DriveReconnectError(REAUTH_MESSAGE);
  const progress: DriveProgress = driveProgressSchema.parse(run.progress ?? {});
  const summary = progress.summary;
  let newDocuments = run.new_documents, updatedDocuments = run.updated_documents;
  const save = async () => { checked(await db.from('sync_runs').update({ progress: progress as unknown as NonNullable<Json>, new_documents: newDocuments, updated_documents: updatedDocuments }).eq('id', run.id).eq('user_id', userId)); };
  const own = () => db.from('documents').select('id,external_id,source_modified_at,source_version,excluded,status,folder_path').eq('user_id', userId).eq('source', 'drive').eq('is_sample', false);

  /** Stores one file exactly as read. Returns false when the text cannot be stored. */
  async function store(file: PendingFile, content: string, status: Status | 'error', extra: { reason?: string; page?: HtmlPage | null } = {}) {
   // A transcript is titled and dated by its session, an HTML deck by its own title and the date written in its file or folder names;
   // Drive's own modification time stays in source_version to detect changes.
   const html = file.kind === 'presentacion_html';
   const meta = file.kind === 'transcripcion' ? transcriptMeta(file.name, file.folder, file.modifiedTime)
    : html ? { title: htmlTitle(extra.page ?? null, file.folder, file.name), date: nameDate([file.name, ...file.path.split(' / ').reverse()]) ?? file.modifiedTime }
    : { title: file.name, date: file.modifiedTime };
   const values = { title: meta.title, original_name: file.kind === 'transcripcion' ? file.name : html ? originalName(file.name, file.parts) : null, status_reason: extra.reason ?? null, source_version: file.version || sourceVersion(file.kind, file.modifiedTime), content, summary: content.slice(0, SUMMARY_LENGTH), content_hash: await contentHash(content), source_modified_at: meta.date, external_url: file.url, folder_path: file.path, type: file.kind, status, seen_sync_id: run.id };
   const old = (await own().eq('external_id', file.id).maybeSingle()).data;
   if (old) {
    if (old.excluded) return true;
    const result = await db.from('documents').update(values).eq('id', old.id).eq('user_id', userId).eq('excluded', false).eq('is_sample', false).select('id');
    if (result.error) return false;
    updatedDocuments += result.data?.length ?? 0;
    return true;
   }
   const result = await db.from('documents').upsert({ ...values, user_id: userId, source: 'drive', external_id: file.id }, { onConflict: 'user_id,source,external_id', ignoreDuplicates: true }).select('id');
   if (result.error) return false;
   newDocuments += result.data?.length ?? 0;
   return true;
  }

  if (!progress.started) {
   const folders = checked(await db.from('connection_folders').select('folder_id,path,name').eq('connection_id', connection.id).eq('user_id', userId).order('path'));
   progress.queue = (folders ?? []).map(folder => ({ id: folder.folder_id, path: folder.path, name: folder.name, token: null, html: [] }));
   progress.started = true;
  }
  // The previous step died while reading this file (too heavy to process): keep it visible as an error and move on.
  if (progress.attempting) {
   const head = progress.pending[0];
   if (head?.id === progress.attempting) { progress.pending.shift(); await store(head, '', 'error'); summary.failed++; }
   progress.attempting = null;
  }

  const deadline = Date.now() + STEP_MS;
  while (Date.now() < deadline) {
   const file = progress.pending[0];
   if (file) {
    progress.attempting = file.id;
    await save();
    const result = await readFile(db, userId, file);
    if (result === 'tooLarge') noteTooLarge(summary, file.name, null);
    else if (result === 'failed') summary.failed++;
    else if (await store(file, result.content, result.status, result)) countIndexed(summary, file.kind, result.status);
    else { await store(file, '', 'error'); summary.failed++; }
    progress.pending.shift(); progress.attempting = null;
    continue;
   }
   const task = progress.queue[0];
   if (!task) break;
   if (!task.token && progress.visited.includes(task.id)) { progress.queue.shift(); continue; }
   const response = await driveRequest(db, userId, `/drive/v3/files?${new URLSearchParams(fileListParams(task.id, task.token))}`, { allowMissing: true });
   // Only "not found" means the folder is gone; a refusal could be a temporary limit and must not empty the index.
   if (response.status === 404) { progress.queue.shift(); progress.visited.push(task.id); continue; }
   if (!response.ok) throw new DriveError('Google Drive no ha respondido correctamente. Inténtalo de nuevo.');
   const body = await response.json() as { files?: Record<string, unknown>[]; nextPageToken?: unknown };
   const candidates: PendingFile[] = [];
   for (const raw of body.files ?? []) {
    const id = text(raw['id']), mimeType = text(raw['mimeType']) ?? '', name = text(raw['name']) ?? 'Sin nombre';
    if (!id) continue;
    if (isFolder(mimeType)) {
     if (!progress.visited.includes(id) && !progress.queue.some(queued => queued.id === id)) progress.queue.push({ id, path: joinPath([task.path, name]), name, token: null, html: [] });
     continue;
    }
    // Images, styles, scripts and fonts unzipped next to a deck are not documents: not indexed, not reported.
    if (isAuxiliary(name, mimeType)) continue;
    summary.found++;
    const kind = driveKind(mimeType, name);
    if (!kind) { noteUnsupported(summary, name, mimeType); continue; }
    const size = Number(text(raw['size']) ?? NaN);
    if (tooLarge(kind, Number.isFinite(size) ? size : null)) { noteTooLarge(summary, name, size); continue; }
    const modifiedTime = text(raw['modifiedTime']) ?? new Date(0).toISOString(), url = text(raw['webViewLink']) ?? fallbackUrl(id);
    // HTML files wait until the whole folder is listed: numbered files of one deck become a single document.
    if (kind === 'presentacion_html') { task.html.push({ id, name, modifiedTime, url }); continue; }
    candidates.push({ id, name, kind, modifiedTime, url, path: task.path, folder: task.name, version: '', parts: [] });
   }
   const next = text(body.nextPageToken);
   if (!next) candidates.push(...htmlDocuments(task.html, task.id).map(deck => ({ ...deck, kind: 'presentacion_html' as const, path: task.path, folder: task.name })));
   if (candidates.length) {
    const ids = candidates.map(candidate => candidate.id);
    const existing = checked(await own().in('external_id', ids)) ?? [];
    // Everything still inside the chosen folders is marked as seen; what is not seen leaves the index when the walk completes.
    if (existing.length) checked(await db.from('documents').update({ seen_sync_id: run.id }).eq('user_id', userId).eq('source', 'drive').eq('is_sample', false).in('external_id', existing.map(row => row.external_id)));
    for (const candidate of candidates) {
     const old = existing.find(row => row.external_id === candidate.id) ?? null;
     const change = fileChange(old, candidate.modifiedTime, candidate.version || sourceVersion(candidate.kind, candidate.modifiedTime));
     if (change === 'skip') summary.excluded++;
     // A transcript's or HTML deck's title and date can come from its folder names, so a moved one is read again.
     else if (change === 'unchanged' && old && !((candidate.kind === 'transcripcion' || candidate.kind === 'presentacion_html') && old.folder_path !== candidate.path)) {
      if (old.status === 'error') summary.failed++; else countIndexed(summary, candidate.kind, old.status);
      if (old.folder_path !== candidate.path) checked(await db.from('documents').update({ folder_path: candidate.path }).eq('id', old.id).eq('user_id', userId));
     } else if (!progress.pending.some(pending => pending.id === candidate.id)) progress.pending.push(candidate);
    }
   }
   if (next) task.token = next; else { progress.queue.shift(); progress.visited.push(task.id); }
  }

  const done = !progress.pending.length && !progress.queue.length;
  if (done) checked(await db.rpc('finish_drive_sync', { sync_id: run.id, sync_progress: progress as unknown as Json, new_count: newDocuments, updated_count: updatedDocuments, owner: userId }));
  else await save();
  return { done, processed: summary.found, newDocuments, updatedDocuments, inaccessibleDocuments: 0, hasMore: false };
 },
};
