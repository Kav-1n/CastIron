/**
 * Applying one decrypted server row to the local database (ARCHITECTURE §7.2 step 3), shared by pull, push-conflict
 * apply and the `foreign` retry. Runs inside the caller's transaction, which must cover every synced store plus
 * `outbox`, `recordSeq`, `syncState`, `meta` and `foreign`.
 *
 * A row that can't be read (decrypt failure, unknown table, an id this device holds in another table, id mismatch, a
 * record that can't be upcast, merged or validated) goes to `foreign` with its blob, to be retried after an app
 * update. A readable row is merged with the
 * local record and stored with `putMerged` (no `enqueue`: the outbox is managed here), its `recordSeq` advances,
 * any `foreign` row for it is dropped, and the outbox follows B3 follow-up 5: the row is deleted when the merged
 * record canonically equals the **parsed** remote record, and added when it differs and none exists.
 */
import { isTableName, parseRecord, type Envelope, type TableName } from '@castiron/core/schema';
import { canonicalJson, merge, upcast } from '@castiron/core/sync';
import type { Table } from 'dexie';
import { fromBase64url } from '../db/keys.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from '../db/schema.ts';
import { putMerged } from '../db/write.ts';
import type { DecryptedItem } from '../workers/crypto.worker.ts';
import { getClientVersion } from './version.ts';

/** The stores an apply transaction must cover (with every synced table). */
export const APPLY_LOCAL_STORES = ['outbox', 'recordSeq', 'syncState', 'meta', 'foreign'] as const;

/** A server row as pulled, or as a conflict's `current`. */
export interface ServerRow {
  readonly id: string;
  readonly seq: number;
  readonly deleted: boolean;
  readonly blob: string;
}

export type ApplyResult =
  | { readonly kind: 'applied'; readonly table: TableName; readonly future: boolean }
  | { readonly kind: 'foreign'; readonly error: string };

export interface ApplyOptions {
  readonly now: number;
  /**
   * Push-conflict apply: the `rev` that was pushed. The outbox row is then deleted only if its `rev` still equals
   * it (§7.3 step 5); pull passes nothing.
   */
  readonly pushedRev?: number;
  /**
   * Store the remote record as is instead of merging it with the local one: the Merge flow's "remote singletons
   * replace local ones" (§5.3).
   */
  readonly replaceLocal?: boolean;
  /**
   * `heldTables` for the rows being applied, computed in the caller's transaction (one query set per page). Without
   * it the row's id is looked up on its own.
   */
  readonly held?: HeldTables;
}

/**
 * The table each id is known in locally, for the decrypt `expectedTable` check: `recordSeq`, then `outbox`, then the
 * synced tables themselves by primary key (a local record that was never synced has neither, e.g. a Merge sign-in's
 * local data). A server that moves a blob to an id this device holds in another table then fails closed.
 */
export async function expectedTables(
  db: CastironDb,
  ids: readonly string[],
): Promise<Map<string, TableName>> {
  const out = new Map<string, TableName>();
  if (ids.length === 0) return out;
  const [seqs, rows] = await Promise.all([
    db.recordSeq.bulkGet([...ids]),
    db.outbox.bulkGet([...ids]),
  ]);
  ids.forEach((id, i) => {
    const table = seqs[i]?.table ?? rows[i]?.table;
    if (table !== undefined) out.set(id, table);
  });
  const unresolved = ids.filter((id) => !out.has(id));
  if (unresolved.length === 0) return out;
  const found = await Promise.all(
    SYNCED_TABLES.map((table) =>
      syncedTable(db, table).where(':id').anyOf(unresolved).primaryKeys(),
    ),
  );
  found.forEach((keys, i) => {
    const table = SYNCED_TABLES[i];
    if (table === undefined) return;
    for (const key of keys) {
      if (typeof key === 'string' && !out.has(key)) out.set(key, table);
    }
  });
  return out;
}

/** Every table each id is held under locally: its `recordSeq` and `outbox` rows and the synced tables holding it. */
export type HeldTables = ReadonlyMap<string, ReadonlySet<TableName>>;

/**
 * The tables each id is held under locally (`recordSeq`, `outbox` and every synced table, by primary key), for the
 * in-transaction re-check of `expectedTables`: callers compute it once per page inside the apply transaction, since
 * `expectedTables` ran before it, outside any transaction.
 */
