import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { CALENDAR_AUTHORIZE_NOTICE, CALENDAR_CONNECTOR_ID, beginCalendarSync, stepCalendarSync, completeCalendarConnect, disconnectCalendar, getCalendarState, startCalendarConnect, type CalendarState } from '@/services/calendar';
import { calendarCountLabel } from '@/lib/calendar-calendars';
import { calendarSummaryLines, calendarSummaryOf } from '@/lib/calendar-events';
import { CalendarPicker } from '../calendar-picker';
import { authorizeSource } from './authorize';
import type { SourceIntegration, SourceIntegrationInput } from './types';

/**
 * Google Calendar: what to index is chosen in our own calendar picker, opened right after authorising and from "Editar".
 * Saving the selection starts a sync, also when it is emptied, so events of calendars no longer chosen leave the index.
 */
export function useCalendarIntegration({ lastRun, onSelectionSaved }: SourceIntegrationInput): SourceIntegration {
 const begin = useServerFn(beginCalendarSync);
 const step = useServerFn(stepCalendarSync);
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
 const summary = lastRun ? calendarSummaryOf(lastRun.progress) : null;
 return {
  name: 'Google Calendar', libraryParam: 'calendar', tagline: 'Tus eventos y reuniones', removedItems: 'eventos', itemsLabel: 'eventos',
  loaded: state !== null, loadError, connected, canDisconnect: connected,
  account: state?.email ?? null, connectedAt: state?.connectedAt ?? null, needsReauth: state?.needsReauth === true,
  notices: [],
  indexed: {
   summary: calendars.length ? calendarCountLabel(calendars.length) : null,
   items: calendars.map(calendar => ({ id: calendar.id, label: calendar.name })),
   prompt: calendars.length ? null : { text: 'Elige qué calendarios quieres indexar', action: 'Elegir calendarios' },
  },
  // The chat does not read events yet (step 4 of the plan).
  selection: 'picker', canSync: calendars.length > 0, askReady: false,
  progressLabel: progress => `${progress.processed} ${progress.processed === 1 ? 'evento revisado' : 'eventos revisados'}`,
  // The breakdown is saved with the run, which the card has reloaded by the time the sync ends.
  resultLines: progress => summary ? calendarSummaryLines(summary) : [`${progress.newDocuments} eventos nuevos · ${progress.updatedDocuments} actualizados`],
  authorizeNotice: CALENDAR_AUTHORIZE_NOTICE,
  authorize: () => authorizeSource({ connectorId: CALENDAR_CONNECTOR_ID, name: 'Google Calendar' }, startConnect, result => completeConnect({ data: result })),
  editSelection() { setPickerOpen(true); },
  begin, step, disconnect, reload,
  extras: connected && <CalendarPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={calendars} onSaved={saved => {
   setState(current => current ? { ...current, calendars: saved } : current);
   toast.success(saved.length ? 'Calendarios guardados. Sincronizando…' : 'Sin calendarios seleccionados');
   onSelectionSaved();
  }}/>,
 };
}
