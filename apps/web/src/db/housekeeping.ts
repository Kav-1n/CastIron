/**
 * Housekeeping (ARCHITECTURE §5.4): once a day, at idle, in one tab (Web Lock `castiron-housekeeping`).
 *
 * - Hard-deletes tombstones whose `deleted` unit HLC is more than {@link TOMBSTONE_TTL_DAYS} days old and that have
 *   no outbox row, and drops their `recordSeq` rows. Purging a tombstone changes no live read, so it bumps no table
 *   version (derived caches stay valid).
 * - Trims `foodCache` to {@link FOOD_CACHE_MAX} rows by `lastUsedAt` (bumping its version and posting `tables`) and
 *   `diagnostics` to 500.
 * - After an app-version change, retries the `foreign` rows through the callback B4b registers
 *   (`setForeignRetry`). Until a retry has run for the current version, `meta.lastAppVersion` is left alone, so the
 *   retry happens as soon as B4b registers.
 * - Writes `meta.housekeepingAt`.
 *
 * Without `navigator.locks` (very old browsers), it logs `housekeeping/lock.unavailable` and runs unlocked; every
 * step is idempotent, so two tabs running it at once only duplicate work.
 */
import { DELETED_UNIT, type Envelope, type TableRecord } from '@castiron/core/schema';
import { parseHlc } from '@castiron/core/sync';
import type { Table } from 'dexie';
import { errorCode, log } from '../lib/log.ts';
import { DIAGNOSTICS_MAX, trimDiagnostics } from './diagnostics.ts';
import { bumpLocalStores, DISMISSED_ORDERS_PREFIX, getMeta, setMeta } from './meta.ts';
import { getDb } from './open.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from './schema.ts';

export const HOUSEKEEPING_LOCK = 'castiron-housekeeping';
export const HOUSEKEEPING_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const TOMBSTONE_TTL_DAYS = 90;
export const TOMBSTONE_TTL_MS = TOMBSTONE_TTL_DAYS * 24 * 60 * 60 * 1000;
/**
 * Minimum age of a discarded workout before housekeeping sweeps its local `dismissedOrders` row.
 * Undo toasts default to 8 s (`ui/Toast.tsx`) but can be pinned indefinitely via `useToastPersistence`,
 * so 24 hours avoids racing any active Undo toast while reclaiming rows left behind by discarded workouts.
 */
export const DISCARDED_DISMISSAL_TTL_MS = 24 * 60 * 60 * 1000;
export const FOOD_CACHE_MAX = 5000;

/** Retries the `foreign` rows (B4b's pull apply step). Resolves when done. */
export type ForeignRetry = () => Promise<void>;

let foreignRetry: ForeignRetry | null = null;

/** B4b registers its `foreign` retry here (`null` unregisters). Until then the retry is a no-op. */
export function setForeignRetry(fn: ForeignRetry | null): void {
  foreignRetry = fn;
}

/**
 * Runs the registered `foreign` retry now (B8's Diagnostics). Resolves `true` when it ran, `false` when none is
 * registered. A failing retry rejects.
 */
export async function retryForeign(): Promise<boolean> {
  const fn = foreignRetry;
  if (fn === null) return false;
  await fn();
  return true;
}

/** The time a tombstone was deleted: its `deleted` unit HLC, else its record HLC; null when unreadable. */
export function deletedAt(record: Envelope): number | null {
  const hlc = Object.hasOwn(record.fieldHlc, DELETED_UNIT)
    ? record.fieldHlc[DELETED_UNIT]
    : record.hlc;
  if (hlc === undefined) return null;
  try {
    return parseHlc(hlc).ms;
  } catch {
    return null;
  }
}

/** True when `record` is a tombstone deleted before `cutoff`. */
function expiredTombstone(record: Envelope, cutoff: number): boolean {
  if (!record.deleted) return false;
  const at = deletedAt(record);
  return at !== null && at < cutoff;
}

/**
 * Rows {@link purgeTombstones} reads per read-only page; each page is one short transaction. IndexedDB runs one
 * origin's requests one after another, and a ticked set's save makes several round trips, each of which can wait for
 * one page (PERF-K96c): pages of 250 envelopes held a save for 60-100 ms on Chromium while the scan ran.
 */
export const PURGE_PAGE_SIZE = 50;

