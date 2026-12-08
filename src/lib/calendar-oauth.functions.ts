import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { CALENDAR_CONNECTOR_ID, CALENDAR_SCOPES } from './calendar';

export const getCalendarState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { calendarConfigured, calendarAccountEmail, CalendarReconnectError } = await import('./calendar.server');
 const { data: row, error } = await context.supabase.from('connections').select('id,status,account_email,connected_at,needs_reauth').eq('user_id', context.userId).eq('source', 'calendar').single();
 if (error || !row) throw new Error('No se ha encontrado tu conexión de Google Calendar.');
 const connected = row.status === 'conectado' && await calendarConfigured(context.userId);
 let needsReauth = row.needs_reauth;
 // Light check that the stored permission can still be renewed; only a definite refusal flags the card.
 if (connected && !needsReauth) {
  try { await calendarAccountEmail(context.supabase, context.userId); }
  catch (e) { if (e instanceof CalendarReconnectError) needsReauth = true; }
 }
 const chosen = connected ? await context.supabase.from('connection_folders').select('folder_id,name').eq('connection_id', row.id).order('name') : null;
 return { connected, email: row.account_email, connectedAt: row.connected_at, needsReauth: connected && needsReauth, calendars: (chosen?.data ?? []).map(c => ({ id: c.folder_id, name: c.name })) };
});

export const startCalendarConnect = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { gatewayBaseUrl } = await import('./calendar.server');
 const clientAPIKey = process.env['GOOGLE_CALENDAR_APP_USER_CONNECTOR_CLIENT_API_KEY'];
 if (!clientAPIKey) throw new Error('Falta configurar las credenciales de Google Calendar en Lovable.');
 const request = getRequest();
 const url = new URL(request.url);
 // x-forwarded-host is trusted only behind the sandbox's localhost rewrite.
 const host = url.hostname === 'localhost' ? request.headers.get('x-forwarded-host') : null;
 const nonce = crypto.randomUUID();
 const { error } = await context.supabase.from('connections').update({ oauth_nonce: nonce }).eq('user_id', context.userId).eq('source', 'calendar');
 if (error) throw new Error('No se ha podido iniciar la conexión.');
 const returnUrl = new URL('/api/public/oauth/calendar/return', host ? `https://${host}` : url.origin);
 returnUrl.searchParams.set('nonce', nonce);
 const { authorizeAppUserOAuth } = await import('@/integrations/lovable/appUserConnector');
 const { authorizationUrl } = await authorizeAppUserOAuth({ gatewayBaseUrl, connectorId: CALENDAR_CONNECTOR_ID, appUserId: context.userId, clientAPIKey, returnUrl: returnUrl.toString(), credentialsConfiguration: { scopes: CALENDAR_SCOPES } });
 return { authorizationUrl };
});

export const completeCalendarConnect = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ code: z.string().min(1).max(4096), nonce: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { gatewayBaseUrl, calendarAccountEmail, CalendarReconnectError } = await import('./calendar.server');
 // Claim the one-time nonce bound to this signed-in user before redeeming the code (CSRF protection).
 const claimed = await context.supabase.from('connections').update({ oauth_nonce: null }).eq('user_id', context.userId).eq('source', 'calendar').eq('oauth_nonce', data.nonce).select('id,status,connected_at').maybeSingle();
 if (claimed.error || !claimed.data) throw new Error('La autorización ha caducado o pertenece a otra cuenta.');
 const { exchangeAppUserOAuthCode } = await import('@/integrations/lovable/appUserConnector');
 const { saveConnectionKeyForUser } = await import('./appUserConnections.server');
 const result = await exchangeAppUserOAuthCode(gatewayBaseUrl, data.code);
 if (result.connectorId !== CALENDAR_CONNECTOR_ID) throw new Error('La autorización no corresponde a Google Calendar.');
 // The previous permission is replaced only here, after Google consent finished successfully.
 await saveConnectionKeyForUser(context.userId, CALENDAR_CONNECTOR_ID, result.connectionAPIKey);
 let email: string | null = null;
 try { email = await calendarAccountEmail(context.supabase, context.userId); }
 catch (e) {
  // Google lets the user untick permissions: without all of them the connection cannot work.
  if (e instanceof CalendarReconnectError) throw new Error('Google no ha concedido todos los permisos de calendario. Vuelve a intentarlo y deja marcadas todas las casillas.');
 }
 const keepDate = claimed.data.status === 'conectado' && claimed.data.connected_at;
 const { error } = await context.supabase.from('connections').update({ status: 'conectado', needs_reauth: false, attention_message: null, account_email: email, connected_at: keepDate || new Date().toISOString() }).eq('id', claimed.data.id).eq('user_id', context.userId);
 if (error) throw new Error('No se ha podido guardar el estado de Google Calendar.');
 return { ok: true, email };
});

export const disconnectCalendar = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { gatewayBaseUrl } = await import('./calendar.server');
 const { disconnectSource } = await import('./sync/disconnect.server');
 return disconnectSource(context.supabase, context.userId, { source: 'calendar', connectorId: CALENDAR_CONNECTOR_ID, gatewayBaseUrl, name: 'Google Calendar' });
});
