import { describe, expect, it } from 'vitest';
import { sessionTransition } from './session-transition';

describe('sessionTransition', () => {
 it('ignores renewals and focus events for the same user', () => {
  expect(sessionTransition('u1', 'u1')).toBe('none');
  expect(sessionTransition(null, null)).toBe('none');
 });
 it('treats a new user as a sign-in', () => {
  expect(sessionTransition(null, 'u1')).toBe('signed-in');
  expect(sessionTransition('u1', 'u2')).toBe('signed-in');
 });
 it('treats a lost session as a sign-out', () => {
  expect(sessionTransition('u1', null)).toBe('signed-out');
 });
});
