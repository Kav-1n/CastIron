/**
 * One push round (ARCHITECTURE §7.3 with B3 follow-ups 3, 4 and 10).
 *
 * A stored `pendingBatch` is resent unchanged (same `batchId`) unless its `userId` or `dekGen` no longer matches
 * `identity`, in which case it is dropped and rebuilt (the outbox still holds every change). A new batch takes outbox
 * rows in `queuedAt` order, skips records written by a newer client (§4.7) and records held back, encrypts them in
 * the crypto worker, holds any record whose blob alone breaks core `pushLimitError` as too large, and is persisted
 * **before** it is sent. Results are applied in one transaction that also clears `pendingBatch`.
 */
import { TABLES, type Envelope, type TableName } from '@castiron/core/schema';
import { LIMITS, pushLimitError, type PushRequest, type PushResult } from '@castiron/core/sync';
import type { Table } from 'dexie';
import { SYNCED_TABLES, syncedTable, type CastironDb, type SyncIdentity } from '../db/schema.ts';
import { log } from '../lib/log.ts';
import type { DecryptedItem } from '../workers/crypto.worker.ts';
import { APPLY_LOCAL_STORES, applyServerRow, heldTables } from './apply.ts';
import { dedupeTables, type PullDeps } from './pull.ts';
import {
  clearPendingBatch,
  getHeld,
  getPendingBatch,
  setHeld,
  setPendingBatch,
  type HeldEntry,
  type HeldMap,
  type PendingBatch,
  type PendingChange,
} from './state.ts';
import { pushBodyBytes, type TransportError } from './transport.ts';

/** About 900 KiB of change JSON per batch, under the server's 1 MiB body limit (§7.3). */
export const BATCH_TARGET_BYTES = 900 * 1024;
/** JSON around one change's blob: `{"id":"<36>","baseSeq":<≤16>,"deleted":false,"blob":""},`. */
const CHANGE_OVERHEAD_BYTES = 96;
/** Keepalive bodies are capped at 64 KiB by browsers; §7.5 sends at most 60 KiB. */
export const KEEPALIVE_MAX_BYTES = 60 * 1024;

const APPLY_STORES: readonly string[] = [...SYNCED_TABLES, ...APPLY_LOCAL_STORES];

export interface PushDeps extends PullDeps {
  /** A new UUIDv4 `batchId`. */
  readonly newBatchId: () => string;
}

/** The engine's in-memory copy of the persisted batch, so `pagehide` can send it without an async read. */
export interface PendingCache {
  current: PendingBatch | null;
}

export type PushRoundResult =
  /** The outbox had nothing pushable. */
  | { readonly ok: true; readonly kind: 'idle' }
  | {
      readonly ok: true;
      readonly kind: 'pushed';
      /** Some conflict said `refetch: true`: pull before the next round (B3 follow-up 3). */
      readonly refetch: boolean;
      /** A conflict's merged record had an HLC over 24 h in the future. */
      readonly future: boolean;
      readonly tables: ReadonlySet<TableName>;
    }
  /** The DEK for this identity is missing. */
  | { readonly ok: false; readonly kind: 'noKey' }
  /** 413: the batch was dropped. `size` is how many changes it held (one: that record is now held as too large). */
  | { readonly ok: false; readonly kind: 'tooLarge'; readonly size: number }
  /** 422 `batch_id_reused`: the batch was dropped; the next round rebuilds it with a new `batchId`. */
  | { readonly ok: false; readonly kind: 'batchReused' }
  | TransportError;

/** The wire body of a batch: the local `table` and `rev` fields stay behind (§7.3 step 3). */
export function batchBody(batch: PendingBatch): PushRequest {
  return {
    batchId: batch.batchId,
    dekGen: batch.dekGen,
    changes: batch.changes.map(({ id, baseSeq, deleted, blob }) => ({
      id,
      baseSeq,
      deleted,
      blob,
    })),
  };
}

function sameEntry(a: HeldEntry | undefined, b: HeldEntry | undefined): boolean {
  return a?.rev === b?.rev && a?.reason === b?.reason;
}

