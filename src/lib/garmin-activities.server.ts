import { GarminError, GarminExpiredError, GARMIN_TEXT } from './garmin';
import {
 ACTIVITY_VERSION, GARMIN_ACTIVITIES_URL, GEOCODE_USER_AGENT, LIMIT_TEXT, NOMINATIM_URL, PAGE_PAUSE_MS,
 activityContent, activityDetailsOf, activityFingerprint, activityZone, autoSyncDue, cellOfActivity, garminCall, garminProgressSchema,
 listParams, readActivity, readNominatim, syncPlan, type ActivityDetails, type ActivityZone, type GarminProgress, type IndexedActivity,
} from './garmin-activities';
import { garminAccessToken, garminConfigured, markGarminExpired } from './garmin.server';
import { syncHealth } from './garmin-health.server';
import { contentHash, SUMMARY_LENGTH } from './notion';
import type { Json } from '@/integrations/supabase/types';
import type { Db, SourceConnector } from './sync/types';

/** Work time per step; the run is saved and continues in the next step or the next scheduled slice. */
const STEP_MS = 8000;
/** Activities without a zone looked at per step. */
const ZONE_BATCH = 150;
/** A geocoding turn further away than this means the shared queue is saturated: zones wait for the next sync. */
const MAX_SLOT_WAIT_MS = 30_000;
const WRITE_PARALLEL = 8;
function checked<T>(result: { data: T; error: unknown }): T {
 if (result.error) throw new Error('No se ha podido guardar la sincronización.');
 return result.data;
}
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const chunks = <T,>(items: T[], size: number) => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

/** Every read of Garmin's activity list: the saved token, one renewal on a refusal, and a stop on a limit or outage. */
export async function garminGet(db: Db, userId: string, url: string): Promise<Response> {
 return garminCall({
  token: force => garminAccessToken(db, userId, new Date(), { force }),
  // The token goes only in the header; nothing about the request is logged.
  request: token => fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) }).catch(() => { throw new GarminError(LIMIT_TEXT.down); }),
  markExpired: () => markGarminExpired(db, userId),
 });
}

type CellResult = { zones: Map<string, ActivityZone>; failed: string[]; stopped: boolean };
/**
 * Zones for ~1 km cells: the shared cache first, then OpenStreetMap Nominatim for the rest, one request per second
 * for the whole app (claim_geocode_slot) and identified by User-Agent. A cell that fails is left for the next sync.
 */
async function resolveCells(cells: string[], deadline: number): Promise<CellResult> {
 const store = await admin();
 const zones = new Map<string, ActivityZone>(), failed: string[] = [];
 for (const part of chunks(cells, 100)) {
  const { data } = await store.from('geocode_cache').select('cell,municipality,county,province,country').in('cell', part);
  for (const row of data ?? []) zones.set(row.cell, { municipality: row.municipality, county: row.county, province: row.province, country: row.country });
 }
 for (const cell of cells) {
  if (zones.has(cell)) continue;
  if (Date.now() >= deadline) break;
  const slot = await store.rpc('claim_geocode_slot');
  if (slot.error || typeof slot.data !== 'number') { failed.push(cell); continue; }
  if (slot.data > MAX_SLOT_WAIT_MS) return { zones, failed, stopped: true };
  if (slot.data > 0) await sleep(slot.data);
  const [lat = '', lon = ''] = cell.split(',');
  let response: Response;
  try { response = await fetch(`${NOMINATIM_URL}?${new URLSearchParams({ format: 'jsonv2', lat, lon, zoom: '14', addressdetails: '1', 'accept-language': 'es' })}`, { headers: { 'User-Agent': GEOCODE_USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) }); }
  catch { failed.push(cell); continue; }
  // A limit or an outage stops geocoding for this run; the activities keep an empty zone until the next sync.
  if (response.status === 429 || response.status >= 500) { console.error(`Nominatim stopped geocoding [${response.status}]`); return { zones, failed, stopped: true }; }
  const body: unknown = response.ok ? await response.json().catch(() => null) : null;
  if (!body) { failed.push(cell); continue; }
  const zone = readNominatim(body);
  zones.set(cell, zone);
  await store.from('geocode_cache').upsert({ cell, ...zone, fetched_at: new Date().toISOString() }, { onConflict: 'cell' });
 }
 return { zones, failed, stopped: false };
}

