/**
 * The write path (ARCHITECTURE §5.2). Every local change to a synced table goes through here.
 *
 * Each call runs one read-write transaction over the touched tables plus `outbox`, `meta` and `syncState`, with no
 * non-IndexedDB `await` inside (no fetch, crypto or timers):
 * 1. read the previous records, `meta.clock` and `meta.nodeId` (inside the transaction, so two tabs writing at once
 *    are serialized by IndexedDB and never issue equal or backwards stamps);
 * 2. `stamp` each write (§4.5), threading the clock through the batch;
 * 3. Zod-parse each stamped record (`parseRecord`); a failure throws {@link WriteValidationError} and aborts the
 *    transaction, so nothing is written;
 * 4. put the parsed records, write the new clock once, bump `meta.tableVersions` once per touched table;
 * 5. when `syncState.identity` exists, upsert one outbox row per record: `rev + 1`, keeping `queuedAt`.
 *
 * After the outermost transaction commits (never on abort): `{type: 'dirty'}` on `castiron-sync` when identity
 * exists, and `{type: 'tables', tables}` on `castiron-data`. The first stamped write of a session then asks for
 * persistent storage (§3.2).
 */
import type { Table } from 'dexie';
import {
  MAX_RECORD_BYTES,
  parseRecord,
  RecordParseError,
  TABLES,
  type Envelope,
  type Hlc,
  type TableFields,
  type TableName,
  type TableRecord,
} from '@castiron/core/schema';
import {
  canonicalJson,
  initialClock,
  merge as mergeRecords,
  NODE_ID_RE,
  recv,
  RecordTooLargeError,
  stamp,
  type StampInput,
  utf8ByteLength,
} from '@castiron/core/sync';
import { postData, postSync } from '../lib/broadcast.ts';
import { errorCode, log } from '../lib/log.ts';
import { getDb, newNodeId } from './open.ts';
import { afterCommit, bumpTableVersions, getMeta, setMeta } from './meta.ts';
import { syncedTable, type CastironDb, type OutboxRow, type SyncIdentity } from './schema.ts';

/** A stamped record failed its table's schema. Nothing was written. `issues` are Zod's, with record paths. */
export class WriteValidationError extends Error {
  override readonly name = 'WriteValidationError';
  readonly table: TableName;
  readonly issues: RecordParseError['issues'];

  constructor(error: RecordParseError) {
    super(error.message, { cause: error });
    this.table = error.table;
    this.issues = error.issues;
  }
}

/** The fields of a put: the table's fields plus the record `id` (envelope keys other than `id` are ignored). */
export type PutInput<T extends TableName> = TableFields<T> & { readonly id: string };

/** One operation of {@link putMany}. */
export type WriteOp =
  | {
      readonly [T in TableName]: {
        readonly op: 'put';
        readonly table: T;
        readonly record: PutInput<T>;
      };
    }[TableName]
  | { readonly op: 'remove'; readonly table: TableName; readonly id: string }
  | { readonly op: 'restore'; readonly table: TableName; readonly id: string };

/** What `remove` returns: exactly what `restore` needs for Undo. */
export interface RemovedRef<T extends TableName = TableName> {
  readonly table: T;
  readonly id: string;
}

/** The result of {@link putMerged}. */
export interface PutMergedResult {
  /** True when the stored row changed (and so was written, bumped and posted). */
  readonly changed: boolean;
  /**
   * True when the record's HLC is more than 24 h in the future (§4.3): the clock didn't follow it. The sync engine
   * logs `hlc.future` and sets `needsAttention` (ADR-0007).
   */
  readonly future: boolean;
}

/** The logical-key tables (§4.10) and the field that holds each key. */
export type LogicalKeyTable = 'dayStatus' | 'exercisePrefs';

/** True when the stored record is from a newer app version (§4.7): show it read-only, don't edit it. */
export function isReadOnlyRecord(table: TableName, record: { readonly v: number }): boolean {
  return record.v > TABLES[table].version;
}

// --- Transaction internals ------------------------------------------------------------------------------------------

interface TxState {
  readonly db: CastironDb;
  readonly now: number;
  readonly nodeId: string;
  clock: Hlc;
  readonly clockBefore: Hlc;
  readonly identity: SyncIdentity | null;
  /** Records to enqueue, by id. */
  readonly enqueue: Map<string, TableName>;
  readonly touched: Set<TableName>;
}

function txStores(tables: Iterable<TableName>): string[] {
  return [...new Set<string>(tables), 'outbox', 'meta', 'syncState'];
}

