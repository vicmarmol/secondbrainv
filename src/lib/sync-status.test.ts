import { describe, expect, it } from 'vitest';
import { syncHealth, type SyncHealthConnection } from './sync-status';
const now = Date.parse('2026-11-18T20:00:00Z');
const c = (o: Partial<SyncHealthConnection> = {}): SyncHealthConnection => ({ id: '1', name: 'Notion', lastOk: '2026-11-18T19:30:00Z', lastOkTrigger: 'automatica', running: false, failed: false, ...o });
describe('syncHealth', () => {
 it('sin conexiones activas → gris', () => expect(syncHealth([], now)).toEqual({ kind: 'none', label: 'Sin fuentes conectadas' }));
 it('última correcta hace menos de 2 horas → al día', () => expect(syncHealth([c()], now)).toEqual({ kind: 'ok', label: 'Fuentes al día' }));
 it('más de 2 horas → ámbar para revisar las fuentes', () => expect(syncHealth([c({ lastOk: '2026-11-18T17:00:00Z' })], now)).toEqual({ kind: 'stale', label: 'Revisa tus fuentes' }));
 it('sincronización en curso → azul', () => expect(syncHealth([c({ lastOk: '2026-11-18T10:00:00Z', running: true })], now)).toEqual({ kind: 'syncing', label: 'Sincronizando…' }));
 it('una fuente recién conectada sin primera sincronización → azul, no problema', () => expect(syncHealth([c({ lastOk: null, lastOkTrigger: null })], now)).toEqual({ kind: 'syncing', label: 'Sincronizando…' }));
 it('si su primera sincronización falla, sí es un problema', () => expect(syncHealth([c({ lastOk: null, failed: true, lastError: 'Fallo.' })], now).kind).toBe('attention'));
 it('error gana a todo', () => expect(syncHealth([c({ running: true }), c({ failed: true })], now)).toEqual({ kind: 'attention', label: 'Problema de conexión' }));
 it('un aviso guardado usa ámbar', () => expect(syncHealth([c({ failed: true, attention: 'Reautoriza la fuente.' })], now).kind).toBe('stale'));
 it('un error de la última ejecución gana a un aviso', () => expect(syncHealth([c({ failed: true, attention: 'Reautoriza la fuente.', lastError: 'Fallo de conexión.' })], now).kind).toBe('attention'));
});