function sameHeld(a: HeldMap, b: HeldMap): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (!sameEntry(a[key], b[key])) return false;
  return true;
}

/**
 * Records held as too large whose outbox `rev` is unchanged: they are surfaced in sync status until edited (B3
 * follow-up 10).
 */
export async function heldTooLargeCount(db: CastironDb): Promise<number> {
  const held = await getHeld(db);
  const ids = Object.keys(held).filter((id) => held[id]?.reason === 'tooLarge');
  if (ids.length === 0) return 0;
  const rows = await db.outbox.bulkGet(ids);
  return rows.filter((row, i) => row !== undefined && row.rev === held[ids[i] ?? '']?.rev).length;
}

interface Candidate {
  readonly id: string;
  readonly table: TableName;
  readonly rev: number;
  readonly record: Envelope;
}

/** Outbox rows whose record no longer exists are dropped, re-checked in a transaction against a concurrent write. */
async function dropOrphans(
  db: CastironDb,
  orphans: readonly { id: string; table: TableName; rev: number }[],
): Promise<void> {
  if (orphans.length === 0) return;
  const tables = [...new Set(orphans.map((o) => o.table))];
  await db.transaction('rw', ['outbox', ...tables], async () => {
    for (const orphan of orphans) {
      const row = await db.outbox.get(orphan.id);
      const tbl = syncedTable(db, orphan.table) as unknown as Table<Envelope, string>;
      if (row?.rev === orphan.rev && (await tbl.get(orphan.id)) === undefined) {
        await db.outbox.delete(orphan.id);
      }
    }
  });
}

/** Builds and persists a new batch of at most `limit` changes; null when nothing is pushable. */
async function buildBatch(
  deps: PushDeps,
  identity: SyncIdentity,
  limit: number,
): Promise<PendingBatch | null | 'noKey'> {
  const { db, crypto } = deps;
  const held = await getHeld(db);
  const nextHeld: Record<string, HeldEntry> = {};
  const rows = await db.outbox.orderBy('queuedAt').toArray();
  const candidates: Candidate[] = [];
  const orphans: { id: string; table: TableName; rev: number }[] = [];

  for (const row of rows) {
    const hold = held[row.id];
    if (hold?.rev === row.rev) {
      const stillHeld = hold.reason === 'tooLarge' || (await db.foreign.get(row.id)) !== undefined;
      if (stillHeld) {
        nextHeld[row.id] = hold;
        continue;
      }
    }
    if (candidates.length >= limit) continue;
    const tbl = syncedTable(db, row.table) as unknown as Table<Envelope, string>;
    const record = await tbl.get(row.id);
    if (record === undefined) {
      orphans.push({ id: row.id, table: row.table, rev: row.rev });
      continue;
    }
    // A record from a newer client is merged and stored raw but never pushed by this one (§4.7).
    if (record.v > TABLES[row.table].version) continue;
    candidates.push({ id: row.id, table: row.table, rev: row.rev, record });
  }
  await dropOrphans(db, orphans);

  const changes: PendingChange[] = [];
  if (candidates.length > 0) {
    const encrypted = await crypto.encryptBatch(
      identity.userId,
      identity.dekGen,
      candidates.map(({ id, table, record }) => ({ id, table, record })),
    );
    if (!encrypted.ok) return 'noKey';
    const seqs = await db.recordSeq.bulkGet(candidates.map((c) => c.id));
    let bytes = 0;
    for (const [i, candidate] of candidates.entries()) {
      const blob = encrypted.items[i]?.blob ?? '';
      const change: PendingChange = {
        id: candidate.id,
        table: candidate.table,
        baseSeq: seqs[i]?.seq ?? 0,
        deleted: candidate.record.deleted,
        blob,
        rev: candidate.rev,
      };
      // The server's own 413 check on this change alone: a blob over the limit can never be sent (follow-up 10).
      const single = { batchId: '', dekGen: identity.dekGen, changes: [change] };
      if (pushLimitError(single) !== null) {
        nextHeld[candidate.id] = { rev: candidate.rev, reason: 'tooLarge' };
        log('warn', 'sync', 'push.tooLarge', { table: candidate.table, chars: blob.length });
        continue;
      }
      const size = blob.length + CHANGE_OVERHEAD_BYTES;
      if (changes.length > 0 && bytes + size > BATCH_TARGET_BYTES) break;
      bytes += size;
      changes.push(change);
    }
  }

  if (!sameHeld(held, nextHeld)) await setHeld(db, nextHeld);
  if (changes.length === 0) return null;
  const batch: PendingBatch = {
    batchId: deps.newBatchId(),
    userId: identity.userId,
    dekGen: identity.dekGen,
    changes,
  };
  await setPendingBatch(db, batch);
  return batch;
}

