import { describe, expect, it } from 'vitest';
import { DRIVE_ADMIN_ONLY, DRIVE_SCOPES, driveAvailableFor } from './drive';

describe('Google Drive availability', () => {
 it('is available to admins', () => { expect(driveAvailableFor(true)).toBe(true); });
 it('stays under "Próximamente" for non-admins while the temporary flag is on', () => { expect(driveAvailableFor(false)).toBe(!DRIVE_ADMIN_ONLY); });
 it('never requests write access to Drive', () => {
  expect(DRIVE_SCOPES).toContain('https://www.googleapis.com/auth/drive.readonly');
  expect(DRIVE_SCOPES.filter(scope => scope.includes('/auth/drive'))).toEqual(['https://www.googleapis.com/auth/drive.readonly']);
 });
});
