/**
 * TEMPORARY FLAG — while the Google Drive integration is being finished, only admins see it
 * under "Disponibles" and may connect it. Set to false to open Drive to every user.
 */
export const DRIVE_ADMIN_ONLY = true;
export const driveAvailableFor = (admin: boolean) => !DRIVE_ADMIN_ONLY || admin;
/**
 * Read-only Drive, the identity scopes that show which Google account is connected, and drive.file
 * (only files this app creates) requested up front so later creation from chat needs no reauthorisation.
 */
export const DRIVE_SCOPES = ['openid', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file'];
export const DRIVE_CONNECTOR_ID = 'google_drive';
