import { CalendarError, CalendarReconnectError, REAUTH_MESSAGE, calendarConfigured, calendarRequest } from './calendar.server';
import { EVENT_VERSION, calendarProgressSchema, eventListParams, eventWindow, readEvent, type CalendarProgress, type IndexedEvent, type RawEvent } from './calendar-events';
import { contentHash, SUMMARY_LENGTH } from './notion';
import type { Json } from '@/integrations/supabase/types';
import type { SourceConnector } from './sync/types';

/** Work time per step; the run is saved and continues in the next step or the next scheduled slice. */
const STEP_MS = 8000;
/** Event ids are long: looked up a few at a time so the request stays small. */
const LOOKUP_SIZE = 40;
function checked<T>(result: { data: T; error: unknown }): T {
 if (result.error) throw new Error('No se ha podido guardar la sincronización.');
 return result.data;
}
const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/**
 * Google Calendar on the shared engine: every run lists the chosen calendars inside the window from scratch
 * (read-only), stores new or changed events, marks what it saw and lets finish_calendar_sync remove the rest
 * (deleted, cancelled, declined or of a calendar no longer chosen) once the whole walk has completed.
 */
export const calendarConnector: SourceConnector = {
 source: 'calendar',
 capabilities: { read: true, create: false },
 isReady: calendarConfigured,
 initialProgress() { return calendarProgressSchema.parse({}); },
 describeError(error) {
  // A lost permission keeps the connection and its "Reautorizar" button; it is never disconnected from here.
  return { message: error instanceof CalendarError ? error.message : 'La sincronización de Google Calendar no ha podido completarse. Vuelve a intentarlo; tus eventos se conservan.', disconnect: false };
 },
 async step({ db, userId, run, connection }) {
  if (connection.needs_reauth) throw new CalendarReconnectError(REAUTH_MESSAGE);
  const progress: CalendarProgress = calendarProgressSchema.parse(run.progress ?? {});
  const summary = progress.summary;
  let newDocuments = run.new_documents, updatedDocuments = run.updated_documents;
  const own = () => db.from('documents').select('id,external_id,content_hash,source_version,excluded').eq('user_id', userId).eq('source', 'calendar').eq('is_sample', false);

  if (!progress.started) {
   const calendars = checked(await db.from('connection_folders').select('folder_id,name').eq('connection_id', connection.id).eq('user_id', userId).order('name'));
   progress.queue = (calendars ?? []).map(calendar => ({ id: calendar.folder_id, name: calendar.name, token: null }));
   progress.window = eventWindow(new Date());
   progress.started = true;
  }
  const window = progress.window ?? eventWindow(new Date());
  const counted = (event: IndexedEvent) => { summary.events++; if (event.details.allDay) summary.allDay++; };

  const deadline = Date.now() + STEP_MS;
  while (Date.now() < deadline) {
   const task = progress.queue[0];
   if (!task) break;
   const response = await calendarRequest(db, userId, `/calendar/v3/calendars/${encodeURIComponent(task.id)}/events?${new URLSearchParams(eventListParams(window, task.token))}`, { allowMissing: true });
   // Only "not found" means the calendar is gone from the account: its events leave the index when the walk completes.
   if (response.status === 404) { summary.missing.push(task.name); progress.queue.shift(); continue; }
   const body = await response.json() as { items?: RawEvent[]; nextPageToken?: unknown };
   const events = new Map<string, IndexedEvent>();
   for (const raw of Array.isArray(body.items) ? body.items : []) {
    summary.found++;
    const read = readEvent(raw, task);
    if ('skip' in read) { if (read.skip === 'declined') summary.declined++; else summary.skipped++; continue; }
    events.set(read.event.externalId, read.event);
   }
   const ids = [...events.keys()];
   const existing = (await Promise.all(chunks(ids, LOOKUP_SIZE).map(async part => checked(await own().in('external_id', part)) ?? []))).flat();
   // Everything still in the chosen calendars is marked as seen; what is not seen leaves the index when the walk completes.
   await Promise.all(chunks(existing.map(row => row.external_id), LOOKUP_SIZE).map(async part => checked(await db.from('documents').update({ seen_sync_id: run.id }).eq('user_id', userId).eq('source', 'calendar').eq('is_sample', false).in('external_id', part))));
   const fresh: IndexedEvent[] = [], rows = [];
   for (const event of events.values()) {
    const old = existing.find(row => row.external_id === event.externalId);
    if (old?.excluded) { summary.excluded++; continue; }
    const hash = await contentHash(event.content);
    const values = { title: event.title, content: event.content, summary: event.content.slice(0, SUMMARY_LENGTH), content_hash: hash, source_modified_at: event.date, external_url: event.url, type: 'evento' as const, status: 'indexado' as const, source_version: EVENT_VERSION, event: event.details as unknown as Json, seen_sync_id: run.id };
    if (!old) { fresh.push(event); rows.push({ ...values, user_id: userId, source: 'calendar' as const, external_id: event.externalId }); continue; }
    if (old.content_hash === hash && old.source_version === EVENT_VERSION) { counted(event); continue; }
    const result = await db.from('documents').update(values).eq('id', old.id).eq('user_id', userId).eq('excluded', false).eq('is_sample', false).select('id');
    if (result.error) { summary.failed++; continue; }
    updatedDocuments += result.data?.length ?? 0; counted(event);
   }
   if (rows.length) {
    const result = await db.from('documents').upsert(rows, { onConflict: 'user_id,source,external_id', ignoreDuplicates: true }).select('id');
    if (result.error) summary.failed += rows.length;
    else { newDocuments += result.data?.length ?? 0; fresh.forEach(counted); }
   }
   const next = typeof body.nextPageToken === 'string' && body.nextPageToken ? body.nextPageToken : null;
   if (next) task.token = next; else progress.queue.shift();
  }

  const done = !progress.queue.length;
  if (done) checked(await db.rpc('finish_calendar_sync', { sync_id: run.id, sync_progress: progress as unknown as Json, new_count: newDocuments, updated_count: updatedDocuments, owner: userId }));
  else checked(await db.from('sync_runs').update({ progress: progress as unknown as NonNullable<Json>, new_documents: newDocuments, updated_documents: updatedDocuments }).eq('id', run.id).eq('user_id', userId));
  return { done, processed: summary.found, newDocuments, updatedDocuments, inaccessibleDocuments: 0, hasMore: false };
 },
};
