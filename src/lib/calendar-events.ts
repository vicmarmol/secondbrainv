import { z } from 'zod';

/** Google Calendar events: pure rules shared by the connector, the card and the Library. Nothing here calls Google. */
export const EVENT_RULES_VERSION = 2;
/** What is stored to recognise an unchanged event, together with the hash of its text. Bump to re-read every event. */
export const EVENT_VERSION = `ev${EVENT_RULES_VERSION}`;
export const EVENTS_PAGE_SIZE = 100;
export const WINDOW_MONTHS_BACK = 12;
export const WINDOW_MONTHS_AHEAD = 6;
export const TIME_ZONE = 'Europe/Madrid';
export const MAX_DESCRIPTION_CHARS = 20_000;
export const MAX_ATTENDEES = 50;

const madridDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
/** Calendar day in Spain ("2026-12-09") of an instant. */
export const madridDate = (instant: Date) => madridDay.format(instant);

/** Events are indexed from 12 months back to 6 months ahead of today (Spain's date), fixed once per run. */
export function eventWindow(now: Date): { timeMin: string; timeMax: string } {
 const [year = 0, month = 1, day = 1] = madridDate(now).split('-').map(Number);
 return {
  timeMin: new Date(Date.UTC(year, month - 1 - WINDOW_MONTHS_BACK, day)).toISOString(),
  timeMax: new Date(Date.UTC(year, month - 1 + WINDOW_MONTHS_AHEAD, day + 1)).toISOString(),
 };
}
/** One page of a calendar's events: every repetition as a single event (exceptions already applied), no deleted ones. */
export function eventListParams(window: { timeMin: string; timeMax: string }, pageToken: string | null): Record<string, string> {
 return {
  singleEvents: 'true', orderBy: 'startTime', showDeleted: 'false', timeZone: TIME_ZONE, maxResults: String(EVENTS_PAGE_SIZE),
  timeMin: window.timeMin, timeMax: window.timeMax,
  fields: 'nextPageToken,items(id,status,summary,description,location,htmlLink,eventType,transparency,recurringEventId,start(date,dateTime),end(date,dateTime),attendees(email,displayName,responseStatus,self))',
  ...(pageToken ? { pageToken } : {}),
 };
}

