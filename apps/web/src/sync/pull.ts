/**
 * Pull (ARCHITECTURE §7.2 with B3 follow-ups 1, 2 and 9). Each page is decrypted in the crypto worker outside any
 * transaction, then applied in **one** transaction that also stores the page's `nextSeq` as the cursor, so the
 * cursor never runs ahead of the data (§7.7 invariant 5). A full resync sends `mode=full` on every page, tracks the
 * ids it saw in memory, and runs the unseen-record pass and clears `syncState.fullResync` in the last page's
 * transaction; a run that finds the flag set starts over from cursor 0.
 */
import { SINGLETON_TABLES, TABLES, type Envelope, type TableName } from '@castiron/core/schema';
import { dedupeLogicalKeys } from '@castiron/core/sync';
import type { Table } from 'dexie';
import { toBase64url } from '../db/keys.ts';
import { afterCommit, bumpTableVersions } from '../db/meta.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb, type SyncIdentity } from '../db/schema.ts';
import { putMany, putMergedMany, type WriteOp } from '../db/write.ts';
import { postData } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';
import type { DecryptedItem } from '../workers/crypto.worker.ts';
import type { CryptoClient } from './crypto-client.ts';
import { APPLY_LOCAL_STORES, applyServerRow, expectedTables, heldTables } from './apply.ts';
import { getFlag, setCursor, setFlag, STATE, getCursor } from './state.ts';
import type { Transport, TransportError } from './transport.ts';

export type PullFailure =
  | TransportError
  /** A page carried another `dekGen` than `identity`: the account was reset elsewhere (B3 follow-up 1). */
  | { readonly ok: false; readonly kind: 'staleKey' }
  /** The DEK for this identity is missing from `keys`. */
  | { readonly ok: false; readonly kind: 'noKey' };

export type PullResult =
  | {
      readonly ok: true;
      /** Rows applied (not skipped, not quarantined). */
      readonly applied: number;
      /** Rows stored in `foreign`. */
      readonly foreign: number;
      /** Some applied record's HLC was over 24 h in the future (§4.3). */
      readonly future: boolean;
      /** Synced tables whose rows changed. */
      readonly tables: ReadonlySet<TableName>;
    }
  | PullFailure;

export interface PullDeps {
  readonly db: CastironDb;
  readonly transport: Transport;
  readonly crypto: CryptoClient;
  readonly now: () => number;
}

const APPLY_STORES: readonly string[] = [...SYNCED_TABLES, ...APPLY_LOCAL_STORES];
const LOGICAL_KEY_TABLES: ReadonlySet<TableName> = new Set(
  SYNCED_TABLES.filter((t) => TABLES[t].logicalKey !== null),
);
const SINGLETONS: ReadonlySet<string> = new Set(Object.keys(SINGLETON_TABLES));

function isSingletonItem(item: DecryptedItem | undefined): boolean {
  return item?.ok === true && SINGLETONS.has(item.table);
}

/**
 * Logical-key dedupe of one table after a pull (§4.10), as import does: the merged winner of each key is stored
 * (and enqueued), each loser is deleted with a normal stamp. A winner that can't be stored leaves its group alone.
 */
export async function dedupeTable(db: CastironDb, table: TableName): Promise<number> {
  return db.transaction('rw', [table, 'outbox', 'meta', 'syncState'], async () => {
    const rows = (await syncedTable(db, table).toArray()) as unknown as Envelope[];
    const groups = dedupeLogicalKeys(table, rows);
    if (groups.length === 0) return 0;
    const changed = groups.filter((g) => g.changed);
    const result = await putMergedMany(
      table,
      changed.map((g) => g.winner),
      { enqueue: true, onInvalid: 'skip' },
      db,
    );
    const skipped = new Set(result.invalid.map(({ index }) => changed[index]?.key));
    const removes: WriteOp[] = groups
      .filter((g) => !skipped.has(g.key))
      .flatMap((g) => g.losers.map((l) => ({ op: 'remove' as const, table, id: l.id })));
    await putMany(removes, db);
    return removes.length;
  });
}

/**
 * Logical-key dedupe (§4.10) of each table in `tables` that has a logical key, after a pull, a `foreign` retry or a
 * push round whose conflicts stored server rows. Returns how many losers were removed.
 */
export async function dedupeTables(db: CastironDb, tables: Iterable<TableName>): Promise<number> {
  let removed = 0;
  for (const table of tables) {
    if (LOGICAL_KEY_TABLES.has(table)) removed += await dedupeTable(db, table);
  }
  return removed;
}

/**
 * The §7.4 unseen-record pass of a full resync, inside the last page's transaction: every local record with
 * `recordSeq > 0` the server did not send is gone from the server. A tombstone is hard-deleted (with its
 * `recordSeq` and outbox rows); a live record gets `recordSeq = 0` and an outbox row, so it is pushed again.
 */
async function unseenPass(
  db: CastironDb,
  seen: ReadonlySet<string>,
  now: number,
): Promise<Set<TableName>> {
  const touched = new Set<TableName>();
  const rows = await db.recordSeq.filter((r) => r.seq > 0 && !seen.has(r.id)).toArray();
  for (const row of rows) {
    const tbl = syncedTable(db, row.table) as unknown as Table<Envelope, string>;
    const record = await tbl.get(row.id);
    if (record === undefined) {
      await db.recordSeq.delete(row.id);
    } else if (record.deleted) {
      await tbl.delete(row.id);
      await db.recordSeq.delete(row.id);
      await db.outbox.delete(row.id);
      touched.add(row.table);
    } else {
      await db.recordSeq.put({ id: row.id, table: row.table, seq: 0 });
      if ((await db.outbox.get(row.id)) === undefined) {
        await db.outbox.put({ id: row.id, table: row.table, rev: 1, queuedAt: now });
      }
    }
  }
  if (touched.size > 0) {
    await bumpTableVersions(db, touched);
    const tables = [...touched];
    afterCommit(() => {
      postData({ type: 'tables', tables });
    });
  }
  return touched;
}