async function beginState(db: CastironDb): Promise<TxState> {
  let nodeId = await getMeta(db, 'nodeId');
  if (nodeId === undefined || !NODE_ID_RE.test(nodeId)) {
    // boot() normally created it; a context that writes before boot (a test, a worker) still gets one.
    nodeId = newNodeId();
    await setMeta(db, 'nodeId', nodeId);
  }
  const clock = (await getMeta(db, 'clock')) ?? initialClock(nodeId);
  const identityRow = await db.syncState.get('identity');
  return {
    db,
    now: Date.now(),
    nodeId,
    clock,
    clockBefore: clock,
    identity: (identityRow?.value as SyncIdentity | undefined) ?? null,
    enqueue: new Map(),
    touched: new Set(),
  };
}

async function upsertOutbox(state: TxState): Promise<void> {
  if (state.identity === null || state.enqueue.size === 0) return;
  const ids = [...state.enqueue.keys()];
  const existing = await state.db.outbox.bulkGet(ids);
  const rows: OutboxRow[] = ids.map((id, i) => {
    const prev = existing[i];
    return {
      id,
      table: state.enqueue.get(id) as TableName,
      rev: (prev?.rev ?? 0) + 1,
      queuedAt: prev?.queuedAt ?? state.now,
    };
  });
  await state.db.outbox.bulkPut(rows);
}

/** Writes the clock, bumps versions and the outbox, and registers the post-commit effects. */
async function finishState(state: TxState, options: { stamped: boolean }): Promise<void> {
  if (state.touched.size === 0) return;
  if (state.clock !== state.clockBefore) await setMeta(state.db, 'clock', state.clock);
  await bumpTableVersions(state.db, state.touched);
  await upsertOutbox(state);
  const tables = [...state.touched];
  const dirty = state.identity !== null && state.enqueue.size > 0;
  const db = state.db;
  afterCommit(() => {
    postData({ type: 'tables', tables });
    if (dirty) postSync({ type: 'dirty' });
    if (options.stamped) void requestPersistenceOnce(db);
  });
}

function parseOrThrow<T extends TableName>(table: T, value: unknown): TableRecord<T> | Envelope {
  const parsed = parseRecord(table, value);
  if (!parsed.ok) throw new WriteValidationError(parsed.error);
  return parsed.record;
}

async function applyStamped(state: TxState, op: WriteOp): Promise<Envelope> {
  const table = syncedTable(state.db, op.table) as unknown as Table<Envelope, string>;
  const id = op.op === 'put' ? op.record.id : op.id;
  const prev = (await table.get(id)) ?? null;
  let input: StampInput;
  if (op.op === 'put') {
    input = op.record;
  } else if (op.op === 'remove') {
    // Removing a missing record is an error (stamp throws `deleteWithoutRecord`); removing a tombstone is a no-op.
    if (prev?.deleted === true) return prev;
    input = { id, deleted: true };
  } else {
    if (prev === null) {
      // Undo of a record that housekeeping purged or another device hard-deleted: nothing to bring back.
      throw new RangeError(`${op.table}: nothing to restore`);
    }
    if (!prev.deleted) return prev;
    input = { ...prev, deleted: false } as unknown as StampInput;
  }
  const stamped = stamp(op.table, prev, input, state.clock, state.nodeId, state.now);
  const record = parseOrThrow(op.table, stamped.record);
  await table.put(record);
  state.clock = stamped.clock;
  state.touched.add(op.table);
  state.enqueue.set(id, op.table);
  return record;
}

async function runStamped(ops: readonly WriteOp[], db: CastironDb): Promise<Envelope[]> {
  if (ops.length === 0) return [];
  return db.transaction('rw', txStores(ops.map((o) => o.table)), async () => {
    const state = await beginState(db);
    const out: Envelope[] = [];
    for (const op of ops) out.push(await applyStamped(state, op));
    await finishState(state, { stamped: true });
    return out;
  });
}

// --- Public API ---------------------------------------------------------------------------------------------------

/** Creates or updates a record (one stamped write). Returns the stored record. */
export async function put<T extends TableName>(
  table: T,
  next: PutInput<T>,
  db: CastironDb = getDb(),
): Promise<TableRecord<T>> {
  const [record] = await runStamped([{ op: 'put', table, record: next } as WriteOp], db);
  return record as TableRecord<T>;
}

/**
 * Deletes a record (a tombstone that keeps its fields). Returns what {@link restore} needs for Undo. Throws a
 * `StampError` (`deleteWithoutRecord`) when there is no such record.
 */
export async function remove<T extends TableName>(
  table: T,
  id: string,
  db: CastironDb = getDb(),
): Promise<RemovedRef<T>> {
  await runStamped([{ op: 'remove', table, id }], db);
  return { table, id };
}

