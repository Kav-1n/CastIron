import { useSyncExternalStore } from 'react';

/**
 * Single source of truth for whether a new service worker has installed and is waiting to take over.
 *
 * Lives in `lib/` so features (e.g. `ActiveWorkoutBar` in B6a) can read `useUpdateWaiting()` without
 * importing `app/` (ADR-0002). Only `app/pwa.ts` writes to this store.
 */

export type UpdateCheckOutcome =
  'waiting' | 'upToDate' | 'throttled' | 'offline' | 'unsupported' | 'failed';

type UpdateChecker = (options: { readonly force: boolean }) => Promise<UpdateCheckOutcome>;

let updateWaiting = false;
let updateChecker: UpdateChecker | null = null;
const listeners = new Set<() => void>();

export function getUpdateWaiting(): boolean {
  return updateWaiting;
}

export function subscribeUpdateWaiting(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True once a new service worker has installed and is waiting to take over. */
export function useUpdateWaiting(): boolean {
  return useSyncExternalStore(subscribeUpdateWaiting, getUpdateWaiting, () => false);
}

/**
 * Updates the waiting flag and notifies subscribers only when the value changes.
 * Only `app/pwa.ts` calls this setter.
 */
export function setUpdateWaiting(value: boolean): void {
  if (updateWaiting === value) return;
  updateWaiting = value;
  for (const listener of listeners) listener();
}

/** Called by `app/pwa.ts` when it registers the worker, so features can ask for a check (ADR-0002). */
export function registerUpdateChecker(checker: UpdateChecker): void {
  updateChecker = checker;
}

/**
 * Runs a forced update check through `app/pwa.ts`. Never rejects: `'unsupported'` when no worker is
 * registered (dev, tests), `'failed'` if the check itself throws.
 */
export async function requestUpdateCheck(): Promise<UpdateCheckOutcome> {
  if (!updateChecker) return 'unsupported';
  try {
    return await updateChecker({ force: true });
  } catch {
    return 'failed';
  }
}

/** Test hook: resets the waiting flag and the registered checker, and clears all listeners. */
export function resetUpdateWaitingForTests(): void {
  updateWaiting = false;
  updateChecker = null;
  listeners.clear();
}
