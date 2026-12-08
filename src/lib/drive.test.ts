import { describe, expect, it } from 'vitest';
import { DRIVE_AUTHORIZE_NOTICE, DRIVE_SCOPES } from './drive';

describe('Google Drive', () => {
 it('requests only read access and files created by the app, never full Drive write access', () => {
  expect(DRIVE_SCOPES.filter(scope => scope.includes('/auth/drive')).sort()).toEqual(['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.readonly']);
 });
 it('explains the unverified-app warning before going to Google', () => {
  expect(DRIVE_AUTHORIZE_NOTICE.title).toBe('Vas a conectar Google Drive');
  expect(DRIVE_AUTHORIZE_NOTICE.how).toBe('Pulsa «Configuración avanzada» y luego «Ir a lovable.dev».');
  expect(DRIVE_AUTHORIZE_NOTICE.confirm).toBe('Continuar a Google');
 });
});
