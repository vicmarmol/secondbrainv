import { describe, expect, it, vi } from 'vitest';
import { GARMIN_TEXT, GarminExpiredError, garminKeySchema, maskedKey, keyLast4, readAccessToken, resolveAccessToken, storeKeyWith, tokenExpiry, type StoredGarmin, type TokenResult } from './garmin';

const now = new Date('2026-12-09T18:00:00Z');
const jwt = (exp: number) => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.s`;
const hours = (n: number) => new Date(now.getTime() + n * 3_600_000).toISOString();

describe('Clave de Garmin Connect', () => {
 it('el formulario solo pide la clave, sin espacios ni saltos de línea', () => {
  expect(garminKeySchema.safeParse({ key: ' abcdefgh1234 ' }).success).toBe(true);
  expect(garminKeySchema.safeParse({ key: 'abcd efgh 1234' }).success).toBe(false);
  expect(garminKeySchema.safeParse({ key: 'corta' }).success).toBe(false);
 });
 it('usa los textos del titular', () => {
  expect(GARMIN_TEXT.instructions).toBe('Crea tu clave en Garmin Connect web → Configuración → Clave API personal → Crear clave. Te recomendamos elegir 1 año. Copia la clave en el momento: Garmin solo la muestra una vez. Garmin te enviará un email una semana antes de que caduque.');
  expect(GARMIN_TEXT.expired).toBe('Tu clave de Garmin ha caducado o ya no es válida. Crea una nueva en Garmin Connect y reemplázala aquí.');
 });
 it('solo deja ver los últimos 4 caracteres', () => {
  expect(maskedKey(keyLast4('una-clave-muy-secreta-1234'))).toBe('••••1234');
 });
});

describe('Validación al guardar', () => {
 const good: TokenResult = { ok: true, token: 't', expiresAt: hours(24) };
 it('guarda solo si Garmin acepta la clave', async () => {
  const save = vi.fn(async () => undefined);
  expect(await storeKeyWith({ requestToken: async () => good, save })).toEqual({ ok: true });
  expect(save).toHaveBeenCalledWith({ token: 't', expiresAt: hours(24) });
 });
 it('si Garmin la rechaza o no responde, da un error claro y no guarda nada', async () => {
  const save = vi.fn(async () => undefined);
  expect(await storeKeyWith({ requestToken: async () => ({ ok: false, reason: 'rejected' }), save })).toEqual({ ok: false, error: GARMIN_TEXT.rejected });
  expect(await storeKeyWith({ requestToken: async () => ({ ok: false, reason: 'unavailable' }), save })).toEqual({ ok: false, error: GARMIN_TEXT.unavailable });
  expect(save).not.toHaveBeenCalled();
 });
});

describe('Token de acceso de 24 horas', () => {
 it('lee el token tal cual o dentro de un JSON', () => {
  expect(readAccessToken(' abc.def.ghi\n')).toBe('abc.def.ghi');
  expect(readAccessToken('{"access_token":"abc"}')).toBe('abc');
  expect(readAccessToken('')).toBeNull();
  expect(readAccessToken('<html>error</html> x')).toBeNull();
 });
 it('toma la caducidad del propio token, nunca más de 24 horas', () => {
  expect(tokenExpiry(jwt(now.getTime() / 1000 + 3600), now)).toBe(hours(1));
  expect(tokenExpiry(jwt(now.getTime() / 1000 + 90 * 86400), now)).toBe(hours(24));
  expect(tokenExpiry('no-es-un-jwt', now)).toBe(hours(24));
 });
 function deps(stored: StoredGarmin | null, result: TokenResult = { ok: true, token: 'nuevo', expiresAt: hours(24) }) {
  const requestToken = vi.fn(async () => result), saveToken = vi.fn(async () => undefined), markExpired = vi.fn(async () => undefined);
  return { now, load: async () => stored, requestToken, saveToken, markExpired };
 }
 const stored = (over: Partial<StoredGarmin> = {}): StoredGarmin => ({ key: 'clave', token: 'guardado', tokenExpiresAt: hours(10), ...over });
 it('reutiliza el token guardado mientras sigue vigente', async () => {
  const d = deps(stored());
  expect(await resolveAccessToken(d)).toBe('guardado');
  expect(d.requestToken).not.toHaveBeenCalled();
 });
 it('pide uno nuevo con la misma clave cuando el guardado caduca, sin intervención del usuario', async () => {
  const d = deps(stored({ tokenExpiresAt: hours(0.05) }));
  expect(await resolveAccessToken(d)).toBe('nuevo');
  expect(d.requestToken).toHaveBeenCalledWith('clave');
  expect(d.saveToken).toHaveBeenCalledWith('nuevo', hours(24));
  expect(d.markExpired).not.toHaveBeenCalled();
 });
 it('marca la conexión como caducada solo cuando Garmin rechaza la clave', async () => {
  const refused = deps(stored({ token: null, tokenExpiresAt: null }), { ok: false, reason: 'rejected' });
  await expect(resolveAccessToken(refused)).rejects.toBeInstanceOf(GarminExpiredError);
  expect(refused.markExpired).toHaveBeenCalledOnce();
 });
 it('una caída de Garmin no marca la clave como caducada', async () => {
  const d = deps(stored({ token: null, tokenExpiresAt: null }), { ok: false, reason: 'unavailable' });
  await expect(resolveAccessToken(d)).rejects.not.toBeInstanceOf(GarminExpiredError);
  expect(d.markExpired).not.toHaveBeenCalled();
 });
});