export const attendeeSchema = z.object({ name: z.string(), email: z.string().nullable(), response: z.enum(['aceptado', 'rechazado', 'quizás', 'pendiente']) });
/** Stored in documents.event. All-day events keep plain dates ("2026-12-09", end inclusive); timed ones keep instants. */
export const eventDetailsSchema = z.object({
 start: z.string(), end: z.string(), allDay: z.boolean(),
 calendarId: z.string(), calendar: z.string(), location: z.string().nullable(),
 attendees: z.array(attendeeSchema), attendeeCount: z.number().int().nonnegative(), recurring: z.boolean(),
 /** Google's "Ocupado" (true) or "Disponible" (false); missing on events stored before it was read. */
 busy: z.boolean().optional(),
});
export type EventDetails = z.infer<typeof eventDetailsSchema>;
export interface RawEvent {
 id?: unknown; status?: unknown; summary?: unknown; description?: unknown; location?: unknown; htmlLink?: unknown; eventType?: unknown; transparency?: unknown; recurringEventId?: unknown;
 start?: { date?: unknown; dateTime?: unknown }; end?: { date?: unknown; dateTime?: unknown };
 attendees?: { email?: unknown; displayName?: unknown; responseStatus?: unknown; self?: unknown }[];
}
export interface IndexedEvent { externalId: string; title: string; content: string; /** Document date: the start of the event. */ date: string; url: string; details: EventDetails }
/** Why an event is not indexed: cancelled, declined by the user, a "working location" marker, or unreadable. */
export type EventSkip = 'cancelled' | 'declined' | 'marker' | 'invalid';

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const responses: Record<string, EventDetails['attendees'][number]['response']> = { accepted: 'aceptado', declined: 'rechazado', tentative: 'quizás' };
const longDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const longDayMadrid = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const clock = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false });
/** A plain date is formatted as written, never moved through a time zone. */
const plainDay = (date: string) => longDay.format(new Date(`${date}T12:00:00Z`));
const dayBefore = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Google sends descriptions as HTML; keep only the readable text. */
export function plainText(html: string): string {
 return html.replace(/\u0000/g, '').replace(/<(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_DESCRIPTION_CHARS);
}
/** "Cuándo" line: all-day events as dates, timed events in Spain's time. */
export function eventWhen(details: Pick<EventDetails, 'start' | 'end' | 'allDay'>): string {
 if (details.allDay) return details.start === details.end ? `Todo el día · ${plainDay(details.start)}` : `Todo el día · del ${plainDay(details.start)} al ${plainDay(details.end)}`;
 const start = new Date(details.start), end = new Date(details.end);
 const sameDay = madridDate(start) === madridDate(end);
 const until = details.end === details.start ? '' : ` – ${sameDay ? '' : `${longDayMadrid.format(end)}, `}${clock.format(end)}`;
 return `${longDayMadrid.format(start)}, ${clock.format(start)}${until} (hora de España)`;
}
const attendeeLabel = (a: EventDetails['attendees'][number]) => a.response === 'pendiente' ? a.name : `${a.name} (${a.response})`;

/** One event as Google lists it, turned into what the index stores; or the reason it is left out. */
export function readEvent(raw: RawEvent, calendar: { id: string; name: string }): { skip: EventSkip } | { event: IndexedEvent } {
 const id = text(raw.id);
 if (!id) return { skip: 'invalid' };
 if (raw.status === 'cancelled') return { skip: 'cancelled' };
 if (raw.eventType === 'workingLocation') return { skip: 'marker' };
 if (raw.attendees?.some(a => a.self === true && a.responseStatus === 'declined')) return { skip: 'declined' };
 let start: string, end: string, date: string;
 const allDay = text(raw.start?.date);
 if (allDay) {
  if (!DATE.test(allDay)) return { skip: 'invalid' };
  // Google's end date is exclusive: an event on the 9th ends "on the 10th".
  const last = text(raw.end?.date);
  const inclusive = last && DATE.test(last) ? dayBefore(last) : allDay;
  start = allDay; end = inclusive < allDay ? allDay : inclusive;
  // Midday keeps the same calendar date wherever the document date is read.
  date = `${allDay}T12:00:00.000Z`;
 } else {
  const from = Date.parse(text(raw.start?.dateTime) ?? ''), to = Date.parse(text(raw.end?.dateTime) ?? '');
  if (!Number.isFinite(from)) return { skip: 'invalid' };
  start = new Date(from).toISOString(); end = Number.isFinite(to) && to >= from ? new Date(to).toISOString() : start; date = start;
 }
 const people = (raw.attendees ?? []).flatMap(a => {
  const email = text(a.email), name = text(a.displayName) ?? email;
  return name ? [{ name: name.slice(0, 200), email, response: responses[String(a.responseStatus)] ?? 'pendiente' as const }] : [];
 });
 const details: EventDetails = { start, end, allDay: !!allDay, calendarId: calendar.id, calendar: calendar.name, location: text(raw.location)?.slice(0, 500) ?? null, attendees: people.slice(0, MAX_ATTENDEES), attendeeCount: people.length, recurring: !!text(raw.recurringEventId), busy: raw.transparency !== 'transparent' };
 const title = (text(raw.summary) ?? 'Sin título').slice(0, 300);
 const description = plainText(text(raw.description) ?? '');
 const lines = [`Evento: ${title}`, `Cuándo: ${eventWhen(details)}`, `Calendario: ${calendar.name}`];
 // Only the unusual cases are written, so changing it in Google changes the text and the event is stored again.
 if (details.allDay && details.busy) lines.push('Disponibilidad: ocupado');
 if (!details.allDay && !details.busy) lines.push('Disponibilidad: libre');
 if (details.location) lines.push(`Lugar: ${details.location}`);
 if (details.attendees.length) lines.push(`Asistentes: ${details.attendees.map(attendeeLabel).join(', ')}${people.length > MAX_ATTENDEES ? ` y ${people.length - MAX_ATTENDEES} más` : ''}`);
 if (description) lines.push(`Descripción:\n${description}`);
 // The same event id can exist in two calendars, so the calendar is part of the identity.
 return { event: { externalId: `${calendar.id}/${id}`, title, content: lines.join('\n'), date, url: text(raw.htmlLink) ?? 'https://calendar.google.com/calendar/', details } };
}
/** Details stored with a document, or null when it is not an event. */
export function eventDetailsOf(value: unknown): EventDetails | null {
 const parsed = eventDetailsSchema.safeParse(value);
 return parsed.success ? parsed.data : null;
}
/** Date shown in the Library: the day the event starts, in Spain for timed events. */
export const eventDay = (details: EventDetails) => details.allDay ? details.start : madridDate(new Date(details.start));
const shortDay = new Intl.DateTimeFormat('es-ES', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const shortMoment = new Intl.DateTimeFormat('es-ES', { timeZone: TIME_ZONE, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
/** "Inicio" / "Fin" in the document card. */
export const eventMoment = (details: EventDetails, which: 'start' | 'end') => details.allDay ? shortDay.format(new Date(`${details[which]}T12:00:00Z`)) : shortMoment.format(new Date(details[which]));

const count = z.number().int().nonnegative().default(0);
export const calendarSummarySchema = z.object({
 /** Every event Google listed in the chosen calendars inside the window. */
 found: count,
 /** Events in the index after this run (new, updated or unchanged); `allDay` is a subset. */
 events: count, allDay: count,
 declined: count, skipped: count, excluded: count, failed: count, removed: count,
 /** Chosen calendars that no longer exist in the account. */
 missing: z.array(z.string()).default([]),
});
export type CalendarSummary = z.infer<typeof calendarSummarySchema>;
export const calendarProgressSchema = z.object({
 started: z.boolean().default(false),
 window: z.object({ timeMin: z.string(), timeMax: z.string() }).nullable().default(null),
 /** Calendars still to list; `token` continues one with more than a page of events. */
 queue: z.array(z.object({ id: z.string(), name: z.string(), token: z.string().nullable().default(null) })).default([]),
 summary: calendarSummarySchema.default({}),
});
export type CalendarProgress = z.infer<typeof calendarProgressSchema>;
export function calendarSummaryOf(progress: unknown): CalendarSummary | null {
 if (!progress || typeof progress !== 'object' || !('summary' in progress) || !('window' in progress)) return null;
 const parsed = calendarSummarySchema.safeParse((progress as { summary: unknown }).summary);
 return parsed.success ? parsed.data : null;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** Lines shown after a sync started from the card. */
export function calendarSummaryLines(s: CalendarSummary): string[] {
 const lines = [`${plural(s.events, 'evento indexado', 'eventos indexados')}${s.allDay ? ` (${s.allDay} de todo el día)` : ''}`];
 const extra: string[] = [];
 if (s.declined) extra.push(plural(s.declined, 'rechazado por ti, sin indexar', 'rechazados por ti, sin indexar'));
 if (s.excluded) extra.push(plural(s.excluded, 'excluido por ti', 'excluidos por ti'));
 if (s.failed) extra.push(plural(s.failed, 'evento no se pudo guardar', 'eventos no se pudieron guardar'));
 if (s.removed) extra.push(plural(s.removed, 'retirado del índice', 'retirados del índice'));
 if (s.missing.length) extra.push(plural(s.missing.length, 'calendario ya no está disponible', 'calendarios ya no están disponibles'));
 return extra.length ? [...lines, extra.join(' · ')] : lines;
}