/** Lets other work (a set the user just ticked) take IndexedDB between two pages. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Deletes the `ids` that are still expired tombstones with no outbox row, and their `recordSeq` rows, in one short
 * read-write transaction. A row restored or queued since the scan is kept. Returns how many were deleted.
 */
async function deleteExpired(
  db: CastironDb,
  name: (typeof SYNCED_TABLES)[number],
  ids: readonly string[],
  cutoff: number,
): Promise<number> {
  return db.transaction('rw', [name, 'outbox', 'recordSeq'], async () => {
    const table = syncedTable(db, name) as unknown as Table<Envelope, string>;
    const [rows, queued] = await Promise.all([
      table.bulkGet([...ids]),
      db.outbox.bulkGet([...ids]),
    ]);
    const doomed = ids.filter((_, i) => {
      const row = rows[i];
      return row !== undefined && expiredTombstone(row, cutoff) && queued[i] === undefined;
    });
    if (doomed.length === 0) return 0;
    await table.bulkDelete(doomed);
    await db.recordSeq.bulkDelete(doomed);
    return doomed.length;
  });
}

/**
 * Hard-deletes the tombstones of every synced table deleted before `now - 90 days` that have no outbox row, and
 * their `recordSeq` rows. Returns how many records were purged.
 *
 * It never holds a long transaction (PERF-K96): a heavy profile has tens of thousands of sets, and one read-write
 * scan of `sets` made a ticked set's save wait up to 1.8 s. So it reads each table read-only in pages of
 * {@link PURGE_PAGE_SIZE} rows by primary key, yields between pages, and deletes a page's candidates in a short
 * read-write transaction that checks each one again (still an expired tombstone, still no outbox row).
 */
export async function purgeTombstones(now: number, db: CastironDb = getDb()): Promise<number> {
  const cutoff = now - TOMBSTONE_TTL_MS;
  let purged = 0;
  for (const name of SYNCED_TABLES) {
    const table = syncedTable(db, name) as unknown as Table<Envelope, string>;
    let after: string | null = null;
    for (;;) {
      const from: string | null = after;
      const page: Envelope[] = await db.transaction('r', [name], (): Promise<Envelope[]> =>
        (from === null ? table.orderBy(':id') : table.where(':id').above(from))
          .limit(PURGE_PAGE_SIZE)
          .toArray(),
      );
      const last = page.at(-1);
      if (last === undefined) break;
      after = last.id;
      const candidates = page.filter((r) => expiredTombstone(r, cutoff)).map((r) => r.id);
      if (candidates.length > 0) purged += await deleteExpired(db, name, candidates, cutoff);
      if (page.length < PURGE_PAGE_SIZE) break;
      await yieldToEventLoop();
    }
  }
  return purged;
}

/** Deletes the least recently used `foodCache` rows beyond `max`. Returns how many were deleted. */
export async function trimFoodCache(
  max: number = FOOD_CACHE_MAX,
  db: CastironDb = getDb(),
): Promise<number> {
  return db.transaction('rw', ['foodCache', 'meta'], async () => {
    const count = await db.foodCache.count();
    if (count <= max) return 0;
    const old = await db.foodCache
      .orderBy('lastUsedAt')
      .limit(count - max)
      .primaryKeys();
    await db.foodCache.bulkDelete(old);
    await bumpLocalStores(db, ['foodCache']);
    return old.length;
  });
}

/** The time a discarded workout ended: its `endedAt`, else its `g:lifecycle` or record HLC; null when unreadable. */
function discardedAt(workout: TableRecord<'workouts'>): number | null {
  if (typeof workout.endedAt === 'number' && Number.isFinite(workout.endedAt)) {
    return workout.endedAt;
  }
  const hlc = Object.hasOwn(workout.fieldHlc, 'g:lifecycle')
    ? workout.fieldHlc['g:lifecycle']
    : workout.hlc;
  if (hlc === undefined) return null;
  try {
    return parseHlc(hlc).ms;
  } catch {
    return null;
  }
}

/**
 * Deletes the `training.dismissedOrders.<workoutId>` rows (local-only `meta`, §5.1) whose workout no longer needs
 * them: hard-deleted/missing, deleted on another device (a tombstone), or discarded longer than
 * {@link DISCARDED_DISMISSAL_TTL_MS} ago. Active, recently discarded (still within the Undo window), and completed
 * workouts (whose dismissed rows are still consulted when editing a completed session) are kept. Returns how many
 * rows were deleted.
 */
