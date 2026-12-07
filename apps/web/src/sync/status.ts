import { useSyncExternalStore } from 'react';
import type { CastironDb } from '../db/schema.ts';
import { postSync } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';

/**
 * Sync status store shared by the shell (`SyncBadge`, More hub) and the sync engine (B4b).
 * Defaults to `localOnly` until an account is signed in and B4b drives updates (ARCH §7.6).
 *
 * The leader tab publishes (`publishSyncStatus`): it sets the store, persists the value in `syncState.status` and
 * posts `{type: 'status'}` on `castiron-sync`. Every other tab re-reads `syncState.status` when that message arrives
 * (`refreshSyncStatus`), so all tabs show the same state (TD-3).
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
  leading = false;
  persistChain = Promise.resolve();
  for (const listener of listeners) listener();
}

// --- Cross-tab status (§7.6) ------------------------------------------------------------------------------------

const STATUS_KEY = 'status';
const MESSAGE_MAX = 300;

let leading = false;
let persistChain: Promise<void> = Promise.resolve();

function isSyncState(value: unknown): value is SyncState {
  return typeof value === 'string' && (SYNC_STATES as readonly string[]).includes(value);
}

/** A persisted status, validated (the row may come from an older or newer app); null when unusable. */
export function parseSyncStatus(value: unknown): SyncStatus | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const pending = v['pending'];
  const lastSyncAt = v['lastSyncAt'];
  const message = v['message'];
  if (!isSyncState(v['state'])) return null;
  if (typeof pending !== 'number' || !Number.isSafeInteger(pending) || pending < 0) return null;
  if (lastSyncAt !== null && (typeof lastSyncAt !== 'number' || !Number.isFinite(lastSyncAt))) {
    return null;
  }
  if (message !== null && (typeof message !== 'string' || message.length > MESSAGE_MAX))
    return null;
  return { state: v['state'], pending, lastSyncAt, message };
}

/** Marks this tab as the sync leader (its own status messages are then ignored by `refreshSyncStatus`). */
export function setStatusLeader(value: boolean): void {
  leading = value;
}

function isLeader(): boolean {
  return leading;
}

/**
 * The leader's update: sets the store at once, then persists `syncState.status` and posts `{type: 'status'}` once
 * the write committed, so a follower that re-reads sees this value. Persists are serialized in call order. Never
 * throws; resolves when the value is persisted (or the write failed and was logged).
 */
export function publishSyncStatus(db: CastironDb, next: SyncStatus): Promise<void> {
  setSyncStatus(next);
  persistChain = persistChain.then(async () => {
    try {
      await db.syncState.put({ key: STATUS_KEY, value: { ...next } });
      postSync({ type: 'status', status: next.state });
    } catch {
      log('warn', 'sync', 'status.persistFailed');
    }
  });
  return persistChain;
}

/**
 * A follower's update: re-reads `syncState.status` into the store. Does nothing in the leader tab, whose store is
 * already ahead of what it persisted. Never throws.
 */
export async function refreshSyncStatus(db: CastironDb): Promise<void> {
  if (isLeader()) return;
  try {
    const row = await db.syncState.get(STATUS_KEY);
    const status = parseSyncStatus(row?.value);
    // Re-checked: this tab may have become the leader while the read was in flight.
    if (status !== null && !isLeader()) setSyncStatus(status);
  } catch {
    log('warn', 'sync', 'status.readFailed');
  }
}
