/**
 * The cross-tab sync status (ARCH §7.6, TD-3). The leader tab publishes (`publishSyncStatus`): it sets the store,
 * persists the value in `syncState.status` and posts `{type: 'status'}` on `castiron-sync`. Every other tab re-reads
 * `syncState.status` when that message arrives (`refreshSyncStatus`), so all tabs show the same state.
 *
 * Separate from `status.ts` so the entry chunk carries only the store: this part loads with the engine, or when the
 * lifecycle finds a signed-in identity.
 */
import type { CastironDb } from '../db/schema.ts';
import { postSync } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';
import { SYNC_ATTENTION_CODES, type SyncAttentionCode } from './attention.ts';
import { SYNC_STATES, setSyncStatus, type SyncState, type SyncStatus } from './shared.ts';

const STATUS_KEY = 'status';
const MESSAGE_MAX = 300;

let leading = false;
let persistChain: Promise<void> = Promise.resolve();

function isSyncState(value: unknown): value is SyncState {
  return typeof value === 'string' && (SYNC_STATES as readonly string[]).includes(value);
}

function isSyncAttentionCode(value: unknown): value is SyncAttentionCode {
  return typeof value === 'string' && (SYNC_ATTENTION_CODES as readonly string[]).includes(value);
}

/** A persisted status, validated (the row may come from an older or newer app); null when unusable. */
export function parseSyncStatus(value: unknown): SyncStatus | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const pending = v['pending'];
  const lastSyncAt = v['lastSyncAt'];
  const message = v['message'];
  const rawAttentionCode = v['attentionCode'];
  if (!isSyncState(v['state'])) return null;
  if (typeof pending !== 'number' || !Number.isSafeInteger(pending) || pending < 0) return null;
  if (lastSyncAt !== null && (typeof lastSyncAt !== 'number' || !Number.isFinite(lastSyncAt))) {
    return null;
  }
  if (message !== null && (typeof message !== 'string' || message.length > MESSAGE_MAX))
    return null;
  let attentionCode: SyncAttentionCode | null | undefined;
  if (rawAttentionCode === undefined || rawAttentionCode === null) {
    attentionCode = rawAttentionCode;
  } else if (typeof rawAttentionCode !== 'string') {
    return null;
  } else {
    attentionCode = isSyncAttentionCode(rawAttentionCode) ? rawAttentionCode : 'other';
  }
  return attentionCode !== undefined
    ? { state: v['state'], pending, lastSyncAt, message, attentionCode }
    : { state: v['state'], pending, lastSyncAt, message };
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

/** Test helper: forgets the leader flag and any queued persist. */
export function resetStatusShareForTests(): void {
  leading = false;
  persistChain = Promise.resolve();
}