const values = (activity: IndexedActivity, details: ActivityDetails, hash: string, runId: string) => {
 const content = activityContent(details);
 return { title: activity.title, content, summary: content.slice(0, SUMMARY_LENGTH), content_hash: hash, source_modified_at: activity.date, external_url: activity.url, type: 'actividad' as const, status: 'indexado' as const, source_version: ACTIVITY_VERSION, activity: details as unknown as Json, seen_sync_id: runId };
};

/** Stores one page of Garmin's list: new activities are added, changed ones updated by activityId, nothing duplicated. */
async function storePage(db: Db, userId: string, runId: string, list: unknown[], progress: GarminProgress) {
 const page = new Map<string, IndexedActivity>();
 for (const raw of list) { const activity = readActivity(raw); if (activity) page.set(activity.externalId, activity); }
 const { summary } = progress;
 summary.fetched += page.size;
 for (const activity of page.values()) { const day = activity.details.startLocal.slice(0, 10); if (!summary.oldest || day < summary.oldest) summary.oldest = day; }
 const existing = checked(await db.from('documents').select('id,external_id,content_hash,activity').eq('user_id', userId).eq('source', 'garmin').eq('is_sample', false).in('external_id', [...page.keys()])) ?? [];
 let added = 0, updated = 0;
 const rows = [];
 const changed: { id: string; activity: IndexedActivity; details: ActivityDetails; hash: string }[] = [];
 for (const activity of page.values()) {
  const hash = await contentHash(activityFingerprint(activity.details));
  const old = existing.find(row => row.external_id === activity.externalId);
  if (!old) { rows.push({ ...values(activity, activity.details, hash, runId), user_id: userId, source: 'garmin' as const, external_id: activity.externalId }); continue; }
  if (old.content_hash === hash) continue;
  // An edited activity keeps the zone already worked out while it still starts in the same place.
  const before = activityDetailsOf(old.activity);
  const zone = before?.zone && cellOfActivity(before) === cellOfActivity(activity.details) ? before.zone : undefined;
  changed.push({ id: old.id, activity, details: zone ? { ...activity.details, zone } : activity.details, hash });
 }
 if (rows.length) added = checked(await db.from('documents').upsert(rows, { onConflict: 'user_id,source,external_id', ignoreDuplicates: true }).select('id'))?.length ?? 0;
 for (const part of chunks(changed, WRITE_PARALLEL)) {
  const results = await Promise.all(part.map(item => db.from('documents').update(values(item.activity, item.details, item.hash, runId)).eq('id', item.id).eq('user_id', userId).select('id')));
  for (const result of results) updated += checked(result)?.length ?? 0;
 }
 return { added, updated };
}

/** Gives a zone to stored activities that have a start point and no zone yet. Returns how many it wrote. */
async function assignZones(db: Db, userId: string, progress: GarminProgress, deadline: number) {
 const { summary } = progress;
 const rows = checked(await db.from('documents').select('id,activity').eq('user_id', userId).eq('source', 'garmin').eq('is_sample', false)
  .is('activity->>zone', null).not('activity->>lat', 'is', null).gt('id', progress.zoneCursor).order('id').limit(ZONE_BATCH)) ?? [];
 const pending = rows.flatMap(row => { const details = activityDetailsOf(row.activity); const cell = details && cellOfActivity(details); return details && cell ? [{ id: row.id, details, cell }] : []; });
 const skip = new Set(progress.failedCells);
 const wanted = [...new Set(pending.map(item => item.cell))].filter(cell => !skip.has(cell));
 const { zones, failed, stopped } = await resolveCells(wanted, deadline);
 for (const cell of failed) if (progress.failedCells.length < 500) progress.failedCells.push(cell);
 const tried = new Set([...zones.keys(), ...progress.failedCells]);
 // Only the leading activities whose cell was attempted are left behind; the rest are looked at again in the next step.
 const reached = pending.findIndex(item => !tried.has(item.cell));
 const handled = reached < 0 ? pending : pending.slice(0, reached);
 const writes = handled.flatMap(item => { const zone = zones.get(item.cell); return zone ? [{ id: item.id, details: { ...item.details, zone: activityZone(item.details.place, zone) } }] : []; });
 for (const part of chunks(writes, WRITE_PARALLEL)) {
  const results = await Promise.all(part.map(item => { const content = activityContent(item.details); return db.from('documents').update({ activity: item.details as unknown as Json, content, summary: content.slice(0, SUMMARY_LENGTH) }).eq('id', item.id).eq('user_id', userId).select('id'); }));
  for (const result of results) summary.zoned += checked(result)?.length ?? 0;
 }
 summary.zoneFailed += handled.length - writes.length;
 const last = reached < 0 ? rows[rows.length - 1] : handled[handled.length - 1];
 if (last) progress.zoneCursor = last.id;
 if (stopped) { summary.limits.push('OpenStreetMap ha limitado las consultas de zona; las que faltan se calcularán en la próxima sincronización.'); progress.zonesDone = true; }
 else if (reached < 0 && rows.length < ZONE_BATCH) progress.zonesDone = true;
}

