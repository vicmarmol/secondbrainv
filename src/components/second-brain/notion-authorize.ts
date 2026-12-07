import { authorizeSource } from './connectors/authorize';

/** Opens the Notion OAuth popup and completes the connection server-side. Shared by Conexiones and the Biblioteca help dialog. */
export function authorizeNotion(
 startConnect: () => Promise<{ authorizationUrl: string }>,
 completeConnect: (input: { data: { code: string; nonce: string; mode: 'connect' | 'reauthorize' } }) => Promise<unknown>,
 mode: 'connect' | 'reauthorize',
) {
 return authorizeSource({ connectorId: 'notion', name: 'Notion' }, startConnect, result => completeConnect({ data: { ...result, mode } }));
}
