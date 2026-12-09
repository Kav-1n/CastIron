/**
 * Generic read helpers for synced tables (ARCHITECTURE §5). Worker-safe: they import only the schema and the
 * handle, never the write path (§2.1), so the search worker may use them.
 *
 * Every helper filters tombstones in JavaScript (there are no HLC or `deleted` indexes, §5.1) and applies the
 * table's read-time defaults (§4.7) to each record.
 */
import Dexie, { type Collection, type IndexableType } from 'dexie';
import { applyDefaults, type TableName, type TableRecord } from '@castiron/core/schema';
import { getDb } from '../open.ts';
import { syncedTable, type CastironDb } from '../schema.ts';

/** Synced tables with a `day` index. */
export type DayIndexedTable =
  'diaryEntries' | 'waterLogs' | 'dayStatus' | 'bodyMetrics' | 'workouts';

/** A range for {@link listByIndex}. */
export type IndexRange =
  | { readonly equals: IndexableType }
  | {
      readonly between: readonly [IndexableType, IndexableType];
      /** Include the upper bound. Default true. */
      readonly includeUpper?: boolean;
    };

export interface ListOptions {
  /** Return the newest/highest index values first. */
  readonly reverse?: boolean;
  /** At most this many live records. */
  readonly limit?: number;
}

/** The live, defaulted form of a stored record, or null for a tombstone. */
export function liveRecord<T extends TableName>(
  table: T,
  record: TableRecord<T> | undefined,
): TableRecord<T> | null {
  if (record === undefined || record.deleted) return null;
  return applyDefaults(table, record);
}

function live<T extends TableName>(table: T, records: readonly TableRecord<T>[]): TableRecord<T>[] {
  const out: TableRecord<T>[] = [];
  for (const record of records) {
    if (!record.deleted) out.push(applyDefaults(table, record));
  }
  return out;
}

async function collect<T extends TableName>(
  table: T,
  collection: Collection<TableRecord<T>, string>,
  options: ListOptions,
): Promise<TableRecord<T>[]> {
  let c = options.reverse === true ? collection.reverse() : collection;
  if (options.limit !== undefined) {
    // Filter before the limit, so tombstones don't use up the limit.
    c = c.filter((r) => !r.deleted).limit(options.limit);
  }
  // Without a limit, skip the Dexie filter: it forces a row-by-row cursor, while a plain range uses one getAll()
  // (7-9x faster in the §16 heavy-profile check). live() drops the tombstones either way.
  return live(table, await c.toArray());
}

/** One live record by id, or `undefined` (missing or tombstoned). */
export async function getRecord<T extends TableName>(
  table: T,
  id: string,
  db: CastironDb = getDb(),
): Promise<TableRecord<T> | undefined> {
  return liveRecord(table, await syncedTable(db, table).get(id)) ?? undefined;
}

/** Several live records by id, in the order of `ids` (`undefined` for missing or tombstoned ones). */
export async function getRecords<T extends TableName>(
  table: T,
  ids: readonly string[],
  db: CastironDb = getDb(),
): Promise<(TableRecord<T> | undefined)[]> {
  const rows = await syncedTable(db, table).bulkGet([...ids]);
  return rows.map((r) => liveRecord(table, r) ?? undefined);
}

/** Live records whose `index` equals a value or lies in a range, in index order. */
export async function listByIndex<T extends TableName>(
  table: T,
  index: string,
  range: IndexRange,
  options: ListOptions = {},
  db: CastironDb = getDb(),
): Promise<TableRecord<T>[]> {
  const where = syncedTable(db, table).where(index);
  const collection =
    'equals' in range
      ? where.equals(range.equals)
      : where.between(range.between[0], range.between[1], true, range.includeUpper ?? true);
  return collect(table, collection, options);
}

function dayCollection<T extends DayIndexedTable>(
  db: CastironDb,
  table: T,
  from: string,
  to: string,
): Collection<TableRecord<T>, string> {
  const tbl = syncedTable(db, table);
  if (table === 'diaryEntries') {
    // Diary entries come in log order within a day, through the [day+loggedAt] index.
    return tbl
      .where('[day+loggedAt]')
      .between([from, Dexie.minKey], [to, Dexie.maxKey], true, true);
  }
  return tbl.where('day').between(from, to, true, true);
}

/** Live records of one day (diary entries in `loggedAt` order). */
export async function listByDay<T extends DayIndexedTable>(
  table: T,
  day: string,
  options: ListOptions = {},
  db: CastironDb = getDb(),
): Promise<TableRecord<T>[]> {
  return collect(table, dayCollection(db, table, day, day), options);
}

/** Live records of the days `from`..`to` inclusive, in day order (one indexed query). */
export async function listByDayRange<T extends DayIndexedTable>(
  table: T,
  from: string,
  to: string,
  options: ListOptions = {},
  db: CastironDb = getDb(),
): Promise<TableRecord<T>[]> {
  if (from > to) return [];
  return collect(table, dayCollection(db, table, from, to), options);
}

/** Every live record of a table, in id order. For small tables (routines, programs, custom foods). */
export async function listAll<T extends TableName>(
  table: T,
  db: CastironDb = getDb(),
): Promise<TableRecord<T>[]> {
  return live(table, await syncedTable(db, table).toArray());
}

/** Rows per read of {@link listAllPaged}. */
export const LIST_PAGE_SIZE = 500;

/**
 * The same records as {@link listAll}, in id order, read in pages of {@link LIST_PAGE_SIZE} rows by primary key, each
 * in its own short read-only transaction. A write queued behind one page runs before the next page starts, so a
 * large table (tens of thousands of sets) never holds a ticked set's save for the whole scan (PERF-K96b).
 *
 * Not a snapshot: a write that lands between pages shows only in the pages read after it. Use it only where the
 * caller recorded the table versions before reading, so such a result is stored as stale (`getDerived`), never in a
 * live query.
 */
export async function listAllPaged<T extends TableName>(
  table: T,
  db: CastironDb = getDb(),
  pageSize: number = LIST_PAGE_SIZE,
): Promise<TableRecord<T>[]> {
  const store = syncedTable(db, table);
  const out: TableRecord<T>[] = [];
  let after: string | null = null;
  for (;;) {
    const from: string | null = after;
    const page: TableRecord<T>[] = await (
      from === null ? store.orderBy(':id') : store.where(':id').above(from)
    )
      .limit(pageSize)
      .toArray();
    out.push(...live(table, page));
    const last = page.at(-1);
    if (last === undefined || page.length < pageSize) return out;
    after = last.id;
  }
}

/** The number of live records of a table. Reads every row (tombstones are filtered in JavaScript). */
export async function countLive(table: TableName, db: CastironDb = getDb()): Promise<number> {
  return syncedTable(db, table)
    .filter((r) => !r.deleted)
    .count();
}