/**
 * Undo of {@link remove} (`restore(ref.table, ref.id)`): the record comes back with the fields it had. Returns the
 * stored record. Restoring a live record is a no-op; throws a `RangeError` when the record no longer exists.
 */
export async function restore<T extends TableName>(
  table: T,
  id: string,
  db: CastironDb = getDb(),
): Promise<TableRecord<T>> {
  const [record] = await runStamped([{ op: 'restore', table, id }], db);
  return record as TableRecord<T>;
}

/** Several writes in one transaction (all or nothing). Returns the stored records in order. */
export async function putMany(
  ops: readonly WriteOp[],
  db: CastironDb = getDb(),
): Promise<Envelope[]> {
  return runStamped(ops, db);
}

function byWinOrder(a: Envelope, b: Envelope): number {
  if (a.hlc !== b.hlc) return a.hlc > b.hlc ? -1 : 1;
  return a.id > b.id ? -1 : a.id < b.id ? 1 : 0;
}

/**
 * Writes the live record of a logical key (§4.10): updates the record holding `key` (the dedupe winner, max `hlc`
 * then larger id, if several devices created one), or creates one with a new id. `patch` holds the fields to set.
 */
export async function upsertByKey<T extends LogicalKeyTable>(
  table: T,
  key: string,
  patch: Partial<TableFields<T>>,
  db: CastironDb = getDb(),
): Promise<TableRecord<T>> {
  const keyField = TABLES[table].logicalKey as string;
  return db.transaction('rw', txStores([table]), async () => {
    const state = await beginState(db);
    const tbl = syncedTable(db, table) as unknown as Table<Envelope, string>;
    const live = (await tbl.where(keyField).equals(key).toArray()).filter((r) => !r.deleted);
    const winner = live.sort(byWinOrder)[0];
    const base: Record<string, unknown> =
      winner === undefined ? { id: crypto.randomUUID() } : { ...winner };
    const record = { ...base, ...patch, [keyField]: key } as unknown as PutInput<T>;
    const stored = await applyStamped(state, { op: 'put', table, record } as WriteOp);
    await finishState(state, { stamped: true });
    return stored as TableRecord<T>;
  });
}

/**
 * Stores an already-merged record without stamping it (sync pull, push-conflict apply, import, logical-key dedupe).
 *
 * - When the record canonically equals the stored row (`canonicalJson`, after the same parse a write gets), it
 *   writes nothing: no put, no clock change, no version bump, no message and no outbox row.
 * - Otherwise it stores the parsed record, advances `meta.clock` with the receive rule (`recv`, §4.3) so later local
 *   stamps sort after it, bumps `meta.tableVersions[table]` and posts `tables` after commit.
 * - `enqueue: true` (import and dedupe only) then upserts the outbox when `syncState.identity` exists. Pull and
 *   push-conflict apply never pass it: they manage the outbox themselves. With `enqueue`, a record whose canonical
 *   JSON is over `MAX_RECORD_BYTES` is refused (`RecordTooLargeError`, thrown or skipped per `onInvalid`).
 *
 * A record from a newer client (`v` above this client's version) is stored raw; with `enqueue` it is size-checked
 * and its outbox row waits until the app updates, because push skips it (§4.7, §7.3). Inside an outer transaction
 * (B4b's pull), the effects run after the outer commit.
 */
export async function putMerged(
  table: TableName,
  record: unknown,
  options: { readonly enqueue?: boolean } = {},
  db: CastironDb = getDb(),
): Promise<PutMergedResult> {
  const result = await putMergedMany(table, [record], { ...options, onInvalid: 'throw' }, db);
  return { changed: result.changed > 0, future: result.future > 0 };
}

/** Options of {@link putMergedMany}. */
export interface PutMergedManyOptions {
  /** As for {@link putMerged}. */
  readonly enqueue?: boolean;
  /**
   * Merge each record with the stored one (core `merge`, §4.6) before comparing and storing it. Import uses this, so
   * a record older than the stored one never overwrites newer local edits.
   */
  readonly mergeStored?: boolean;
  /**
   * What to do with a record that fails its schema (after the merge): `throw` a {@link WriteValidationError} and
   * write nothing (the default), or `skip` it and report it in the result (import).
   */
  readonly onInvalid?: 'throw' | 'skip';
}

/** The result of {@link putMergedMany}. */
export interface PutMergedManyResult {
  /** Records whose stored row changed. */
  readonly changed: number;
  /** Changed records whose HLC was more than 24 h in the future (see {@link PutMergedResult.future}). */
  readonly future: number;
  /** Skipped records (`onInvalid: 'skip'`), by index in `records`. */
  readonly invalid: readonly { readonly index: number; readonly error: RecordParseError | Error }[];
}

