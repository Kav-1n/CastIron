import type { WhereClause } from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDerived, isDerivedFresh } from '../derived.ts';
import { getTableVersions } from '../meta.ts';
import type { CastironDb } from '../schema.ts';
import { put, remove } from '../write.ts';
import { freshDb, resetDatabase, testId, water } from '../test/helpers.ts';
import { listAll, listAllPaged } from './records.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

/** Seven water logs with ids out of insertion order, two of them deleted. */
async function seed(): Promise<void> {
  for (const n of [7, 3, 1, 6, 2, 5, 4]) {
    await put('waterLogs', water({ amount: { value: n * 100, unit: 'ml' } }, testId(1000 + n)), db);
  }
  await remove('waterLogs', testId(1002), db);
  await remove('waterLogs', testId(1006), db);
}

/** Calls `onFirst` once the first page of `table` was read, as the scan asks for the next page. */
function afterFirstPage(table: string, onFirst: () => void): void {
  const store = db.table(table);
  const original = store.where.bind(store) as (index: string) => WhereClause;
  let fired = false;
  const hooked = (index: string): WhereClause => {
    if (!fired) {
      fired = true;
      onFirst();
    }
    return original(index);
  };
  vi.spyOn(store, 'where').mockImplementation(hooked as unknown as typeof store.where);
}

describe('listAllPaged (PERF-K96b)', () => {
  it('returns the same live records as listAll, in id order, across page boundaries', async () => {
    await seed();
    const all = await listAll('waterLogs', db);
    expect(all.map((r) => r.id)).toEqual([1, 3, 4, 5, 7].map((n) => testId(1000 + n)));
    for (const size of [1, 2, 3, 5, 7, 8, 500]) {
      expect(await listAllPaged('waterLogs', db, size)).toEqual(all);
    }
  });

  it('returns nothing for an empty table', async () => {
    expect(await listAllPaged('waterLogs', db, 2)).toEqual([]);
  });

  it('lets a write queued during the scan run before the scan ends', async () => {
    await seed();
    const order: string[] = [];
    let write: Promise<unknown> = Promise.resolve();
    afterFirstPage('waterLogs', () => {
      write = put('waterLogs', water({}, testId(1100)), db).then(() => order.push('write'));
    });
    const rows = await listAllPaged('waterLogs', db, 2);
    order.push('read');
    await write;
    expect(order).toEqual(['write', 'read']);
    // The write landed after the first page and its id sorts last, so a later page saw it.
    expect(rows.map((r) => r.id)).toContain(testId(1100));
  });

  it('keeps getDerived conservative: a value read across a write between pages is stored as stale', async () => {
    await seed();
    afterFirstPage('waterLogs', () => {
      void put('waterLogs', water({}, testId(1101)), db);
    });
    const value = await getDerived(
      'k96b-paged',
      ['waterLogs'],
      1,
      async (d) => (await listAllPaged('waterLogs', d, 2)).length,
      db,
    );
    expect(value).toBe(6);
    const row = await db.derived.get('k96b-paged');
    expect(isDerivedFresh(row, 1, ['waterLogs'], await getTableVersions(db))).toBe(false);
    vi.restoreAllMocks();
    // The next read recomputes from current data and lands fresh and correct.
    expect(
      await getDerived(
        'k96b-paged',
        ['waterLogs'],
        1,
        async (d) => (await listAllPaged('waterLogs', d, 2)).length,
        db,
      ),
    ).toBe(6);
    const again = await db.derived.get('k96b-paged');
    expect(isDerivedFresh(again, 1, ['waterLogs'], await getTableVersions(db))).toBe(true);
  });
});
