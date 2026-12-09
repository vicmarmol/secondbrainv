import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GARMIN_TOKEN_URL } from './garmin';
import { requestGarminToken, seal, unseal } from './garmin.server';

beforeAll(() => { process.env['GARMIN_KEY_SECRET'] = 'secreto-de-prueba'; });
const now = new Date('2026-12-09T18:00:00Z');

describe('Garmin en el servidor', () => {
 it('guarda la clave cifrada y la recupera igual', () => {
  const sealed = seal('clave-personal-1234');
  expect(sealed).not.toContain('clave-personal');
  expect(sealed).not.toBe(seal('clave-personal-1234'));
  expect(unseal(sealed)).toBe('clave-personal-1234');
 });
 it('pide el token con la cabecera ApiKey al endpoint de Garmin', async () => {
  const fetcher = vi.fn(async () => new Response('aaa.bbb.ccc', { status: 200 }));
  const result = await requestGarminToken('mi-clave', now, fetcher as unknown as typeof fetch);
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe(GARMIN_TOKEN_URL);
  expect(init.method).toBe('POST');
  expect((init.headers as Record<string, string>)['Authorization']).toBe('ApiKey mi-clave');
  expect(result).toEqual({ ok: true, token: 'aaa.bbb.ccc', expiresAt: '2026-12-10T18:00:00.000Z' });
 });
 it('distingue una clave rechazada de un fallo de Garmin y no escribe la clave en los registros', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await requestGarminToken('mi-clave', now, (async () => new Response('', { status: 401 })) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'rejected' });
  expect(await requestGarminToken('mi-clave', now, (async () => new Response('', { status: 503 })) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'unavailable' });
  expect(await requestGarminToken('mi-clave', now, (async () => { throw new Error('mi-clave'); }) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'unavailable' });
  expect(JSON.stringify(log.mock.calls)).not.toContain('mi-clave');
  log.mockRestore();
 });
});
