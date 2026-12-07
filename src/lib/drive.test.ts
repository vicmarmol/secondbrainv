import { describe, expect, it } from 'vitest';
import { DRIVE_ADMIN_ONLY, DRIVE_SCOPES, driveAvailableFor } from './drive';

describe('Google Drive availability', () => {
 it('is available to admins', () => { expect(driveAvailableFor(true)).toBe(true); });
 it('stays under "Próximamente" for non-admins while the temporary flag is on', () => { expect(driveAvailableFor(false)).toBe(!DRIVE_ADMIN_ONLY); });
 it('requests only read access and files created by the app, never full Drive write access', () => {
  expect(DRIVE_SCOPES.filter(scope => scope.includes('/auth/drive')).sort()).toEqual(['https://www.googleapis.com/auth/drive.file', 'https://www.googleapis.com/auth/drive.readonly']);
 });
});
