import { GarminError } from './garmin';
import { GarminLimitError, LIMIT_TEXT, PAGE_PAUSE_MS, type GarminProgress } from './garmin-activities';
import { HEALTH_KINDS, HEALTH_MARKER, HEALTH_READERS, NO_HEALTH, applyResult, healthDone, healthFloor, healthUrl, nextChunk, startHealth, type HealthCoverage, type HealthKind, type HealthRow } from './garmin-health';
import { garminAccessToken } from './garmin.server';
import { madridDate } from './calendar-events';
import type { ConnectionRow, Db } from './sync/types';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * One read of a health endpoint. A 401 asks for a new token once; only Garmin refusing the token request itself marks
 * the key as expired (inside garminAccessToken). Whatever else the endpoint answers is returned for the caller to judge.
 */
async function healthGet(db: Db, userId: string, url: string): Promise<Response> {
 // The token goes only in the header; nothing about the request is logged.
 const call = (token: string) => fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) }).catch(() => { throw new GarminError(LIMIT_TEXT.down); });
 let response = await call(await garminAccessToken(db, userId, new Date()));
 if (response.status === 401) response = await call(await garminAccessToken(db, userId, new Date(), { force: true }));
 return response;
}

/** Since when each kind of health data is stored for this user, and when it was last written. */
export async function healthCoverage(db: Db, userId: string): Promise<HealthCoverage> {
 const first = (column: string | null) => { const q = db.from('garmin_daily').select('day').eq('user_id', userId); return (column ? q.not(column, 'is', null) : q).order('day').limit(1).maybeSingle(); };
 const columns = HEALTH_KINDS.flatMap(kind => HEALTH_MARKER[kind].map(column => ({ kind, column })));
 const [any, latest, ...perColumn] = await Promise.all([
  first(null), db.from('garmin_daily').select('updated_at').eq('user_id', userId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
  ...columns.map(item => first(item.column)),
 ]);
 if (!any.data) return NO_HEALTH;
 const kinds = { ...NO_HEALTH.kinds };
 columns.forEach(({ kind }, index) => { const day = perColumn[index]?.data?.day ?? null; if (day && (!kinds[kind] || day < kinds[kind]!)) kinds[kind] = day; });
 return { first: any.data.day, syncedAt: latest.data?.updated_at ?? null, kinds };
}

/**
 * Daily health data inside the Garmin sync: the first time, each kind is walked back in 30-day stretches to the oldest
 * stored activity, at least three years (stopping after 90 days without data); afterwards only the last days are refreshed. One second between requests.
 * A 429 or 5xx stops the run until the next sync; 204, 403 and 404 simply leave that data out.
 */
export async function syncHealth(db: Db, userId: string, connection: ConnectionRow, progress: GarminProgress, deadline: number) {
 const health = progress.health;
 if (!health.mode) {
  // The activity list of this same run is already stored, so a first sync knows its oldest activity here.
  const { data: first } = await db.from('documents').select('activity->>startLocal').eq('user_id', userId).eq('source', 'garmin').eq('is_sample', false).order('source_modified_at').limit(1).maybeSingle();
  const startLocal = first && typeof first === 'object' ? (first as { startLocal?: string | null }).startLocal : null;
  const today = madridDate(new Date()), floor = healthFloor(today, typeof startLocal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(startLocal) ? startLocal.slice(0, 10) : null);
  // Done only when a completed history reached at least this far back: one that ended at a nearer floor is continued.
  const { data: earlier } = await db.from('sync_runs').select('id').eq('connection_id', connection.id).eq('user_id', userId).eq('status', 'completada').eq('progress->health->>mode', 'historico').lte('progress->health->>floor', floor).limit(1);
  const stored = await healthCoverage(db, userId);
  startHealth(health, { backfilled: !!earlier?.length, today, floor, stored: stored.kinds });
 }
 for (const kind of HEALTH_KINDS) {
  for (let chunk = nextChunk(health, kind); chunk && Date.now() < deadline; chunk = nextChunk(health, kind)) {
   const wait = progress.lastRequestAt + PAGE_PAUSE_MS - Date.now();
   if (wait > 0) await sleep(Math.min(wait, PAGE_PAUSE_MS));
   const response = await healthGet(db, userId, healthUrl(kind, chunk.from, chunk.to));
   progress.lastRequestAt = Date.now();
   if (response.status === 429 || response.status >= 500) throw new GarminLimitError(response.status);
   const found = response.status === 200 ? HEALTH_READERS[kind](await response.json().catch(() => null)) : [];
   if (found.length) await store(db, userId, kind, found);
   if (response.status !== 200 && response.status !== 204) console.error(`Garmin health ${kind} answered [${response.status}]`);
   applyResult(health, kind, chunk, response.status, found);
  }
 }
 health.done = healthDone(health);
}
async function store(db: Db, userId: string, _kind: HealthKind, found: HealthRow[]) {
 const stamp = new Date().toISOString();
 // Only this kind's own columns are written, so the other data of the same day stays as it was.
 const { error } = await db.from('garmin_daily').upsert(found.map(row => ({ ...row, user_id: userId, updated_at: stamp })) as never, { onConflict: 'user_id,day' });
 if (error) throw new Error('No se ha podido guardar la sincronización.');
}