export async function sweepDismissedOrders(
  db: CastironDb = getDb(),
  now: number = Date.now(),
): Promise<number> {
  const discardCutoff = now - DISCARDED_DISMISSAL_TTL_MS;
  return db.transaction('rw', ['workouts', 'meta'], async () => {
    const keys = (await db.meta.where('key').startsWith(DISMISSED_ORDERS_PREFIX).primaryKeys()).map(
      String,
    );
    if (keys.length === 0) return 0;
    const workouts = await db.workouts.bulkGet(
      keys.map((k) => k.slice(DISMISSED_ORDERS_PREFIX.length)),
    );
    const orphaned = keys.filter((_, i) => {
      const workout: (typeof workouts)[number] | undefined = workouts[i];
      if (workout === undefined || workout.deleted) return true;
      if (workout.status === 'discarded') {
        const at = discardedAt(workout);
        return at !== null && at < discardCutoff;
      }
      return false;
    });
    if (orphaned.length === 0) return 0;
    await db.meta.bulkDelete(orphaned);
    return orphaned.length;
  });
}

async function retryForeignIfNewVersion(appVersion: string, db: CastironDb): Promise<boolean> {
  const last = await getMeta(db, 'lastAppVersion');
  if (last === appVersion) return false;
  const pending = await db.foreign.count();
  if (pending > 0) {
    if (foreignRetry === null) return false;
    await foreignRetry();
  }
  await setMeta(db, 'lastAppVersion', appVersion);
  return pending > 0;
}

export interface HousekeepingOptions {
  /** The running app version (for the `foreign` retry). */
  readonly appVersion: string;
  /** Run even if it ran less than a day ago. */
  readonly force?: boolean;
  /** For tests. */
  readonly now?: number;
}

export type HousekeepingResult =
  | { readonly status: 'notDue' }
  | { readonly status: 'locked' }
  | {
      readonly status: 'ran';
      readonly purged: number;
      readonly foodCacheTrimmed: number;
      readonly diagnosticsTrimmed: number;
      readonly dismissalsSwept: number;
      readonly foreignRetried: boolean;
    };

async function runSteps(options: HousekeepingOptions, db: CastironDb): Promise<HousekeepingResult> {
  const now = options.now ?? Date.now();
  const last = await getMeta(db, 'housekeepingAt');
  if (
    options.force !== true &&
    typeof last === 'number' &&
    now - last < HOUSEKEEPING_INTERVAL_MS &&
    now >= last
  ) {
    return { status: 'notDue' };
  }
  const purged = await purgeTombstones(now, db);
  const foodCacheTrimmed = await trimFoodCache(FOOD_CACHE_MAX, db);
  const diagnosticsTrimmed = await trimDiagnostics(db, DIAGNOSTICS_MAX);
  const dismissalsSwept = await sweepDismissedOrders(db, now);
  let foreignRetried = false;
  try {
    foreignRetried = await retryForeignIfNewVersion(options.appVersion, db);
  } catch (err) {
    log('warn', 'housekeeping', 'foreign.failed', { error: errorCode(err) });
  }
  await setMeta(db, 'housekeepingAt', now);
  log('info', 'housekeeping', 'done', {
    purged,
    foodCacheTrimmed,
    diagnosticsTrimmed,
    dismissalsSwept,
    foreignRetried,
  });
  return {
    status: 'ran',
    purged,
    foodCacheTrimmed,
    diagnosticsTrimmed,
    dismissalsSwept,
    foreignRetried,
  };
}

/**
 * Runs housekeeping if it is due (or `force`), under the Web Lock in one tab: another tab holding the lock makes
 * this call resolve `locked` at once. Never rejects: a failure is logged and resolves `ran` only if it finished.
 */
export async function runHousekeeping(
  options: HousekeepingOptions,
  db: CastironDb = getDb(),
): Promise<HousekeepingResult | { readonly status: 'failed' }> {
  try {
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (typeof locks?.request !== 'function') {
      log('warn', 'housekeeping', 'lock.unavailable');
      return await runSteps(options, db);
    }
    return await locks.request(HOUSEKEEPING_LOCK, { ifAvailable: true }, async (lock) =>
      lock === null ? ({ status: 'locked' } as const) : runSteps(options, db),
    );
  } catch (err) {
    log('error', 'housekeeping', 'failed', { error: errorCode(err) });
    return { status: 'failed' };
  }
}
