import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { CALENDAR_AUTHORIZE_NOTICE, CALENDAR_CONNECTOR_ID, completeCalendarConnect, disconnectCalendar, getCalendarState, startCalendarConnect, type CalendarState } from '@/services/calendar';
import { authorizeSource } from './authorize';
import type { SourceIntegration } from './types';

const notYet = async (): Promise<never> => { throw new Error('La lectura de eventos de Google Calendar todavía no está disponible.'); };

/** Google Calendar: connection only for now (`selection: 'none'`); choosing calendars and reading events come in later steps. */
export function useCalendarIntegration(): SourceIntegration {
 const fetchState = useServerFn(getCalendarState);
 const startConnect = useServerFn(startCalendarConnect);
 const completeConnect = useServerFn(completeCalendarConnect);
 const disconnect = useServerFn(disconnectCalendar);
 const [state, setState] = useState<CalendarState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Google Calendar.')); }, [reload]);
 const connected = state?.connected === true;
 return {
  name: 'Google Calendar', libraryParam: 'calendar', tagline: 'Tus eventos y reuniones', removedItems: 'eventos',
  loaded: state !== null, loadError, connected, canDisconnect: connected,
  account: state?.email ?? null, connectedAt: state?.connectedAt ?? null, needsReauth: state?.needsReauth === true,
  notices: [], indexed: { summary: null, items: [] },
  selection: 'none', canSync: false,
  pendingNote: 'Conexión lista. La lectura de tus eventos todavía no está activa.',
  progressLabel: () => '', resultLines: () => [],
  authorizeNotice: CALENDAR_AUTHORIZE_NOTICE,
  authorize: () => authorizeSource({ connectorId: CALENDAR_CONNECTOR_ID, name: 'Google Calendar' }, startConnect, result => completeConnect({ data: result })),
  editSelection() { /* nothing to choose yet */ },
  begin: notYet, step: notYet, disconnect, reload,
 };
}
