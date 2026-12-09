import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { beginGarminSync, disconnectGarmin, getGarminState, stepGarminSync, type GarminState } from '@/services/garmin';
import { GARMIN_NAME, GARMIN_TEXT, maskedKey } from '@/lib/garmin';
import { ZONE_NOTE, dayText, garminSummaryLines, garminSummaryOf, historyText } from '@/lib/garmin-activities';
import { NO_HEALTH, coverageText, healthProgressOf, healthSummaryLines } from '@/lib/garmin-health';
import { timeAgo } from '@/lib/relative-time';
import { GarminKeyDialog } from '../garmin-key-dialog';
import { AuthorizeCancelled } from './authorize';
import type { SourceIntegration, SourceIntegrationInput, SourceNotice } from './types';

const count = (n: number) => `${n} ${n === 1 ? 'actividad' : 'actividades'}`;

/**
 * Garmin Connect: the "autorizar" step is a form where the user pastes their own personal API key (no provider window).
 * There is nothing to choose: the whole activity list is read, the first time right after connecting.
 */
export function useGarminIntegration({ lastRun }: SourceIntegrationInput): SourceIntegration {
 const fetchState = useServerFn(getGarminState);
 const disconnect = useServerFn(disconnectGarmin);
 const begin = useServerFn(beginGarminSync);
 const step = useServerFn(stepGarminSync);
 const [state, setState] = useState<GarminState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const [form, setForm] = useState<'connect' | 'reauthorize' | null>(null);
 /** Settles the card's "autorizar" step when the form is saved or closed. */
 const pending = useRef<{ resolve: () => void; reject: (reason: Error) => void } | null>(null);
 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Garmin Connect.')); }, [reload]);
 const connected = state?.connected === true;
 const expired = state?.expired === true;
 const stored = state?.activities ?? { total: 0, withoutZone: 0, oldest: null };
 const summary = lastRun ? garminSummaryOf(lastRun.progress) : null;
 const history = historyText(stored.total, stored.oldest);
 const health = state?.health ?? NO_HEALTH, healthKinds = coverageText(health);
 const healthRun = lastRun ? healthProgressOf(lastRun.progress) : null;
 const notices: SourceNotice[] = [
  ...(history ? [{ id: 'history', text: `${history} ${ZONE_NOTE}` }] : []),
  ...(health.first ? [{ id: 'health', text: `Datos de salud desde el ${dayText(health.first)} · Última sincronización: ${timeAgo(health.syncedAt)}` }] : []),
  ...(healthKinds ? [{ id: 'health-kinds', text: healthKinds }] : []),
  ...(stored.withoutZone ? [{ id: 'zones', text: `${count(stored.withoutZone)} sin zona todavía; se calculará en la próxima sincronización.` }] : []),
  ...(summary?.limits ?? []).map((text, index) => ({ id: `limit-${index}`, text })),
 ];
 function settle(saved: boolean) {
  setForm(null);
  if (saved) pending.current?.resolve(); else pending.current?.reject(new AuthorizeCancelled());
  pending.current = null;
 }
 return {
  name: GARMIN_NAME, libraryParam: 'garmin', tagline: 'Tu actividad deportiva', removedItems: 'actividades', itemsLabel: 'actividades',
  loaded: state !== null, loadError, connected, canDisconnect: connected || state?.linked === true || stored.total > 0 || !!health.first,
  account: state?.last4 ? `Clave ${maskedKey(state.last4)}` : null, connectedAt: state?.connectedAt ?? null, needsReauth: expired,
  reauth: { badge: 'Caducada', action: 'Reemplazar clave', text: GARMIN_TEXT.expired, done: 'Clave de Garmin Connect reemplazada' },
  disconnectNote: GARMIN_TEXT.forgotten,
  keepOption: { label: 'Borrar también las actividades y los datos de salud guardados', keptText: `Se conservan tus ${count(stored.total)} y tus datos de salud guardados en Second Brain y el chat podrá seguir consultándolos, pero dejarán de actualizarse. Tus datos en ${GARMIN_NAME} no se tocan.` },
  disconnectKeeping: () => disconnect({ data: { keep: true } }),
  disconnectedNote: !connected && (stored.total || health.first) ? `Conservas ${count(stored.total)}${health.first ? ' y tus datos de salud' : ''} en Second Brain. Para borrarlo, pulsa «Desconectar».` : null,
  notices,
  indexed: { summary: null, items: [] },
  selection: 'none', syncReady: true, canSync: connected && !expired,
  progressLabel: progress => `${count(progress.processed)} ${progress.processed === 1 ? 'leída' : 'leídas'} de Garmin`,
  // The breakdown is saved with the run, which the card has reloaded by the time the sync ends.
  resultLines: progress => summary ? [...garminSummaryLines(summary), ...healthSummaryLines(healthRun)] : [`${progress.newDocuments} actividades nuevas · ${progress.updatedDocuments} actualizadas`],
  authorize: mode => new Promise<void>((resolve, reject) => { pending.current = { resolve, reject }; setForm(mode); }),
  editSelection() { /* nothing to choose: every activity is read */ },
  begin, step, disconnect: () => disconnect({ data: { keep: false } }), reload,
  extras: <GarminKeyDialog mode={form} onClose={() => settle(false)} onSaved={() => settle(true)}/>,
 };
}
