import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { disconnectGarmin, getGarminState, type GarminState } from '@/services/garmin';
import { GARMIN_NAME, GARMIN_TEXT, expiryLine, expiryWarning, keyStatus, maskedKey } from '@/lib/garmin';
import { GarminKeyDialog } from '../garmin-key-dialog';
import { AuthorizeCancelled } from './authorize';
import type { SourceIntegration, SourceNotice } from './types';

/**
 * Garmin Connect: the "autorizar" step is a form where the user pastes their own personal API key (no provider window).
 * Only the connection exists so far: nothing is read or synced.
 */
export function useGarminIntegration(): SourceIntegration {
 const fetchState = useServerFn(getGarminState);
 const disconnect = useServerFn(disconnectGarmin);
 const [state, setState] = useState<GarminState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const [form, setForm] = useState<'connect' | 'reauthorize' | null>(null);
 /** Settles the card's "autorizar" step when the form is saved or closed. */
 const pending = useRef<{ resolve: () => void; reject: (reason: Error) => void } | null>(null);
 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Garmin Connect.')); }, [reload]);
 const connected = state?.connected === true;
 const expired = state?.expired === true;
 const expiresAt = state?.keyExpiresAt ?? null;
 const notices: SourceNotice[] = !expiresAt || expired ? []
  : keyStatus(expiresAt, new Date()) === 'soon' ? [{ id: 'expiry', text: expiryWarning(expiresAt), tone: 'warning' }]
  : [{ id: 'expiry', text: expiryLine(expiresAt) }];
 function settle(saved: boolean) {
  setForm(null);
  if (saved) pending.current?.resolve(); else pending.current?.reject(new AuthorizeCancelled());
  pending.current = null;
 }
 return {
  name: GARMIN_NAME, libraryParam: 'garmin', tagline: 'Tu actividad deportiva', removedItems: 'actividades', itemsLabel: 'actividades',
  loaded: state !== null, loadError, connected, canDisconnect: connected || state?.linked === true,
  account: state?.last4 ? `Clave ${maskedKey(state.last4)}` : null, connectedAt: state?.connectedAt ?? null, needsReauth: expired,
  reauth: { badge: 'Caducada', action: 'Reemplazar clave', text: GARMIN_TEXT.expired, done: 'Clave de Garmin Connect reemplazada' },
  disconnectNote: GARMIN_TEXT.forgotten,
  notices,
  indexed: { summary: null, items: [] },
  selection: 'none', canSync: false, pendingNote: expired ? null : GARMIN_TEXT.pending,
  progressLabel: () => '', resultLines: () => [],
  authorize: mode => new Promise<void>((resolve, reject) => { pending.current = { resolve, reject }; setForm(mode); }),
  editSelection() { /* nothing to choose yet */ },
  begin: async () => { throw new Error('La lectura de Garmin Connect todavía no está activa.'); },
  step: async () => { throw new Error('La lectura de Garmin Connect todavía no está activa.'); },
  disconnect, reload,
  extras: <GarminKeyDialog mode={form} onClose={() => settle(false)} onSaved={() => settle(true)}/>,
 };
}
