/** The user closed the authorisation step on purpose: nothing changed and the card shows no error. */
export class AuthorizeCancelled extends Error {}

/**
 * Step "autorizar" of every integration: opens the provider's consent window and hands the one-time code back.
 * The exchange itself always happens in an authenticated server function supplied by the caller.
 */
export async function authorizeSource(
 target: { connectorId: string; name: string },
 startConnect: () => Promise<{ authorizationUrl: string }>,
 complete: (result: { code: string; nonce: string }) => Promise<unknown>,
) {
 const popup = window.open('', `${target.connectorId}-oauth`, 'width=600,height=720');
 if (!popup) throw new Error(`Permite las ventanas emergentes para conectar ${target.name}.`);
 try {
  const { authorizationUrl } = await startConnect();
  const completion = new Promise<{ code: string; nonce: string }>((resolve, reject) => {
   const cleanup = () => { window.removeEventListener('message', listener); window.clearInterval(poll); window.clearTimeout(timeout); };
   const listener = (event: MessageEvent) => {
    if (event.origin !== window.location.origin || event.source !== popup || event.data?.connectorId !== target.connectorId) return;
    if (event.data?.type !== 'appUserConnectorOAuthComplete' && event.data?.type !== 'appUserConnectorOAuthFailed') return;
    cleanup();
    if (event.data.type === 'appUserConnectorOAuthComplete' && typeof event.data.code === 'string' && typeof event.data.nonce === 'string') resolve({ code: event.data.code, nonce: event.data.nonce });
    else reject(new Error(`No se ha completado la autorización de ${target.name}.`));
   };
   const poll = window.setInterval(() => { if (popup.closed) { cleanup(); reject(new Error(`Has cerrado la autorización de ${target.name}.`)); } }, 500);
   const timeout = window.setTimeout(() => { cleanup(); reject(new Error('La autorización ha caducado. Vuelve a intentarlo.')); }, 10 * 60 * 1000);
   window.addEventListener('message', listener);
  });
  popup.location.href = authorizationUrl;
  await complete(await completion);
 } finally { popup.close(); }
}
