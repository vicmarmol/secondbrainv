import { appUserReconnectRequired, callAsAppUser } from '@/integrations/lovable/appUserConnector';
import { getConnectionKeyForUser } from './appUserConnections.server';
import { DRIVE_ADMIN_ONLY, DRIVE_CONNECTOR_ID, DRIVE_SCOPES } from './drive';
import type { Db } from './sync/types';

export const gatewayBaseUrl = 'https://connector-gateway.lovable.dev';
export const REAUTH_MESSAGE = 'Tu acceso a Google Drive necesita renovarse. Pulsa «Reautorizar».';
export class DriveError extends Error {}
export class DriveReconnectError extends DriveError {}

/** Server-side gate for the temporary admin-only rollout; the UI flag alone is not a permission. */
export async function requireDriveAllowed(db: Db, userId: string) {
 if (!DRIVE_ADMIN_ONLY) return;
 const role = await db.rpc('has_role', { _user_id: userId, _role: 'admin' });
 if (role.error || role.data !== true) throw new DriveError('Google Drive todavía no está disponible para tu cuenta.');
}
export async function driveConfigured(userId: string) { return !!await getConnectionKeyForUser(userId, DRIVE_CONNECTOR_ID); }

/**
 * Every Drive call goes through here. Access tokens are renewed server-side behind the stored,
 * encrypted connection key; when renewal is no longer possible the connection is flagged for re-authorisation.
 */
export async function driveRequest(db: Db, userId: string, path: string, options: { allowMissing?: boolean; timeoutMs?: number; headers?: HeadersInit } = {}): Promise<Response> {
 const key = await getConnectionKeyForUser(userId, DRIVE_CONNECTOR_ID);
 if (!key) throw new DriveError('Conecta tu cuenta de Google Drive.');
 const response = await callAsAppUser({ gatewayBaseUrl, connectorId: DRIVE_CONNECTOR_ID, connectionAPIKey: key, path, requiredScopes: DRIVE_SCOPES, init: { signal: AbortSignal.timeout(options.timeoutMs ?? 20000), ...(options.headers ? { headers: options.headers } : {}) } });
 if (await appUserReconnectRequired(response)) {
  await db.from('connections').update({ needs_reauth: true, attention_message: REAUTH_MESSAGE }).eq('user_id', userId).eq('source', 'drive');
  throw new DriveReconnectError(REAUTH_MESSAGE);
 }
 // A folder the user cannot see (or that no longer exists) is an answer, not a failure, when the caller asks for it.
 if (options.allowMissing && (response.status === 404 || response.status === 403)) return response;
 if (!response.ok) {
  // Never log provider bodies: they may contain private content.
  console.error(`Drive request failed [${response.status}]`);
  throw new DriveError('Google Drive no ha respondido correctamente. Inténtalo de nuevo.');
 }
 return response;
}
export async function driveAccountEmail(db: Db, userId: string): Promise<string | null> {
 const response = await driveRequest(db, userId, '/drive/v3/about?fields=user(emailAddress)');
 const body = await response.json() as { user?: { emailAddress?: unknown } };
 return typeof body.user?.emailAddress === 'string' ? body.user.emailAddress : null;
}