export async function heldTables(db: CastironDb, ids: readonly string[]): Promise<HeldTables> {
  const out = new Map<string, Set<TableName>>();
  if (ids.length === 0) return out;
  const add = (id: string, table: TableName): void => {
    const set = out.get(id);
    if (set === undefined) out.set(id, new Set([table]));
    else set.add(table);
  };
  const [seqs, rows, found] = await Promise.all([
    db.recordSeq.bulkGet([...ids]),
    db.outbox.bulkGet([...ids]),
    Promise.all(SYNCED_TABLES.map((t) => syncedTable(db, t).where(':id').anyOf(ids).primaryKeys())),
  ]);
  ids.forEach((id, i) => {
    const seq = seqs[i];
    const queued = rows[i];
    if (seq !== undefined) add(id, seq.table);
    if (queued !== undefined) add(id, queued.table);
  });
  found.forEach((keys, i) => {
    const table = SYNCED_TABLES[i];
    if (table === undefined) return;
    for (const key of keys) if (typeof key === 'string') add(key, table);
  });
  return out;
}

export async function putForeign(
  db: CastironDb,
  row: ServerRow,
  error: string,
  now: number,
): Promise<void> {
  let blob: Uint8Array;
  try {
    blob = fromBase64url(row.blob);
  } catch {
    blob = new Uint8Array(0);
  }
  await db.foreign.put({
    id: row.id,
    seq: row.seq,
    deleted: row.deleted,
    blob,
    error,
    receivedAt: now,
    // The running version (set by the boot sync step), so housekeeping retries the row after an update.
    appVersion: getClientVersion() ?? '',
  });
}

function isEnvelopeLike(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Upcast, validate, merge with the local record and validate again. Null with a reason when it can't be read. */
function readRemote(
  table: TableName,
  id: string,
  record: unknown,
  local: Envelope | undefined,
  replaceLocal: boolean,
): { remote: Envelope; merged: Envelope } | { error: string } {
  if (!isEnvelopeLike(record) || record.id !== id) return { error: 'idMismatch' };
  let remote: Envelope;
  let merged: Envelope;
  try {
    const parsedRemote = parseRecord(table, upcast(table, record));
    if (!parsedRemote.ok) return { error: 'invalid' };
    remote = parsedRemote.record;
    const mergedRaw = local === undefined || replaceLocal ? remote : merge(table, local, remote);
    const parsedMerged = parseRecord(table, mergedRaw);
    if (!parsedMerged.ok) return { error: 'invalid' };
    merged = parsedMerged.record;
    // Both must be plain JSON to be compared and stored (a hostile record can't smuggle a non-JSON value in).
    canonicalJson(merged);
  } catch {
    return { error: 'upcast' };
  }
  return { remote, merged };
}

/** Applies one server row (see the module comment). Inside the caller's transaction. */
export async function applyServerRow(
  db: CastironDb,
  row: ServerRow,
  decrypted: DecryptedItem | undefined,
  options: ApplyOptions,
): Promise<ApplyResult> {
  if (decrypted === undefined || !decrypted.ok) {
    const error = decrypted === undefined ? 'missing' : decrypted.error;
    await putForeign(db, row, error, options.now);
    return { kind: 'foreign', error };
  }
  if (!isTableName(decrypted.table)) {
    await putForeign(db, row, 'unknownTable', options.now);
    return { kind: 'foreign', error: 'unknownTable' };
  }
  const table = decrypted.table;
  const held = (options.held ?? (await heldTables(db, [row.id]))).get(row.id);
  if (held !== undefined && [...held].some((t) => t !== table)) {
    // Looks exactly like a forged blob (the worker's `expectedTable` failure): quarantined, never applied.
    await putForeign(db, row, 'decrypt', options.now);
    return { kind: 'foreign', error: 'decrypt' };
  }
  const tbl = syncedTable(db, table) as unknown as Table<Envelope, string>;
  const local = await tbl.get(row.id);
  const read = readRemote(table, row.id, decrypted.record, local, options.replaceLocal === true);
  if ('error' in read) {
    await putForeign(db, row, read.error, options.now);
    return { kind: 'foreign', error: read.error };
  }
  const { future } = await putMerged(table, read.merged, {}, db);
  const stored = await db.recordSeq.get(row.id);
  if (stored === undefined || stored.seq < row.seq || stored.table !== table) {
    await db.recordSeq.put({ id: row.id, table, seq: Math.max(row.seq, stored?.seq ?? 0) });
  }
  await db.foreign.delete(row.id);
  const outbox = await db.outbox.get(row.id);
  if (canonicalJson(read.merged) === canonicalJson(read.remote)) {
    if (
      outbox !== undefined &&
      (options.pushedRev === undefined || outbox.rev === options.pushedRev)
    ) {
      await db.outbox.delete(row.id);
    }
  } else if (outbox === undefined) {
    await db.outbox.put({ id: row.id, table, rev: 1, queuedAt: options.now });
  }
  return { kind: 'applied', table, future };
}
