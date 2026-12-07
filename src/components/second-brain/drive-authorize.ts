/** Opens the Google consent popup and completes the Drive connection server-side. Used for both connect and reauthorize. */
export async function authorizeDrive(
 startConnect: () => Promise<{ authorizationUrl: string }>,
 completeConnect: (input: { data: { code: string; nonce: string } }) => Promise<unknown>,
) {
 const popup = window.open('', 'drive-oauth', 'width=600,height=720');
 if (!popup) throw new Error('Permite las ventanas emergentes para conectar Google Drive.');
 try {
  const { authorizationUrl } = await startConnect();
  const completion = new Promise<{ code: string; nonce: string }>((resolve, reject) => {
   const cleanup = () => { window.removeEventListener('message', listener); window.clearInterval(poll); window.clearTimeout(timeout); };
   const listener = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== popup || event.data?.connectorId !== 'google_drive') return;
    if (event.data?.type !== 'appUserConnectorOAuthComplete' && event.data?.type !== 'appUserConnectorOAuthFailed') return;
    cleanup();
    if (event.data.type === 'appUserConnectorOAuthComplete' && typeof event.data.code === 'string' && typeof event.data.nonce === 'string') resolve({ code: event.data.code, nonce: event.data.nonce });
    else reject(new Error('No se ha completado la autorización de Google Drive.'));
   };
   const poll = window.setInterval(() => { if (popup.closed) { cleanup(); reject(new Error('Has cerrado la autorización de Google Drive.')); } }, 500);
   const timeout = window.setTimeout(() => { cleanup(); reject(new Error('La autorización ha caducado. Vuelve a intentarlo.')); }, 10 * 60 * 1000);
   window.addEventListener('message', listener);
  });
  popup.location.href = authorizationUrl;
  await completeConnect({ data: await completion });
 } finally { popup.close(); }
}
