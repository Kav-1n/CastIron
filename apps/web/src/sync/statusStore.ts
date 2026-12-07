/**
 * The sync status store (ARCH §7.6), without React, so the lazily loaded lifecycle and engine can update it without
 * making React part of their chunks' imports. `status.ts` adds the `useSyncStatus` hook and is what the shell, More
 * and Today import. The cross-tab part (`statusShare.ts`: persist, publish and re-read) loads with the lifecycle.
 *
 * Defaults to `localOnly` until an account is signed in and B4b drives updates.
 */

export const SYNC_STATES = [
  'localOnly',
  'signedOut',
  'syncing',
  'upToDate',
  'offline',
  'retrying',
  'needsAttention',
  'updateRequired',
] as const;

export type SyncState = (typeof SYNC_STATES)[number];

export interface SyncStatus {
  readonly state: SyncState;
  readonly pending: number;
  readonly lastSyncAt: number | null;
  readonly message: string | null;
}

export const DEFAULT_SYNC_STATUS: SyncStatus = {
  state: 'localOnly',
  pending: 0,
  lastSyncAt: null,
  message: null,
};

/** The `castiron-sync` status code a tab posts right before it deletes the database. */
export const DELETING_STATUS = 'deleting';

let currentStatus: SyncStatus = DEFAULT_SYNC_STATUS;
const listeners = new Set<() => void>();

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function setSyncStatus(next: SyncStatus): void {
  if (
    currentStatus.state === next.state &&
    currentStatus.pending === next.pending &&
    currentStatus.lastSyncAt === next.lastSyncAt &&
    currentStatus.message === next.message
  ) {
    return;
  }
  currentStatus = next;
  for (const listener of listeners) listener();
}

export function subscribeSyncStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper: restores the default `localOnly` status and clears listeners. */
export function resetSyncStatusForTests(): void {
  currentStatus = DEFAULT_SYNC_STATUS;
  for (const listener of listeners) listener();
}
