import { z } from 'zod';

/** Garmin Connect Personal API: each user pastes their own read-only key; there is no OAuth and no refresh token. */
export const GARMIN_TOKEN_URL = 'https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token';
export const GARMIN_NAME = 'Garmin Connect';

/** The same expiry choices Garmin offers when the key is created. */
export const GARMIN_VALIDITY = [
 { days: 30, label: '30 días' },
 { days: 90, label: '90 días' },
 { days: 180, label: '180 días' },
 { days: 365, label: '1 año' },
] as const;
export const DEFAULT_VALIDITY_DAYS = 365;
/** The card warns this many days before the key expires. */
export const WARN_DAYS = 7;
/** Garmin's access token lasts 24 hours; a new one is requested this long before it runs out. */
export const TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const TOKEN_MARGIN_MS = 5 * 60 * 1000;

export const GARMIN_TEXT = {
 instructions: 'Crea tu clave en Garmin Connect web → Configuración → Clave API personal → Crear clave. Te recomendamos elegir 1 año. Copia la clave en el momento: Garmin solo la muestra una vez.',
 responsibility: 'Tu clave es personal. La usas bajo tu responsabilidad según los términos de la API personal de Garmin. Second Brain solo la usa para leer tus actividades.',
 pending: 'Conexión lista. La lectura de tus actividades todavía no está activa.',
 rejected: 'Garmin no reconoce esta clave. Comprueba que la has copiado entera y que no ha caducado.',
 unavailable: 'No se ha podido comprobar la clave con Garmin. No se ha guardado nada; inténtalo de nuevo en unos minutos.',
 expired: 'Tu clave de Garmin ha caducado o ha dejado de funcionar. Crea una nueva en Garmin Connect y reemplázala aquí. Lo que ya está guardado se mantiene.',
 forgotten: 'También se borran de Second Brain tu clave de Garmin y sus tokens.',
};

export const garminKeySchema = z.object({
 key: z.string().trim().min(8, 'Pega tu clave API personal completa.').max(2048, 'Esa clave es demasiado larga.').regex(/^[\x21-\x7e]+$/, 'La clave no puede llevar espacios ni saltos de línea.'),
 days: z.number().refine(days => GARMIN_VALIDITY.some(option => option.days === days), 'Elige cuándo caduca tu clave.'),
});
export type GarminKeyInput = z.infer<typeof garminKeySchema>;

/** When the key expires: the day it is connected (or replaced) plus the validity the user chose in Garmin. */
export function keyExpiry(from: Date, days: number) { return new Date(from.getTime() + days * 86_400_000).toISOString(); }
/** The only part of the key that ever leaves the server. */
export function keyLast4(key: string) { return key.slice(-4); }
export function maskedKey(last4: string) { return `••••${last4}`; }
/** "9 de diciembre de 2027", in Madrid time. */
export function longDate(iso: string) { return new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)); }

export type KeyStatus = 'ok' | 'soon' | 'expired';
export function keyStatus(expiresAt: string, now: Date): KeyStatus {
 const left = Date.parse(expiresAt) - now.getTime();
 return left <= 0 ? 'expired' : left <= WARN_DAYS * 86_400_000 ? 'soon' : 'ok';
}
export function expiryWarning(expiresAt: string) { return `Tu clave de Garmin caduca el ${longDate(expiresAt)}. Crea una nueva en Garmin Connect y reemplázala aquí.`; }
export function expiryLine(expiresAt: string) { return `Tu clave caduca el ${longDate(expiresAt)}`; }

/** Garmin answers with the bare token (a JWT); a JSON wrapper is accepted too in case that changes. */
export function readAccessToken(body: string): string | null {
 const text = body.trim();
 if (!text) return null;
 if (text.startsWith('{')) {
  try {
   const parsed = JSON.parse(text) as Record<string, unknown>;
   const value = parsed['access_token'] ?? parsed['accessToken'] ?? parsed['token'];
   return typeof value === 'string' && value.trim() ? value.trim() : null;
  } catch { return null; }
 }
 const bare = text.replace(/^"|"$/g, '');
 return /^[\x21-\x7e]+$/.test(bare) ? bare : null;
}
/** Expiry of an access token: its own `exp` when it is a readable JWT, never later than 24 hours from now. */
export function tokenExpiry(token: string, now: Date): string {
 const limit = now.getTime() + TOKEN_LIFETIME_MS;
 let exp = limit;
 try {
  const payload = token.split('.')[1];
  if (payload) {
   const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
   if (typeof claims.exp === 'number' && claims.exp * 1000 > now.getTime()) exp = Math.min(claims.exp * 1000, limit);
  }
 } catch { /* not a JWT: 24 hours, as Garmin documents */ }
 return new Date(exp).toISOString();
}
export function tokenFresh(expiresAt: string | null, now: Date) { return !!expiresAt && Date.parse(expiresAt) - now.getTime() > TOKEN_MARGIN_MS; }

export class GarminError extends Error {}
/** The key ran out or Garmin refuses it: the connection is "Caducada" until the user replaces the key. */
export class GarminExpiredError extends GarminError { constructor() { super(GARMIN_TEXT.expired); } }

export type TokenResult = { ok: true; token: string; expiresAt: string } | { ok: false; reason: 'rejected' | 'unavailable' };

/** A key is stored only after Garmin accepted it; a refusal or an unreachable Garmin saves nothing. */
export async function storeKeyWith(deps: { requestToken(): Promise<TokenResult>; save(token: { token: string; expiresAt: string }): Promise<void> }): Promise<{ ok: true } | { ok: false; error: string }> {
 const result = await deps.requestToken();
 if (!result.ok) return { ok: false, error: result.reason === 'rejected' ? GARMIN_TEXT.rejected : GARMIN_TEXT.unavailable };
 await deps.save({ token: result.token, expiresAt: result.expiresAt });
 return { ok: true };
}

export interface StoredGarmin { key: string; keyExpiresAt: string; token: string | null; tokenExpiresAt: string | null }
/**
 * The access token for a Garmin call: the saved one while it is still good, otherwise a new one requested with the
 * same key, with no action from the user. Only a key past its date or a definite refusal from Garmin marks the
 * connection as expired; a Garmin outage does not.
 */
export async function resolveAccessToken(deps: {
 now: Date;
 load(): Promise<StoredGarmin | null>;
 requestToken(key: string): Promise<TokenResult>;
 saveToken(token: string, expiresAt: string): Promise<void>;
 markExpired(): Promise<void>;
}): Promise<string> {
 const stored = await deps.load();
 if (!stored) throw new GarminError('Conecta tu clave de Garmin Connect.');
 if (keyStatus(stored.keyExpiresAt, deps.now) === 'expired') { await deps.markExpired(); throw new GarminExpiredError(); }
 if (stored.token && tokenFresh(stored.tokenExpiresAt, deps.now)) return stored.token;
 const result = await deps.requestToken(stored.key);
 if (!result.ok) {
  if (result.reason === 'rejected') { await deps.markExpired(); throw new GarminExpiredError(); }
  throw new GarminError('Garmin no ha respondido correctamente. Inténtalo de nuevo.');
 }
 await deps.saveToken(result.token, result.expiresAt);
 return result.token;
}
