import { useSyncExternalStore } from 'react';

/**
 * Sync status store shared by the shell (`SyncBadge`, More hub) and the sync engine (B4b).
 * Defaults to `localOnly` until an account is signed in and B4b drives updates (ARCH §7.6).
 *
 * This module is in the entry chunk (the shell and Today read it), so it holds only the store. The cross-tab part
 * (`statusShare.ts`: persist, publish and re-read) loads with the engine.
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

/** Reactive hook returning the current sync status (ARCH §7.6). */
export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribeSyncStatus, getSyncStatus, () => DEFAULT_SYNC_STATUS);
}

/** Test helper: restores the default `localOnly` status and clears listeners. */
export function resetSyncStatusForTests(): void {
  currentStatus = DEFAULT_SYNC_STATUS;
  for (const listener of listeners) listener();
}