/**
 * Pulls every page. `full` starts a full resync (and persists `fullResync` first); a stored `fullResync` flag also
 * makes this a full resync from 0. Returns the first failure as is (the engine maps it, §7.4).
 */
export async function pullAll(
  deps: PullDeps,
  identity: SyncIdentity,
  options: {
    readonly full?: boolean;
    /** The Merge flow (§5.3): remote singletons replace the local ones instead of merging. */
    readonly replaceSingletons?: boolean;
  } = {},
): Promise<PullResult> {
  const { db, transport, crypto, now } = deps;
  const full = options.full === true || (await getFlag(db, STATE.fullResync));
  if (full) await setFlag(db, STATE.fullResync, true);
  let since = full ? 0 : await getCursor(db);
  const seen = new Set<string>();
  const tables = new Set<TableName>();
  let applied = 0;
  let quarantined = 0;
  let future = false;

  for (;;) {
    const res = await transport.pull(since, full);
    if (!res.ok) return res;
    const page = res.value;
    if (page.dekGen !== identity.dekGen) {
      log('warn', 'sync', 'pull.staleKey');
      return { ok: false, kind: 'staleKey' };
    }
    const expected = await expectedTables(
      db,
      page.changes.map((c) => c.id),
    );
    let decrypted: Awaited<ReturnType<CryptoClient['decryptBatch']>>;
    if (page.changes.length === 0) {
      decrypted = { ok: true, items: [] };
    } else {
      decrypted = await crypto.decryptBatch(
        identity.userId,
        page.changes.map((c) => ({ id: c.id, blob: c.blob, expectedTable: expected.get(c.id) })),
      );
    }
    if (!decrypted.ok) return { ok: false, kind: 'noKey' };
    const items = decrypted.items;
    const last = !page.hasMore;
    const at = now();

    const pageResult = await db.transaction('rw', APPLY_STORES, async () => {
      let pageApplied = 0;
      let pageForeign = 0;
      let pageFuture = false;
      const pageTables = new Set<TableName>();
      const held = await heldTables(
        db,
        page.changes.map((c) => c.id),
      );
      for (const [i, change] of page.changes.entries()) {
        if (full) seen.add(change.id);
        const stored = await db.recordSeq.get(change.id);
        if (stored !== undefined && stored.seq >= change.seq) continue;
        const result = await applyServerRow(db, change, items[i], {
          now: at,
          held,
          replaceLocal: options.replaceSingletons === true && isSingletonItem(items[i]),
        });
        if (result.kind === 'foreign') {
          pageForeign += 1;
          continue;
        }
        pageApplied += 1;
        pageTables.add(result.table);
        if (result.future) pageFuture = true;
      }
      await setCursor(db, page.nextSeq);
      if (full && last) {
        for (const t of await unseenPass(db, seen, at)) pageTables.add(t);
        await setFlag(db, STATE.fullResync, false);
      }
      return { pageApplied, pageForeign, pageFuture, pageTables };
    });

    applied += pageResult.pageApplied;
    quarantined += pageResult.pageForeign;
    if (pageResult.pageFuture) future = true;
    for (const t of pageResult.pageTables) tables.add(t);
    if (pageResult.pageForeign > 0) {
      log('warn', 'sync', 'pull.foreign', { count: pageResult.pageForeign });
    }
    if (last) break;
    since = page.nextSeq;
  }

  await dedupeTables(db, tables);
  if (future) log('warn', 'sync', 'hlc.future');
  if (full) log('info', 'sync', 'pull.fullResync', { seen: seen.size });
  return { ok: true, applied, foreign: quarantined, future, tables };
}

/**
 * Retries the `foreign` rows (registered with housekeeping's `setForeignRetry`, run after an app update): each row
 * is decrypted again and applied with the pull step; a row whose `recordSeq` already passed it is dropped.
 */
export async function retryForeignRows(deps: PullDeps, identity: SyncIdentity): Promise<number> {
  const { db, crypto, now } = deps;
  const rows = await db.foreign.toArray();
  if (rows.length === 0) return 0;
  const serverRows = rows.map((r) => ({
    id: r.id,
    seq: r.seq,
    deleted: r.deleted,
    blob: toBase64url(r.blob),
  }));
  const expected = await expectedTables(
    db,
    serverRows.map((r) => r.id),
  );
  const decrypted = await crypto.decryptBatch(
    identity.userId,
    serverRows.map((r) => ({ id: r.id, blob: r.blob, expectedTable: expected.get(r.id) })),
  );
  if (!decrypted.ok) return 0;
  const at = now();
  const tables = new Set<TableName>();
  const applied = await db.transaction('rw', APPLY_STORES, async () => {
    let count = 0;
    const held = await heldTables(
      db,
      serverRows.map((r) => r.id),
    );
    for (const [i, row] of serverRows.entries()) {
      const stored = await db.recordSeq.get(row.id);
      if (stored !== undefined && stored.seq >= row.seq) {
        await db.foreign.delete(row.id);
        continue;
      }
      const result = await applyServerRow(db, row, decrypted.items[i], { now: at, held });
      if (result.kind === 'applied') {
        count += 1;
        tables.add(result.table);
      }
    }
    return count;
  });
  await dedupeTables(db, tables);
  log('info', 'sync', 'foreign.retry', { rows: rows.length, applied });
  return applied;
}
