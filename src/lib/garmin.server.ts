import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { GARMIN_TEXT, GARMIN_TOKEN_URL, GarminExpiredError, keyLast4, readAccessToken, resolveAccessToken, storeKeyWith, tokenExpiry, type TokenResult } from './garmin';
import type { Db } from './sync/types';

// The key and its tokens are stored only as ciphertext, in a table no app role can read. Nothing here logs them.
function secret() {
 const raw = process.env['GARMIN_KEY_SECRET'];
 if (!raw) throw new Error('Falta la clave de cifrado de Garmin.');
 return createHash('sha256').update(raw).digest();
}
export function seal(value: string) {
 const iv = randomBytes(12);
 const cipher = createCipheriv('aes-256-gcm', secret(), iv);
 const ct = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
 return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}
export function unseal(value: string) {
 const buf = Buffer.from(value, 'base64');
 const cipher = createDecipheriv('aes-256-gcm', secret(), buf.subarray(0, 12));
 cipher.setAuthTag(buf.subarray(12, 28));
 return Buffer.concat([cipher.update(buf.subarray(28)), cipher.final()]).toString('utf8');
}

/** Exchanges a personal key for a 24-hour access token. Only the status code is ever logged. */
export async function requestGarminToken(key: string, now = new Date(), fetcher: typeof fetch = fetch): Promise<TokenResult> {
 let response: Response;
 try { response = await fetcher(GARMIN_TOKEN_URL, { method: 'POST', headers: { Authorization: `ApiKey ${key}` }, signal: AbortSignal.timeout(15000) }); }
 catch { console.error('Garmin token request did not complete'); return { ok: false, reason: 'unavailable' }; }
 if (response.status === 400 || response.status === 401 || response.status === 403) return { ok: false, reason: 'rejected' };
 if (!response.ok) { console.error(`Garmin token request failed [${response.status}]`); return { ok: false, reason: 'unavailable' }; }
 const token = readAccessToken(await response.text().catch(() => ''));
 if (!token) { console.error('Garmin token response had no token'); return { ok: false, reason: 'unavailable' }; }
 return { ok: true, token, expiresAt: tokenExpiry(token, now) };
}

async function admin() { return (await import('@/integrations/supabase/client.server')).supabaseAdmin; }

export async function markGarminExpired(db: Db, userId: string) {
 await db.from('connections').update({ needs_reauth: true, attention_message: GARMIN_TEXT.expired }).eq('user_id', userId).eq('source', 'garmin');
}

/** Every Garmin read will take its token from here: reused while valid, renewed with the same key when not. */
export async function garminAccessToken(db: Db, userId: string, now = new Date(), options: { force?: boolean } = {}): Promise<string> {
 const store = await admin();
 return resolveAccessToken({
  now, ...(options.force ? { force: true } : {}),
  async load() {
   const { data, error } = await store.from('garmin_credentials').select('api_key_ciphertext,access_token_ciphertext,access_token_expires_at').eq('user_id', userId).maybeSingle();
   if (error) throw new Error('No se ha podido leer tu conexión de Garmin.');
   return data ? { key: unseal(data.api_key_ciphertext), token: data.access_token_ciphertext ? unseal(data.access_token_ciphertext) : null, tokenExpiresAt: data.access_token_expires_at } : null;
  },
  requestToken: key => requestGarminToken(key, now),
  async saveToken(token, expiresAt) {
   const { error } = await store.from('garmin_credentials').update({ access_token_ciphertext: seal(token), access_token_expires_at: expiresAt, updated_at: now.toISOString() }).eq('user_id', userId);
   if (error) throw new Error('No se ha podido guardar el acceso a Garmin.');
  },
  markExpired: () => markGarminExpired(db, userId),
 });
}

