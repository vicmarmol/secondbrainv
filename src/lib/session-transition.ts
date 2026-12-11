export type SessionTransition = 'none' | 'signed-in' | 'signed-out';

/**
 * Only a real identity change may touch the interface. Token renewals and the
 * SIGNED_IN that the auth client repeats when the tab regains focus keep the same user.
 */
export function sessionTransition(previousUserId: string | null, nextUserId: string | null): SessionTransition {
 if (previousUserId === nextUserId) return 'none';
 return nextUserId ? 'signed-in' : 'signed-out';
}
