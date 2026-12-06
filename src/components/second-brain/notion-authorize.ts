/** Opens the Notion OAuth popup and completes the connection server-side. Shared by Conexiones and the Biblioteca help dialog. */
export async function authorizeNotion(
 startConnect: () => Promise<{ authorizationUrl: string }>,
 completeConnect: (input: { data: { code: string; nonce: string; mode: 'connect' | 'reauthorize' } }) => Promise<unknown>,
 mode: 'connect' | 'reauthorize',
) {
 const popup = window.open('', 'notion-oauth', 'width=600,height=720');
 if (!popup) throw new Error('Permite las ventanas emergentes para conectar Notion.');
 try {
  const { authorizationUrl } = await startConnect();
  const completion = new Promise<{ code: string; nonce: string }>((resolve, reject) => {
   const cleanup = () => { window.removeEventListener('message', listener); window.clearInterval(poll); window.clearTimeout(timeout); };
   const listener = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== popup || event.data?.connectorId !== 'notion') return;
    if (event.data?.type !== 'appUserConnectorOAuthComplete' && event.data?.type !== 'appUserConnectorOAuthFailed') return;
    cleanup();
    if (event.data.type === 'appUserConnectorOAuthComplete' && typeof event.data.code === 'string' && typeof event.data.nonce === 'string') resolve({ code: event.data.code, nonce: event.data.nonce });
    else reject(new Error('No se ha completado la autorización de Notion.'));
   };
   const poll = window.setInterval(() => { if (popup.closed) { cleanup(); reject(new Error('Has cerrado la autorización de Notion.')); } }, 500);
   const timeout = window.setTimeout(() => { cleanup(); reject(new Error('La autorización ha caducado. Vuelve a intentarlo.')); }, 10 * 60 * 1000);
   window.addEventListener('message', listener);
  });
  popup.location.href = authorizationUrl;
  await completeConnect({ data: { ...(await completion), mode } });
 } finally { popup.close(); }
}
