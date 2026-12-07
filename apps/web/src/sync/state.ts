/**
 * Typed access to the `syncState` rows B4b owns (ARCHITECTURE §5.1): `identity` (read by the write path),
 * `cursor`, `pendingBatch`, `firstSyncPending`, `fullResync` and `held`. Every read validates the stored value, so a
 * row written by another app version or damaged on disk reads as absent instead of crashing the engine.
 */
import { isTableName, type TableName } from '@castiron/core/schema';
import type { CastironDb, SyncIdentity } from '../db/schema.ts';

export const STATE = {
  identity: 'identity',
  cursor: 'cursor',
  pendingBatch: 'pendingBatch',
  firstSyncPending: 'firstSyncPending',
  fullResync: 'fullResync',
  held: 'held',
  status: 'status',
} as const;

/** One change of a persisted batch. `table` and `rev` stay local; they are not sent (§7.3). */
export interface PendingChange {
  readonly id: string;
  readonly table: TableName;
  readonly baseSeq: number;
  readonly deleted: boolean;
  readonly blob: string;
  readonly rev: number;
}

/** `syncState.pendingBatch` (B3 follow-up 4). */
export interface PendingBatch {
  readonly batchId: string;
  readonly userId: string;
  readonly dekGen: number;
  readonly changes: readonly PendingChange[];
}

/** Why a record is held back from push until its next local change (a new outbox `rev`). */
export type HeldReason = 'tooLarge' | 'unreadable';

export interface HeldEntry {
  readonly rev: number;
  readonly reason: HeldReason;
}

/** `syncState.held`: outbox rows push skips while their `rev` is unchanged. */
export type HeldMap = Readonly<Record<string, HeldEntry>>;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSeq(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

export function parseIdentity(value: unknown): SyncIdentity | null {
  if (!isObject(value)) return null;
  const { userId, username, dekGen, deviceName, signedIn } = value;
  if (typeof userId !== 'string' || typeof username !== 'string') return null;
  if (!isPositiveInt(dekGen) || typeof deviceName !== 'string' || typeof signedIn !== 'boolean') {
    return null;
  }
  return { userId, username, dekGen, deviceName, signedIn };
}

function parseChange(value: unknown): PendingChange | null {
  if (!isObject(value)) return null;
  const { id, table, baseSeq, deleted, blob, rev } = value;
  if (typeof id !== 'string' || typeof table !== 'string' || !isTableName(table)) return null;
  if (!isSeq(baseSeq) || typeof deleted !== 'boolean' || typeof blob !== 'string') return null;
  if (!isPositiveInt(rev)) return null;
  return { id, table, baseSeq, deleted, blob, rev };
}

export function parsePendingBatch(value: unknown): PendingBatch | null {
  if (!isObject(value)) return null;
  const { batchId, userId, dekGen, changes } = value;
  if (typeof batchId !== 'string' || typeof userId !== 'string' || !isPositiveInt(dekGen)) {
    return null;
  }
  if (!Array.isArray(changes) || changes.length === 0) return null;
  const parsed: PendingChange[] = [];
  for (const change of changes) {
    const c = parseChange(change);
    if (c === null) return null;
    parsed.push(c);
  }
  return { batchId, userId, dekGen, changes: parsed };
}

function parseHeld(value: unknown): HeldMap {
  if (!isObject(value)) return {};
  const out: Record<string, HeldEntry> = {};
  for (const [id, entry] of Object.entries(value)) {
    if (!isObject(entry) || !isPositiveInt(entry['rev'])) continue;
    const reason = entry['reason'];
    if (reason !== 'tooLarge' && reason !== 'unreadable') continue;
    out[id] = { rev: entry['rev'], reason };
  }
  return out;
}

async function read(db: CastironDb, key: string): Promise<unknown> {
  return (await db.syncState.get(key))?.value;
}

export async function getIdentity(db: CastironDb): Promise<SyncIdentity | null> {
  return parseIdentity(await read(db, STATE.identity));
}

export async function setIdentity(db: CastironDb, identity: SyncIdentity): Promise<void> {
  await db.syncState.put({ key: STATE.identity, value: { ...identity } });
}

export async function getCursor(db: CastironDb): Promise<number> {
  const value = await read(db, STATE.cursor);
  return isSeq(value) ? value : 0;
}

export async function setCursor(db: CastironDb, cursor: number): Promise<void> {
  await db.syncState.put({ key: STATE.cursor, value: cursor });
}

export async function getPendingBatch(db: CastironDb): Promise<PendingBatch | null> {
  return parsePendingBatch(await read(db, STATE.pendingBatch));
}

export async function setPendingBatch(db: CastironDb, batch: PendingBatch): Promise<void> {
  await db.syncState.put({ key: STATE.pendingBatch, value: batch });
}

export async function clearPendingBatch(db: CastironDb): Promise<void> {
  await db.syncState.delete(STATE.pendingBatch);
}

export async function getFlag(
  db: CastironDb,
  key: typeof STATE.firstSyncPending | typeof STATE.fullResync,
): Promise<boolean> {
  return (await read(db, key)) === true;
}

export async function setFlag(
  db: CastironDb,
  key: typeof STATE.firstSyncPending | typeof STATE.fullResync,
  value: boolean,
): Promise<void> {
  if (value) await db.syncState.put({ key, value: true });
  else await db.syncState.delete(key);
}

export async function getHeld(db: CastironDb): Promise<HeldMap> {
  return parseHeld(await read(db, STATE.held));
}

export async function setHeld(db: CastironDb, held: HeldMap): Promise<void> {
  if (Object.keys(held).length === 0) await db.syncState.delete(STATE.held);
  else await db.syncState.put({ key: STATE.held, value: held });
}

/**
 * Clears what belongs to the previous key or session on an account transition (B3 follow-up 4): the pending batch,
 * the held list and the full-resync flag. Keeps identity, the cursor and the status.
 */
export async function clearTransitionState(db: CastironDb): Promise<void> {
  await db.syncState.bulkDelete([STATE.pendingBatch, STATE.held, STATE.fullResync]);
}
