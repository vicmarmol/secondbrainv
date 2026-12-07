export type SyncHealthKind = 'ok' | 'syncing' | 'stale' | 'attention' | 'none';
export interface SyncHealthConnection { id: string; name: string; lastOk: string | null; lastOkTrigger: 'manual' | 'automatica' | null; running: boolean; failed: boolean; attention?: string | null; lastError?: string | null }
export interface SyncHealth { kind: SyncHealthKind; label: string }

export const STALE_MS = 2 * 60 * 60 * 1000;

/** Una fuente conectada que aún no ha completado su primera sincronización está poniéndose al día, no es un problema. */
export const firstSyncPending = (c: SyncHealthConnection) => !c.lastOk && !c.failed && !c.attention && !c.lastError;
/** Estado del indicador de cabecera. Prioridad: error > aviso > sincronizando > sin sincronizar > al día. */
export function syncHealth(conns: SyncHealthConnection[], now = Date.now()): SyncHealth {
 if (!conns.length) return { kind: 'none', label: 'Sin fuentes conectadas' };
 if (conns.some(c => c.lastError || (c.failed && !c.attention))) return { kind: 'attention', label: 'Problema de conexión' };
 if (conns.some(c => c.attention)) return { kind: 'stale', label: 'Revisa tus fuentes' };
 if (conns.some(c => c.running || firstSyncPending(c))) return { kind: 'syncing', label: 'Sincronizando…' };
 const stale = conns.filter(c => !c.lastOk || now - Date.parse(c.lastOk) > STALE_MS);
 if (stale.length) return { kind: 'stale', label: 'Revisa tus fuentes' };
 return { kind: 'ok', label: 'Fuentes al día' };
}
