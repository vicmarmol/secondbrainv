import { appUserReconnectRequired, callAsAppUser } from '@/integrations/lovable/appUserConnector';
import { getConnectionKeyForUser } from './appUserConnections.server';
import { CALENDAR_CONNECTOR_ID, CALENDAR_SCOPES, calendarCallAllowed } from './calendar';
import { toCalendarItems, type CalendarItem, type RawCalendar } from './calendar-calendars';
import type { Db } from './sync/types';

export const gatewayBaseUrl = 'https://connector-gateway.lovable.dev';
export const REAUTH_MESSAGE = 'Tu acceso a Google Calendar necesita renovarse. Pulsa «Reautorizar».';
export class CalendarError extends Error {}
export class CalendarReconnectError extends CalendarError {}

export async function calendarConfigured(userId: string) { return !!await getConnectionKeyForUser(userId, CALENDAR_CONNECTOR_ID); }

/**
 * Every Google Calendar call goes through here: it refuses anything that is not a read or the creation of an event,
 * and when Google no longer renews the user's permission (revoked or expired) it flags the connection for re-authorisation.
 */
export async function calendarRequest(db: Db, userId: string, path: string, options: { method?: 'GET' | 'POST'; body?: unknown; allowMissing?: boolean } = {}): Promise<Response> {
 const method = options.method ?? 'GET';
 if (!calendarCallAllowed(method, path)) throw new CalendarError('Second Brain solo puede leer y crear eventos en Google Calendar.');
 const key = await getConnectionKeyForUser(userId, CALENDAR_CONNECTOR_ID);
 if (!key) throw new CalendarError('Conecta tu cuenta de Google Calendar.');
 const init: RequestInit = { method, signal: AbortSignal.timeout(20000), ...(options.body === undefined ? {} : { body: JSON.stringify(options.body), headers: { 'Content-Type': 'application/json' } }) };
 const response = await callAsAppUser({ gatewayBaseUrl, connectorId: CALENDAR_CONNECTOR_ID, connectionAPIKey: key, path, requiredScopes: CALENDAR_SCOPES, init });
 if (await appUserReconnectRequired(response)) {
  await db.from('connections').update({ needs_reauth: true, attention_message: REAUTH_MESSAGE }).eq('user_id', userId).eq('source', 'calendar');
  throw new CalendarReconnectError(REAUTH_MESSAGE);
 }
 // A calendar that no longer exists is an answer, not a failure, for callers that ask for it.
 if (options.allowMissing && response.status === 404) return response;
 if (!response.ok) {
  // Never log provider bodies: they may contain private content.
  console.error(`Calendar request failed [${response.status}]`);
  throw new CalendarError('Google Calendar no ha respondido correctamente. Inténtalo de nuevo.');
 }
 return response;
}
/** The connected account is the owner of the primary calendar, whose id is its email. Reads the calendar list only, never events. */
export async function calendarAccountEmail(db: Db, userId: string): Promise<string | null> {
 const response = await calendarRequest(db, userId, '/calendar/v3/users/me/calendarList?minAccessRole=owner&maxResults=250&fields=items(id,primary)');
 const body = await response.json() as { items?: { id?: unknown; primary?: unknown }[] };
 const primary = body.items?.find(item => item.primary === true);
 return typeof primary?.id === 'string' ? primary.id : null;
}
/** Every calendar of the connected account (own, shared and generated ones such as holidays). Never reads events. */
export async function calendarList(db: Db, userId: string): Promise<CalendarItem[]> {
 const raw: RawCalendar[] = [];
 let pageToken: string | null = null;
 for (let page = 0; page < 5; page++) {
  const params = new URLSearchParams({ maxResults: '250', fields: 'nextPageToken,items(id,summary,summaryOverride,backgroundColor,accessRole,primary,deleted)' });
  if (pageToken) params.set('pageToken', pageToken);
  const response = await calendarRequest(db, userId, `/calendar/v3/users/me/calendarList?${params}`);
  const body = await response.json() as { nextPageToken?: unknown; items?: RawCalendar[] };
  if (Array.isArray(body.items)) raw.push(...body.items);
  pageToken = typeof body.nextPageToken === 'string' ? body.nextPageToken : null;
  if (!pageToken) break;
 }
 return toCalendarItems(raw);
}