/**
 * Garmin Connect on the shared engine, read-only: the first run pages through the whole history (99 at a time, newest
 * first, one second apart) until Garmin returns nothing; later runs ask only for the days since the last sync minus
 * three. Activities are upserted by activityId and never removed by a sync. Daily health data follows (garmin-health),
 * and zones are worked out afterwards.
 */
export const garminConnector: SourceConnector = {
 source: 'garmin',
 capabilities: { read: true, create: false },
 isReady: garminConfigured,
 initialProgress() { return garminProgressSchema.parse({}); },
 async autoDue({ db, connection, now }) {
  const { data } = await db.from('sync_runs').select('started_at').eq('connection_id', connection.id).eq('user_id', connection.user_id).eq('trigger', 'automatica').order('started_at', { ascending: false }).limit(1).maybeSingle();
  return autoSyncDue({ needsReauth: connection.needs_reauth === true, lastSyncedAt: connection.last_synced_at, lastAutoStartedAt: data?.started_at ?? null }, now);
 },
 describeError(error) {
  // An expired key keeps the connection (shown as «Caducada»); a limit or outage is only a notice until the next sync.
  return { message: error instanceof GarminExpiredError ? GARMIN_TEXT.expired : error instanceof GarminError ? error.message : 'La sincronización de Garmin Connect no ha podido completarse. Vuelve a intentarlo; tus actividades se conservan.', disconnect: false };
 },
 async step({ db, userId, run, connection }) {
  if (connection.needs_reauth) throw new GarminExpiredError();
  const progress = garminProgressSchema.parse(run.progress ?? {});
  const { summary } = progress;
  let newDocuments = run.new_documents, updatedDocuments = run.updated_documents;
  if (!progress.started) {
   const plan = syncPlan(connection.last_synced_at, new Date());
   summary.mode = plan.mode;
   if (plan.mode === 'reciente') { progress.startDate = plan.startDate; progress.endDate = plan.endDate; }
   progress.started = true;
  }
  const deadline = Date.now() + STEP_MS;
  while (!progress.listed && Date.now() < deadline) {
   const wait = progress.lastRequestAt + PAGE_PAUSE_MS - Date.now();
   if (wait > 0) await sleep(Math.min(wait, PAGE_PAUSE_MS));
   const response = await garminGet(db, userId, `${GARMIN_ACTIVITIES_URL}?${new URLSearchParams(listParams(progress))}`);
   progress.lastRequestAt = Date.now();
   // Past some depth Garmin refuses the offset instead of answering with an empty list: that is the end of what it gives.
   if (response.status === 400 && progress.offset > 0) { summary.limits.push(`Garmin no permite pedir más allá de las ${progress.offset} actividades más recientes.`); progress.listed = true; break; }
   if (!response.ok) { console.error(`Garmin activity list failed [${response.status}]`); throw new GarminError(LIMIT_TEXT.unexpected); }
   const body: unknown = await response.json().catch(() => null);
   if (!Array.isArray(body)) throw new GarminError(LIMIT_TEXT.unexpected);
   if (!body.length) { progress.listed = true; break; }
   summary.pages++;
   const stored = await storePage(db, userId, run.id, body, progress);
   newDocuments += stored.added; updatedDocuments += stored.updated;
   progress.offset += body.length;
  }
  if (progress.listed && !progress.health.done && Date.now() < deadline) await syncHealth(db, userId, connection, progress, deadline);
  if (progress.listed && progress.health.done && !progress.zonesDone && Date.now() < deadline) await assignZones(db, userId, progress, deadline);
  const done = progress.listed && progress.health.done && progress.zonesDone;
  if (done) checked(await db.rpc('finish_garmin_sync', { sync_id: run.id, sync_progress: progress as unknown as Json, new_count: newDocuments, updated_count: updatedDocuments, owner: userId }));
  else checked(await db.from('sync_runs').update({ progress: progress as unknown as NonNullable<Json>, new_documents: newDocuments, updated_documents: updatedDocuments }).eq('id', run.id).eq('user_id', userId));
  return { done, processed: summary.fetched, newDocuments, updatedDocuments, inaccessibleDocuments: 0, hasMore: false };
 },
};
