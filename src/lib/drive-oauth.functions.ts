import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { DRIVE_CONNECTOR_ID, DRIVE_SCOPES } from './drive';

export const getDriveState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { driveConfigured, driveAccountEmail, DriveReconnectError } = await import('./drive.server');
 const { data: row, error } = await context.supabase.from('connections').select('id,status,account_email,connected_at,needs_reauth').eq('user_id', context.userId).eq('source', 'drive').single();
 if (error || !row) throw new Error('No se ha encontrado tu conexión de Google Drive.');
 const connected = row.status === 'conectado' && await driveConfigured(context.userId);
 let needsReauth = row.needs_reauth;
 // Light check that the stored permission can still be renewed; only a definite refusal flags the card.
 if (connected && !needsReauth) {
  try { await driveAccountEmail(context.supabase, context.userId); }
  catch (e) { if (e instanceof DriveReconnectError) needsReauth = true; }
 }
 const chosen = connected ? await context.supabase.from('connection_folders').select('folder_id,name,path').eq('connection_id', row.id).order('path') : null;
 return { connected, email: row.account_email, connectedAt: row.connected_at, needsReauth: connected && needsReauth, folders: (chosen?.data ?? []).map(f => ({ id: f.folder_id, name: f.name, path: f.path })) };
});

export const startDriveConnect = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { requireDriveAllowed, gatewayBaseUrl } = await import('./drive.server'); await requireDriveAllowed(context.supabase, context.userId);
 const clientAPIKey = process.env['GOOGLE_DRIVE_APP_USER_CONNECTOR_CLIENT_API_KEY'];
 if (!clientAPIKey) throw new Error('Falta configurar las credenciales de Google Drive en Lovable.');
 const request = getRequest();
 const url = new URL(request.url);
 // x-forwarded-host is trusted only behind the sandbox's localhost rewrite.
 const host = url.hostname === 'localhost' ? request.headers.get('x-forwarded-host') : null;
 const nonce = crypto.randomUUID();
 const { error } = await context.supabase.from('connections').update({ oauth_nonce: nonce }).eq('user_id', context.userId).eq('source', 'drive');
 if (error) throw new Error('No se ha podido iniciar la conexión.');
 const returnUrl = new URL('/api/public/oauth/drive/return', host ? `https://${host}` : url.origin);
 returnUrl.searchParams.set('nonce', nonce);
 const { authorizeAppUserOAuth } = await import('@/integrations/lovable/appUserConnector');
 const { authorizationUrl } = await authorizeAppUserOAuth({ gatewayBaseUrl, connectorId: DRIVE_CONNECTOR_ID, appUserId: context.userId, clientAPIKey, returnUrl: returnUrl.toString(), credentialsConfiguration: { scopes: DRIVE_SCOPES } });
 return { authorizationUrl };
});

export const completeDriveConnect = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(z.object({ code: z.string().min(1).max(4096), nonce: z.string().uuid() })).handler(async ({ context, data }) => {
 const { requireAppAccess } = await import('./billing.server'); await requireAppAccess(context.supabase);
 const { requireDriveAllowed, gatewayBaseUrl, driveAccountEmail } = await import('./drive.server'); await requireDriveAllowed(context.supabase, context.userId);
 // Claim the one-time nonce bound to this signed-in user before redeeming the code (CSRF protection).
 const claimed = await context.supabase.from('connections').update({ oauth_nonce: null }).eq('user_id', context.userId).eq('source', 'drive').eq('oauth_nonce', data.nonce).select('id,status,connected_at').maybeSingle();
 if (claimed.error || !claimed.data) throw new Error('La autorización ha caducado o pertenece a otra cuenta.');
 const { exchangeAppUserOAuthCode } = await import('@/integrations/lovable/appUserConnector');
 const { saveConnectionKeyForUser } = await import('./appUserConnections.server');
 const result = await exchangeAppUserOAuthCode(gatewayBaseUrl, data.code);
 if (result.connectorId !== DRIVE_CONNECTOR_ID) throw new Error('La autorización no corresponde a Google Drive.');
 // The previous permission is replaced only here, after Google consent finished successfully.
 await saveConnectionKeyForUser(context.userId, DRIVE_CONNECTOR_ID, result.connectionAPIKey);
 const email = await driveAccountEmail(context.supabase, context.userId).catch(() => null);
 const keepDate = claimed.data.status === 'conectado' && claimed.data.connected_at;
 const { error } = await context.supabase.from('connections').update({ status: 'conectado', needs_reauth: false, attention_message: null, account_email: email, connected_at: keepDate || new Date().toISOString() }).eq('id', claimed.data.id).eq('user_id', context.userId);
 if (error) throw new Error('No se ha podido guardar el estado de Google Drive.');
 return { ok: true, email };
});

export const disconnectDrive = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
 const { gatewayBaseUrl } = await import('./drive.server');
 const { disconnectSource } = await import('./sync/disconnect.server');
 return disconnectSource(context.supabase, context.userId, { source: 'drive', connectorId: DRIVE_CONNECTOR_ID, gatewayBaseUrl, name: 'Google Drive' });
});
