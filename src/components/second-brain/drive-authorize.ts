import { authorizeSource } from './connectors/authorize';

/** Opens the Google consent popup and completes the Drive connection server-side. Used for both connect and reauthorize. */
export function authorizeDrive(
 startConnect: () => Promise<{ authorizationUrl: string }>,
 completeConnect: (input: { data: { code: string; nonce: string } }) => Promise<unknown>,
) {
 return authorizeSource({ connectorId: 'google_drive', name: 'Google Drive' }, startConnect, result => completeConnect({ data: result }));
}
