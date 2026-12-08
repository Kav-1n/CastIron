/**
 * The Web Lock `castiron-sync` (ADR-0007): the engine in the leader tab holds it, and an account operation steals it
 * while it changes the identity, the keys or the database (K52), so no tab syncs during the operation. Shared by the
 * engine and the lifecycle without loading the engine chunk.
 */

export const SYNC_LOCK = 'castiron-sync';

/** The part of `navigator.locks` sync uses. `steal` and `signal` are never combined (the spec refuses that). */
export interface LockManagerLike {
  request(
    name: string,
    options: { readonly signal?: AbortSignal; readonly steal?: boolean },
    callback: (lock: unknown) => Promise<unknown>,
  ): Promise<unknown>;
}

/** `navigator.locks`, or null where Web Locks are missing (then the tab is always the leader). */
export function defaultLocks(): LockManagerLike | null {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return null;
  return navigator.locks;
}