/** The stored batch if it still belongs to `identity`; a stale one is dropped (B3 follow-up 4). */
async function currentBatch(db: CastironDb, identity: SyncIdentity): Promise<PendingBatch | null> {
  const stored = await getPendingBatch(db);
  if (stored === null) return null;
  if (stored.userId === identity.userId && stored.dekGen === identity.dekGen) return stored;
  log('info', 'sync', 'push.staleBatchDropped', { changes: stored.changes.length });
  await clearPendingBatch(db);
  return null;
}

type ConflictCurrent = { readonly seq: number; readonly deleted: boolean; readonly blob: string };

type Outcome =
  | { readonly kind: 'ok'; readonly seq: number }
  | { readonly kind: 'refetch' }
  | { readonly kind: 'current'; readonly current: ConflictCurrent | null };

function isCurrent(value: unknown): value is ConflictCurrent | null {
  if (value === null) return true;
  if (typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['seq'] === 'number' &&
    typeof v['deleted'] === 'boolean' &&
    typeof v['blob'] === 'string'
  );
}

function outcomeOf(result: PushResult): Outcome | null {
  if (result.status === 'ok') return { kind: 'ok', seq: result.seq };
  if (result['refetch'] === true) return { kind: 'refetch' };
  const current: unknown = result['current'];
  return isCurrent(current) ? { kind: 'current', current } : null;
}

async function applyResults(
  deps: PushDeps,
  batch: PendingBatch,
  results: readonly PushResult[],
): Promise<PushRoundResult> {
  const { db, crypto, now } = deps;
  const outcomes = results.map(outcomeOf);
  const matches =
    results.length === batch.changes.length &&
    results.every((r, i) => r.id === batch.changes[i]?.id && outcomes[i] !== null);
  if (!matches) {
    // Not this batch's answer: keep `pendingBatch` and let the engine retry with backoff.
    log('warn', 'sync', 'push.resultsMismatch', { changes: batch.changes.length });
    return { ok: false, kind: 'invalid', status: 200 };
  }

  const conflicts: { id: string; blob: string; expectedTable: TableName }[] = [];
  batch.changes.forEach((change, i) => {
    const outcome = outcomes[i];
    if (outcome?.kind === 'current' && outcome.current !== null) {
      conflicts.push({ id: change.id, blob: outcome.current.blob, expectedTable: change.table });
    }
  });
  const decrypted = new Map<string, DecryptedItem>();
  if (conflicts.length > 0) {
    const res = await crypto.decryptBatch(batch.userId, conflicts);
    if (!res.ok) return { ok: false, kind: 'noKey' };
    for (const item of res.items) decrypted.set(item.id, item);
  }

  const at = now();
  return db.transaction('rw', APPLY_STORES, async () => {
    const held: Record<string, HeldEntry> = { ...(await getHeld(db)) };
    let heldChanged = false;
    let refetch = false;
    let future = false;
    const tables = new Set<TableName>();
    const conflictHeld = await heldTables(
      db,
      conflicts.map((c) => c.id),
    );
    for (const [i, change] of batch.changes.entries()) {
      const outcome = outcomes[i];
      if (outcome === null || outcome === undefined) continue;
      if (outcome.kind === 'ok') {
        const stored = await db.recordSeq.get(change.id);
        // A replayed response can be older than a pull that already ran (follow-up 3).
        const seq = Math.max(stored?.seq ?? 0, outcome.seq);
        await db.recordSeq.put({ id: change.id, table: change.table, seq });
        const row = await db.outbox.get(change.id);
        if (row?.rev === change.rev) await db.outbox.delete(change.id);
      } else if (outcome.kind === 'refetch') {
        refetch = true;
      } else if (outcome.current === null) {
        // The server has no such record (a purged tombstone): push it again as new.
        await db.recordSeq.put({ id: change.id, table: change.table, seq: 0 });
      } else {
        const row = { id: change.id, ...outcome.current };
        const result = await applyServerRow(db, row, decrypted.get(change.id), {
          now: at,
          held: conflictHeld,
          pushedRev: change.rev,
        });
        if (result.kind === 'foreign') {
          // Pushing again against the same unreadable row would conflict forever: hold it until it can be read.
          held[change.id] = { rev: change.rev, reason: 'unreadable' };
          heldChanged = true;
        } else {
          tables.add(result.table);
          if (result.future) future = true;
        }
      }
    }
    if (heldChanged) await setHeld(db, held);
    await clearPendingBatch(db);
    return { ok: true, kind: 'pushed', refetch, future, tables } as const;
  });
}