/** The canonical JSON of a stored row, or null when it holds a non-JSON value (then it never equals a record). */
function storedJson(stored: Envelope): string | null {
  try {
    return canonicalJson(stored);
  } catch {
    return null;
  }
}

/**
 * {@link putMerged} for several records of one table in **one** transaction: one clock write, one
 * `tableVersions` bump and one `tables` message for the whole batch, and only if a stored row changed. Import uses
 * it in batches of 500. Records sharing an id are applied in order (each one sees the previous one as stored).
 */
export async function putMergedMany(
  table: TableName,
  records: readonly unknown[],
  options: PutMergedManyOptions = {},
  db: CastironDb = getDb(),
): Promise<PutMergedManyResult> {
  if (records.length === 0) return { changed: 0, future: 0, invalid: [] };
  return db.transaction('rw', txStores([table]), async () => {
    const tbl = syncedTable(db, table) as unknown as Table<Envelope, string>;
    const invalid: { index: number; error: RecordParseError | Error }[] = [];
    let state: TxState | null = null;
    let changed = 0;
    let future = 0;
    for (const [index, record] of records.entries()) {
      let parsed = parseRecord(table, record);
      if (!parsed.ok) {
        if (options.onInvalid !== 'skip') throw new WriteValidationError(parsed.error);
        invalid.push({ index, error: parsed.error });
        continue;
      }
      const stored = await tbl.get(parsed.record.id);
      if (options.mergeStored === true && stored !== undefined) {
        let merged: Envelope;
        try {
          merged = mergeRecords(table, stored, parsed.record);
        } catch (err) {
          // A stored or incoming record that can't be upcast (§4.7): leave the stored one alone.
          if (options.onInvalid !== 'skip') throw err;
          invalid.push({ index, error: err instanceof Error ? err : new Error('merge failed') });
          continue;
        }
        parsed = parseRecord(table, merged);
        if (!parsed.ok) {
          if (options.onInvalid !== 'skip') throw new WriteValidationError(parsed.error);
          invalid.push({ index, error: parsed.error });
          continue;
        }
      }
      // A value that is not plain JSON (`undefined`, `NaN`, a `Date`, a function, a cycle…) in an unknown key passes
      // the loose schema but could neither be compared, measured, stored safely nor synced: refuse it.
      let json: string;
      try {
        json = canonicalJson(parsed.record);
      } catch (err) {
        const error = err instanceof Error ? err : new Error('not canonical JSON');
        if (options.onInvalid !== 'skip') throw error;
        invalid.push({ index, error });
        continue;
      }
      if (stored !== undefined && storedJson(stored) === json) continue;
      if (options.enqueue === true) {
        // An enqueued record must fit the push limit, or it would block sync on 413 (a merge can grow a record).
        const bytes = utf8ByteLength(json);
        if (bytes > MAX_RECORD_BYTES) {
          const error = new RecordTooLargeError(table, bytes);
          if (options.onInvalid !== 'skip') throw error;
          invalid.push({ index, error });
          continue;
        }
      }
      state ??= await beginState(db);
      await tbl.put(parsed.record);
      const received = recv(state.clock, parsed.record.hlc, state.now);
      state.clock = received.clock;
      state.touched.add(table);
      if (options.enqueue === true) state.enqueue.set(parsed.record.id, table);
      changed += 1;
      if (received.future) future += 1;
    }
    if (state !== null) await finishState(state, { stamped: false });
    return { changed, future, invalid };
  });
}

// --- Persistent storage (§3.2, §19 #9) ------------------------------------------------------------------------------

let persistRequested = false;

/**
 * Asks for persistent storage once per session, after the first stamped write, unless `meta.storagePersisted` is
 * already true. Stores the result: `true`, `false` (the browser declined; data stays best-effort and the app works
 * the same), or `null` when the API is missing (older Safari). Never throws.
 */
export async function requestPersistenceOnce(db: CastironDb = getDb()): Promise<boolean | null> {
  if (persistRequested) return null;
  persistRequested = true;
  try {
    const stored = await getMeta(db, 'storagePersisted');
    if (stored === true) return true;
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage;
    let result: boolean | null = null;
    if (typeof storage?.persist === 'function') {
      result = await storage.persist();
    }
    await setMeta(db, 'storagePersisted', result);
    log('info', 'storage', 'persist', { result: result === null ? 'unsupported' : result });
    return result;
  } catch (err) {
    log('warn', 'storage', 'persist.failed', { error: errorCode(err) });
    return null;
  }
}

/** Lets the next write ask for persistence again. For tests and after the database is deleted. */
export function resetPersistenceRequest(): void {
  persistRequested = false;
}
