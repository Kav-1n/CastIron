/**
 * Whole-table reads kept for one table version (PERF-K96d), for derived computes that join the user's history with
 * the catalog.
 *
 * A catalog load swaps `meta.catalog` and bumps `meta.tableVersions.catalogExercises` within seconds of the app's
 * start, and every derived value whose inputs include the catalog then recomputes. Without this, each recompute read
 * the whole history again (`sets`, `workouts`, …) although only the catalog had changed, and a set saved meanwhile
 * waited behind those reads. Here the rows of a whole-table read are kept, keyed by the table's
 * `meta.tableVersions` entry, for {@link VERSIONED_READ_TTL_MS}: a recompute within that time whose history tables
 * still have the same versions joins the new catalog with the kept rows in memory.
 *
 * Changes to live rows bump the version. Purging tombstones needs no bump because listAll excludes them.
 * The next call after a live change sees a new version and reads again. The version is read before the rows, so a
 * write that lands between the two only makes the kept rows newer than their version, never older.
 */
import type { TableName, TableRecord } from '@castiron/core/schema';
import { getTableVersions } from './meta.ts';
import { getDb } from './open.ts';
import type { CastironDb } from './schema.ts';
import { listAll } from './read/records.ts';

/** How long a whole-table read is kept (the boot's catalog load swaps well within this, PERF-K96c). */
export const VERSIONED_READ_TTL_MS = 60_000;

interface Kept {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly db: CastironDb;
  readonly version: number;
  readonly rows: Promise<readonly unknown[]>;
}

const kept = new Map<string, Kept>();

/**
 * The live records of `table` (as {@link listAll}, or `read` such as `listAllPaged`), served from the read kept for
 * the table's current version when there is one. Returns a fresh array each call; the records are shared, so callers
 * must not mutate them.
 */
export async function listAllVersioned<T extends TableName>(
  table: T,
  db: CastironDb = getDb(),
  read: (table: T, db: CastironDb) => Promise<TableRecord<T>[]> = listAll,
): Promise<TableRecord<T>[]> {
  const version = (await getTableVersions(db))[table] ?? 0;
  const hit = kept.get(table);
  if (hit?.db === db && hit.version === version) {
    return [...((await hit.rows) as readonly TableRecord<T>[])];
  }
  const rows = read(table, db);
  if (hit) clearTimeout(hit.timer);
  const forget = (): void => {
    if (kept.get(table) === entry) kept.delete(table);
  };
  const entry: Kept = { db, version, rows, timer: setTimeout(forget, VERSIONED_READ_TTL_MS) };
  kept.set(table, entry);
  try {
    return [...((await entry.rows) as readonly TableRecord<T>[])];
  } catch (error) {
    clearTimeout(entry.timer);
    forget();
    throw error;
  }
}

/** Release both cache and timer references when device data is removed. */
export function resetVersionedReads(): void {
  for (const entry of kept.values()) clearTimeout(entry.timer);
  kept.clear();
}

/** For tests: observe eviction independently of database and version changes. */
export function keptReadCount(): number {
  return kept.size;
}
