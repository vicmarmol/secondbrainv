import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { CALENDAR_AUTHORIZE_NOTICE, CALENDAR_CONNECTOR_ID, completeCalendarConnect, disconnectCalendar, getCalendarState, startCalendarConnect, type CalendarState } from '@/services/calendar';
import { calendarCountLabel } from '@/lib/calendar-calendars';
import { CalendarPicker } from '../calendar-picker';
import { authorizeSource } from './authorize';
import type { SourceIntegration } from './types';

const notYet = async (): Promise<never> => { throw new Error('La lectura de eventos de Google Calendar todavía no está disponible.'); };

/**
 * Google Calendar: what to index is chosen in our own calendar picker, opened right after authorising and from "Editar".
 * Events are not read yet (`syncReady: false`).
 */
export function useCalendarIntegration(): SourceIntegration {
 const fetchState = useServerFn(getCalendarState);
 const startConnect = useServerFn(startCalendarConnect);
 const completeConnect = useServerFn(completeCalendarConnect);
 const disconnect = useServerFn(disconnectCalendar);
 const [state, setState] = useState<CalendarState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const [pickerOpen, setPickerOpen] = useState(false);
 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Google Calendar.')); }, [reload]);
 const connected = state?.connected === true;
 const calendars = state?.calendars ?? [];
 return {
  name: 'Google Calendar', libraryParam: 'calendar', tagline: 'Tus eventos y reuniones', removedItems: 'eventos',
  loaded: state !== null, loadError, connected, canDisconnect: connected,
  account: state?.email ?? null, connectedAt: state?.connectedAt ?? null, needsReauth: state?.needsReauth === true,
  notices: [],
  indexed: {
   summary: calendars.length ? calendarCountLabel(calendars.length) : null,
   items: calendars.map(calendar => ({ id: calendar.id, label: calendar.name })),
   prompt: calendars.length ? null : { text: 'Elige qué calendarios quieres indexar', action: 'Elegir calendarios' },
  },
  selection: 'picker', syncReady: false, canSync: false,
  pendingNote: 'La lectura de tus eventos todavía no está activa.',
  progressLabel: () => '', resultLines: () => [],
  authorizeNotice: CALENDAR_AUTHORIZE_NOTICE,
  authorize: () => authorizeSource({ connectorId: CALENDAR_CONNECTOR_ID, name: 'Google Calendar' }, startConnect, result => completeConnect({ data: result })),
  editSelection() { setPickerOpen(true); },
  begin: notYet, step: notYet, disconnect, reload,
  extras: connected && <CalendarPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={calendars} onSaved={saved => {
   setState(current => current ? { ...current, calendars: saved } : current);
   toast.success(saved.length ? 'Calendarios guardados' : 'Sin calendarios seleccionados');
  }}/>,
 };
}
