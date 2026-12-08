/** Calendar selection for Google Calendar: pure rules shared by the server and the picker. No event is read here. */
export const MAX_CALENDARS = 50;
export const CALENDAR_ID_PATTERN = /^[^\s/?]{1,300}$/;
export interface CalendarItem {
 id: string; name: string;
 /** Google's colour for this calendar (#rrggbb), or null when it sends none. */
 color: string | null;
 primary: boolean;
 /** Shared without permission to write: it can be read, but events cannot be created in it. */
 readOnly: boolean;
 /** Calendars Google generates (holidays, contacts' birthdays, week numbers): offered, never ticked by default. */
 special: boolean;
 /** Only busy/free is visible, no event details. */
 busyOnly: boolean;
}
export interface CalendarChoice { id: string; name: string }
export interface RawCalendar { id?: unknown; summary?: unknown; summaryOverride?: unknown; backgroundColor?: unknown; accessRole?: unknown; primary?: unknown; deleted?: unknown }

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
const rank = (item: CalendarItem) => item.primary ? 0 : item.special ? 3 : item.readOnly ? 2 : 1;

/** Google's calendar list as the picker shows it: the user's own first, then shared read-only, then generated ones. */
export function toCalendarItems(raw: RawCalendar[]): CalendarItem[] {
 const items: CalendarItem[] = [];
 for (const entry of raw) {
  const id = text(entry.id);
  if (!id || entry.deleted === true || !CALENDAR_ID_PATTERN.test(id) || items.some(item => item.id === id)) continue;
  const color = text(entry.backgroundColor);
  items.push({
   id, name: text(entry.summaryOverride) ?? text(entry.summary) ?? id,
   color: color && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null,
   primary: entry.primary === true,
   readOnly: entry.accessRole === 'reader' || entry.accessRole === 'freeBusyReader',
   special: id.endsWith('@group.v.calendar.google.com'),
   busyOnly: entry.accessRole === 'freeBusyReader',
  });
 }
 return items.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'es'));
}
/** First time choosing: every calendar with readable events is ticked, except the generated ones (holidays, birthdays…). */
export const defaultCalendarIds = (items: CalendarItem[]) => items.filter(item => !item.special && !item.busyOnly).map(item => item.id);
export const calendarCountLabel = (count: number) => count === 1 ? '1 calendario seleccionado' : `${count} calendarios seleccionados`;
export const READ_ONLY_NOTE = 'Se puede leer, pero no crear eventos en él.';
