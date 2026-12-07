/**
 * TEMPORARY FLAG — while the Google Drive integration is being finished, only admins see it
 * under "Disponibles" and may connect it. Set to false to open Drive to every user.
 */
export const DRIVE_ADMIN_ONLY = true;
export const driveAvailableFor = (admin: boolean) => !DRIVE_ADMIN_ONLY || admin;
/** Read-only Drive plus the identity scopes needed to show which Google account is connected. */
export const DRIVE_SCOPES = ['openid', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/drive.readonly'];
export const DRIVE_CONNECTOR_ID = 'google_drive';
