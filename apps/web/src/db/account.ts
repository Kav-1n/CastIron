/**
 * Account data helpers for B4b (ARCHITECTURE §5.3). Data operations only: the flows, prompts and key handling belong
 * to B4b and B8.
 */
import Dexie, { type Table } from 'dexie';
import type { Envelope } from '@castiron/core/schema';
import { postData, postSync } from '../lib/broadcast.ts';
import { log } from '../lib/log.ts';
import { DEVICE_KEYS, removeStorage } from '../lib/storage.ts';
import { resetBootSnapshot } from './bootSnapshot.ts';
import { UPC_CACHE_PREFIX } from './dataRoutes.ts';
import { deletedAt, TOMBSTONE_TTL_MS } from './housekeeping.ts';
import { afterCommit, bumpLocalStores, bumpTableVersions } from './meta.ts';
import { closeDb, getDb } from './open.ts';
import {
  DB_NAME,
  SYNCED_TABLES,
  syncedTable,
  type CastironDb,
  type LocalStoreName,
  type OutboxRow,
} from './schema.ts';
import { resetVersionedReads } from './versionedRead.ts';
import { resetPersistenceRequest } from './write.ts';

export interface EnqueueAllOptions {
  /**
   * Only records without a `recordSeq` row (the server has never sent them): the Merge flow's last step (§5.3).
   * Default false: every record (account creation).
   */
  readonly withoutRecordSeq?: boolean;
  /** For tests. */
  readonly now?: number;
}

/**
 * Upserts an outbox row for every synced record: live records and tombstones deleted less than 90 days ago (older
 * ones are about to be purged and no other device needs them). Existing rows get `rev + 1` and keep `queuedAt`.
 * Requires `syncState.identity` (written by B4b first); without it nothing is queued and it returns 0. Posts
 * `{type: 'dirty'}` after commit when it queued anything. Returns the number of records queued.
 */
export async function enqueueAllSynced(
  options: EnqueueAllOptions = {},
  db: CastironDb = getDb(),
): Promise<number> {
  const now = options.now ?? Date.now();
  const cutoff = now - TOMBSTONE_TTL_MS;
  const queued = await db.transaction(
    'rw',
    [...SYNCED_TABLES, 'outbox', 'syncState', 'recordSeq'],
    async () => {
      if ((await db.syncState.get('identity')) === undefined) return 0;
      let count = 0;
      for (const name of SYNCED_TABLES) {
        const table = syncedTable(db, name) as unknown as Table<Envelope, string>;
        let ids = await table
          .filter((r) => {
            if (!r.deleted) return true;
            const at = deletedAt(r);
            return at !== null && at >= cutoff;
          })
          .primaryKeys();
        if (options.withoutRecordSeq === true && ids.length > 0) {
          const seqs = await db.recordSeq.bulkGet(ids);
          ids = ids.filter((_, i) => seqs[i] === undefined);
        }
        if (ids.length === 0) continue;
        const existing = await db.outbox.bulkGet(ids);
        const rows: OutboxRow[] = ids.map((id, i) => {
          const prev = existing[i];
          return { id, table: name, rev: (prev?.rev ?? 0) + 1, queuedAt: prev?.queuedAt ?? now };
        });
        await db.outbox.bulkPut(rows);
        count += rows.length;
      }
      if (count > 0) {
        afterCommit(() => {
          postSync({ type: 'dirty' });
        });
      }
      return count;
    },
  );
  log('info', 'account', 'enqueueAll', { queued });
  return queued;
}

/** Deletes every outbox row. */
export async function clearOutbox(db: CastironDb = getDb()): Promise<void> {
  await db.outbox.clear();
}

export interface WipeOptions {
  /** Keep the local progress photos (the "Use the account's data" prompt, §5.3). */
  readonly keepPhotos: boolean;
}

/**
 * Empties every synced store, the outbox, `recordSeq`, the derived cache and the `foreign` quarantine (and the photos
 * unless `keepPhotos`), in one transaction. Keeps `meta`, `syncState`, `keys`, the catalog, `foodCache` and diagnostics. Bumps the version of
 * every cleared store and posts `{type: 'tables'}` after commit, so live queries and the search worker refresh.
 */
export async function wipeSyncedStores(
  options: WipeOptions,
  db: CastironDb = getDb(),
): Promise<void> {
  const local: LocalStoreName[] = ['outbox', 'recordSeq', 'derived', 'foreign'];
  if (!options.keepPhotos) local.push('photos');
  await db.transaction('rw', [...SYNCED_TABLES, ...local, 'meta'], async () => {
    for (const name of SYNCED_TABLES) await syncedTable(db, name).clear();
    for (const name of local) await db.table(name).clear();
    await bumpTableVersions(db, SYNCED_TABLES);
    afterCommit(() => {
      resetVersionedReads();
      postData({ type: 'tables', tables: [...SYNCED_TABLES] });
    });
    if (!options.keepPhotos) await bumpLocalStores(db, ['photos']);
  });
  log('info', 'account', 'wipe', { keepPhotos: options.keepPhotos });
}

async function deleteUpcCaches(): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const names = await caches.keys();
    await Promise.allSettled(
      names.filter((name) => name.startsWith(UPC_CACHE_PREFIX)).map((name) => caches.delete(name)),
    );
  } catch {
    // Ignore missing or locked-down Cache Storage; the IndexedDB wipe is what matters.
  }
}

/**
 * Deletes the whole database (photos, `foodCache`, `derived`, `diagnostics` and `keys` included), every registered
 * `castiron.*` device key in `lib/storage.ts` `DEVICE_KEYS`, and every `upc-*` Cache Storage bucket (§5.3 "Sign out,
 * remove data"). The Workbox precache is kept so the app still loads offline. The key list comes from the registry, so
 * adding or removing a device key needs no change here. Other tabs get a `versionchange` event and show the reload
 * banner. The next start creates a new `nodeId`. Rejects when the database delete fails (the caller shows the error).
 */
export async function deleteDatabase(): Promise<void> {
  resetVersionedReads();
  closeDb();
  await Dexie.delete(DB_NAME);
  // removeStorage swallows the error where localStorage is missing or locked down; the database is what matters.
  for (const key of DEVICE_KEYS) removeStorage(key);
  await deleteUpcCaches();
  resetPersistenceRequest();
  resetBootSnapshot();
}
