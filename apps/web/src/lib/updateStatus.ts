import { useSyncExternalStore } from 'react';

/**
 * Single source of truth for whether a new service worker has installed and is waiting to take over.
 *
 * Lives in `lib/` so features (e.g. `ActiveWorkoutBar` in B6a) can read `useUpdateWaiting()` without
 * importing `app/` (ADR-0002). Only `app/pwa.ts` writes to this store.
 */

let updateWaiting = false;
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

/** Test hook: resets the waiting flag to `false` and clears all listeners. */
export function resetUpdateWaitingForTests(): void {
  updateWaiting = false;
  listeners.clear();
}
