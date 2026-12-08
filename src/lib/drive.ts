/**
 * Shown before every redirect to Google (connect and reauthorize, in Conexiones and in /bienvenida):
 * Google warns that the app is not verified while Second Brain is in testing.
 */
export const DRIVE_AUTHORIZE_NOTICE = {
 title: 'Vas a conectar Google Drive',
 text: 'Google te mostrará un aviso de que la aplicación no está verificada. Es normal: Second Brain está en fase de pruebas. Solo pedimos permiso de lectura y tú eliges qué carpetas se indexan.',
 how: 'Pulsa «Configuración avanzada» y luego «Ir a lovable.dev».',
 confirm: 'Continuar a Google',
};
/**
 * Read-only Drive, the identity scopes that show which Google account is connected, and drive.file
 * (only files this app creates) requested up front so later creation from chat needs no reauthorisation.
 */
export const DRIVE_SCOPES = ['openid', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file'];
export const DRIVE_CONNECTOR_ID = 'google_drive';