/**
 * One round: resend or build a batch, send it, apply the results. `limit` caps a new batch's change count (the
 * engine halves it after a 413).
 */
export async function pushRound(
  deps: PushDeps,
  identity: SyncIdentity,
  limit: number,
  cache: PendingCache,
): Promise<PushRoundResult> {
  const { db, transport } = deps;
  let batch = await currentBatch(db, identity);
  if (batch === null) {
    const built = await buildBatch(deps, identity, Math.min(limit, LIMITS.maxChanges));
    if (built === 'noKey') return { ok: false, kind: 'noKey' };
    batch = built;
  }
  cache.current = batch;
  if (batch === null) return { ok: true, kind: 'idle' };

  const res = await transport.push(batchBody(batch));
  if (res.ok) {
    const result = await applyResults(deps, batch, res.value.results);
    if (result.ok) cache.current = null;
    // Conflicts stored server rows: a logical key can now be held twice, as after a pull (§4.10).
    if (result.ok && result.kind === 'pushed' && result.tables.size > 0) {
      await dedupeTables(db, result.tables);
    }
    return result;
  }
  // A 413 also arrives as a proxy's non-JSON page (`invalid`).
  if ((res.kind === 'http' || res.kind === 'invalid') && res.status === 413) {
    if (batch.changes.length === 1) {
      // The server may check the size before the session: hold the record only once the session is known to be
      // good, so an expired session (or no network) never strands a record as too large.
      const session = await transport.session();
      if (!session.ok) return session;
    }
    // The server applied nothing. One change: that record is too large; more: the engine halves the batch.
    await db.transaction('rw', ['syncState'], async () => {
      if (batch.changes.length === 1) {
        const [only] = batch.changes;
        if (only !== undefined) {
          await setHeld(db, {
            ...(await getHeld(db)),
            [only.id]: { rev: only.rev, reason: 'tooLarge' },
          });
          log('warn', 'sync', 'push.tooLarge', { table: only.table, chars: only.blob.length });
        }
      }
      await clearPendingBatch(db);
    });
    cache.current = null;
    return { ok: false, kind: 'tooLarge', size: batch.changes.length };
  }
  if (res.kind === 'http' && res.code === 'batch_id_reused') {
    log('warn', 'sync', 'push.batchIdReused', { changes: batch.changes.length });
    await clearPendingBatch(db);
    cache.current = null;
    return { ok: false, kind: 'batchReused' };
  }
  return res;
}

/**
 * The §7.5 / follow-up 7 resend when the page is leaving: the cached batch with `keepalive` if its body is at most
 * 60 KiB. Fire and forget: the batch stays persisted and the next run resends it (same `batchId`, so a double send
 * is harmless). Returns whether a request was sent.
 */
export function sendKeepalive(deps: Pick<PushDeps, 'transport'>, cache: PendingCache): boolean {
  const batch = cache.current;
  if (batch === null) return false;
  const body = batchBody(batch);
  if (pushBodyBytes(body) > KEEPALIVE_MAX_BYTES) return false;
  void deps.transport.push(body, { keepalive: true });
  return true;
}