/** Connects or replaces the key: validated with Garmin first; on any failure the previous key (if any) stays as it was. */
export async function saveGarminKey(db: Db, userId: string, key: string, now = new Date()) {
 const { data: row, error } = await db.from('connections').select('id,status,connected_at').eq('user_id', userId).eq('source', 'garmin').single();
 if (error || !row) throw new Error('No se ha encontrado tu conexión de Garmin Connect.');
 const store = await admin();
 return storeKeyWith({
  requestToken: () => requestGarminToken(key, now),
  async save(token) {
   const previous = await store.from('garmin_credentials').select('user_id').eq('user_id', userId).maybeSingle();
   const saved = await store.from('garmin_credentials').upsert({
    user_id: userId, api_key_ciphertext: seal(key), key_last4: keyLast4(key), key_expires_at: null,
    access_token_ciphertext: seal(token.token), access_token_expires_at: token.expiresAt, updated_at: now.toISOString(),
   }, { onConflict: 'user_id' });
   if (saved.error) throw new Error('No se ha podido guardar tu clave de Garmin.');
   const keepDate = row.status === 'conectado' && row.connected_at;
   const updated = await db.from('connections').update({ status: 'conectado', needs_reauth: false, attention_message: null, account_email: null, account_name: null, connected_at: keepDate || now.toISOString() }).eq('id', row.id).eq('user_id', userId);
   if (updated.error) {
    // A first connection that cannot be completed leaves no key behind.
    if (!previous.data) await store.from('garmin_credentials').delete().eq('user_id', userId);
    throw new Error('No se ha podido guardar el estado de Garmin Connect.');
   }
  },
 });
}

/** True when this user has a stored key (the connection can be read). */
export async function garminConfigured(userId: string) {
 const store = await admin();
 const { data } = await store.from('garmin_credentials').select('user_id').eq('user_id', userId).maybeSingle();
 return !!data;
}

/** What the card may know: the last four characters and the connection date. Never the key, its ciphertext or a token. */
export async function garminState(db: Db, userId: string, now = new Date()) {
 const { data: row, error } = await db.from('connections').select('status,connected_at,needs_reauth').eq('user_id', userId).eq('source', 'garmin').single();
 if (error || !row) throw new Error('No se ha encontrado tu conexión de Garmin Connect.');
 const store = await admin();
 const creds = await store.from('garmin_credentials').select('key_last4').eq('user_id', userId).maybeSingle();
 if (creds.error) throw new Error('No se ha podido comprobar la conexión de Garmin Connect.');
 const linked = row.status === 'conectado';
 const connected = linked && !!creds.data;
 let expired = connected && row.needs_reauth;
 if (connected && !expired && creds.data) {
  // Keeps the 24-hour token renewed and notices a key Garmin no longer accepts; an outage changes nothing.
  try { await garminAccessToken(db, userId, now); } catch (e) { if (e instanceof GarminExpiredError) expired = true; }
 }
 // What is stored, read with the user's own access: how many activities, since when, and how many still lack a zone.
 const own = () => db.from('documents').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('source', 'garmin').eq('is_sample', false);
 const [total, pending, first] = await Promise.all([
  own(), own().is('activity->>zone', null).not('activity->>lat', 'is', null),
  db.from('documents').select('activity->>startLocal').eq('user_id', userId).eq('source', 'garmin').eq('is_sample', false).order('source_modified_at').limit(1).maybeSingle(),
 ]);
 const { healthCoverage } = await import('./garmin-health.server');
 const health = await healthCoverage(db, userId).catch(() => null);
 const oldest = first.data && typeof first.data === 'object' ? (first.data as { startLocal?: string | null }).startLocal ?? null : null;
 return { connected, linked, last4: connected ? creds.data?.key_last4 ?? null : null, connectedAt: row.connected_at, expired, activities: { total: total.count ?? 0, withoutZone: pending.count ?? 0, oldest: oldest ? oldest.slice(0, 10) : null }, health };
}

/** Disconnecting erases the key and its tokens completely. */
export async function forgetGarmin(userId: string) {
 const store = await admin();
 const { error } = await store.from('garmin_credentials').delete().eq('user_id', userId);
 if (error) throw new Error('No se ha podido borrar tu clave de Garmin.');
}
