export const CALENDAR_CONNECTOR_ID = 'google_calendar';
/**
 * Only what the calendar needs: the list of calendars (read), events (Google has no "read and create only"
 * scope, so the app itself never edits or deletes: see calendarCallAllowed) and the email of the connected account.
 */
export const CALENDAR_SCOPES = ['openid', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/calendar.calendarlist.readonly', 'https://www.googleapis.com/auth/calendar.events'];
/** Shown before every redirect to Google (connect and reauthorize). */
export const CALENDAR_AUTHORIZE_NOTICE = {
 title: 'Vas a conectar Google Calendar',
 text: 'Google te mostrará un aviso de que la aplicación no está verificada. Es normal: Second Brain está en fase de pruebas. Google describe el permiso como «ver y editar eventos», pero Second Brain solo lee tus eventos y crea los nuevos que tú confirmes: nunca modifica ni borra ninguno.',
 how: 'Pulsa «Configuración avanzada» y luego «Ir a lovable.dev».',
 confirm: 'Continuar a Google',
};
const CREATE_EVENT = /^\/calendar\/v3\/calendars\/[^/]+\/events$/;
/**
 * The only Google Calendar calls this app may make: reading, and creating an event.
 * Updating, moving, importing or deleting events (PUT, PATCH, DELETE and the other POST operations) is never allowed.
 */
export function calendarCallAllowed(method: string, path: string) {
 const route = path.split('?')[0] ?? '';
 if (route.includes('..')) return false;
 if (method === 'GET') return route.startsWith('/calendar/v3/');
 return method === 'POST' && CREATE_EVENT.test(route);
}
