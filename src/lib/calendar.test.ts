import { describe, expect, it } from 'vitest';
import { CALENDAR_AUTHORIZE_NOTICE, CALENDAR_SCOPES, calendarCallAllowed } from './calendar';

describe('Google Calendar', () => {
 it('pide solo los permisos de calendario y el email, nada de Drive ni acceso completo al calendario', () => {
  expect(CALENDAR_SCOPES.filter(scope => scope.includes('/auth/')).sort()).toEqual([
   'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
   'https://www.googleapis.com/auth/calendar.events',
   'https://www.googleapis.com/auth/userinfo.email',
  ]);
 });
 it('solo permite leer y crear eventos', () => {
  expect(calendarCallAllowed('GET', '/calendar/v3/users/me/calendarList?maxResults=250')).toBe(true);
  expect(calendarCallAllowed('GET', '/calendar/v3/calendars/primary/events?timeMin=x')).toBe(true);
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/primary/events')).toBe(true);
 });
 it('nunca permite modificar, mover ni borrar eventos o calendarios', () => {
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
   expect(calendarCallAllowed(method, '/calendar/v3/calendars/primary/events/abc')).toBe(false);
   expect(calendarCallAllowed(method, '/calendar/v3/calendars/primary')).toBe(false);
  }
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/primary/events/abc/move?destination=x')).toBe(false);
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/primary/events/import')).toBe(false);
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars/primary/clear')).toBe(false);
  expect(calendarCallAllowed('POST', '/calendar/v3/calendars')).toBe(false);
  expect(calendarCallAllowed('GET', '/drive/v3/files')).toBe(false);
 });
 it('avisa de la app sin verificar antes de ir a Google', () => {
  expect(CALENDAR_AUTHORIZE_NOTICE.title).toBe('Vas a conectar Google Calendar');
  expect(CALENDAR_AUTHORIZE_NOTICE.confirm).toBe('Continuar a Google');
 });
});
