import { loadCatalog, reloadCatalog, resetCatalogLoadState } from './catalogStatus.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { runCatalogLoad, type CatalogLoadOptions } from './catalog.ts';
import { catalogVersionKey } from './catalogExerciseList.ts';
import { getMeta, getTableVersions } from './meta.ts';
import type { CastironDb, CatalogFoodRow } from './schema.ts';
import {
  makeRelease as release,
  noPause,
  serveRelease as serve,
  type ServedRelease as Served,
} from './test/catalogFixtures.ts';
import { catalogFood, freshDb, resetDatabase } from './test/helpers.ts';

// PERF-K96d part 2: the row counts that heal a lost relaxed chunk (PERF-K96c) cost 41–55 ms on iphone-webkit with the
// full catalog at every start. Only the first start after a load that wrote a bundle needs them; once they match,
// `meta.catalog.countsVerified` records it and later starts skip them until the next such load.

const FOODS = 600;

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
  setLogSink(() => undefined);
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => undefined);
});

afterEach(async () => {
  resetCatalogLoadState();
  vi.restoreAllMocks();
  await resetDatabase();
});

function load(served: Served, extra: Partial<CatalogLoadOptions> = {}): Promise<string> {
  return runCatalogLoad({ db, fetch: serve(served).fetch, pause: noPause, ...extra });
}

function foods(count: number): CatalogFoodRow[] {
  return Array.from({ length: count }, (_, i) => catalogFood(100_000 + i));
}

/** Spies on the row count of both catalog stores. */
function spyCounts() {
  return [
    vi.spyOn(db.table('catalogFoods'), 'count'),
    vi.spyOn(db.table('catalogExercises'), 'count'),
  ] as const;
}

describe('catalog row counts on the first start after a load only (PERF-K96d)', () => {
  it('reads the counts on the first start after a load and records the match; later starts skip them', async () => {
    const served = await release({ foods: foods(FOODS) });
    expect(await load(served)).toBe('updated');
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBeUndefined();

    const [foodCount, exerciseCount] = spyCounts();
    expect(await load(served)).toBe('unchanged');
    expect(foodCount).toHaveBeenCalledTimes(1);
    expect(exerciseCount).toHaveBeenCalledTimes(1);
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBe(true);

    foodCount.mockClear();
    exerciseCount.mockClear();
    expect(await load(served)).toBe('unchanged');
    expect(await load(served)).toBe('unchanged');
    expect(foodCount).not.toHaveBeenCalled();
    expect(exerciseCount).not.toHaveBeenCalled();
  });

  it('repairs missing rows on manual reload even during a verified startup', async () => {
    const served = await release({ foods: foods(FOODS) });
    const options = { db, fetch: serve(served).fetch, pause: noPause };
    await loadCatalog(options);
    await loadCatalog(options);
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBe(true);
    await db.catalogFoods.where(':id').aboveOrEqual('usda:100400').delete();
    expect(await db.catalogFoods.count()).toBe(400);
    const [foodCount, exerciseCount] = spyCounts();
    expect(await loadCatalog(options)).toBe('unchanged');
    expect(foodCount).not.toHaveBeenCalled();
    expect(exerciseCount).not.toHaveBeenCalled();
    const startup = loadCatalog(options);
    const manual = reloadCatalog(options);
    expect(await startup).toBe('unchanged');
    expect(await manual).toBe('updated');
    expect(foodCount).toHaveBeenCalledTimes(1);
    expect(exerciseCount).toHaveBeenCalledTimes(1);
    expect(await db.catalogFoods.count()).toBe(FOODS);
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBeUndefined();
  });

  it('clears the flag on a load that writes a bundle, so the next start counts again', async () => {
    expect(await load(await release({ foods: foods(FOODS) }))).toBe('updated');
    expect(await load(await release({ foods: foods(FOODS) }))).toBe('unchanged');
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBe(true);

    const next = await release({ foods: foods(FOODS - 1), release: '2026-11-30' });
    expect(await load(next)).toBe('updated');
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBeUndefined();

    const [foodCount] = spyCounts();
    expect(await load(next)).toBe('unchanged');
    expect(foodCount).toHaveBeenCalledTimes(1);
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBe(true);
  });

  it('still reloads a bundle with missing rows on the first start after a load, and verifies after the heal', async () => {
    const served = await release({ foods: foods(FOODS) });
    expect(await load(served)).toBe('updated');
    // A crash kept the meta.catalog swap and lost the last chunk.
    await db.catalogFoods.where(':id').aboveOrEqual('usda:100400').delete();
    const logs: LogEntry[] = [];
    setLogSink((entry) => logs.push(entry));

    expect(await load(served)).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(FOODS);
    const updated = logs.find((e) => e.area === 'catalog' && e.code === 'updated');
    expect(updated?.data).toMatchObject({ foods: FOODS, foodsReason: 'count' });
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBeUndefined();

    expect(await load(served)).toBe('unchanged');
    expect((await getMeta(db, 'catalog'))?.countsVerified).toBe(true);
  });

  it('records the match after a release-only change that wrote no bundle', async () => {
    const rows = foods(FOODS);
    expect(await load(await release({ foods: rows }))).toBe('updated');
    const [foodCount] = spyCounts();
    expect(await load(await release({ foods: rows, release: '2026-11-30' }))).toBe('updated');
    expect(foodCount).toHaveBeenCalledTimes(1);
    const catalog = await getMeta(db, 'catalog');
    expect(catalog?.release).toBe('2026-11-30');
    expect(catalog?.countsVerified).toBe(true);
  });

  it('writes the flag in a meta-only transaction with the default durability, and changes no catalog version', async () => {
    const served = await release({ foods: foods(FOODS) });
    expect(await load(served)).toBe('updated');
    const before = await getMeta(db, 'catalog');
    const versions = await getTableVersions(db);

    const seen: { stores: string[]; durability: unknown }[] = [];
    type NativeTransaction = (
      this: IDBDatabase,
      ...args: Parameters<IDBDatabase['transaction']>
    ) => IDBTransaction;
    const transaction = Object.getOwnPropertyDescriptor(IDBDatabase.prototype, 'transaction')
      ?.value as NativeTransaction;
    vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (
      this: IDBDatabase,
      ...args: Parameters<NativeTransaction>
    ) {
      const [stores, mode, options] = args;
      if (mode === 'readwrite') {
        seen.push({
          stores: (typeof stores === 'string' ? [stores] : [...stores]).sort(),
          durability: options?.durability,
        });
      }
      return transaction.apply(this, args);
    });
    // Dexie binds the native `transaction` when it opens, so the spy goes in before a reopen.
    db.close();
    await db.open();

    expect(await load(served)).toBe('unchanged');
    expect(seen).toEqual([{ stores: ['meta'], durability: undefined }]);
    const after = await getMeta(db, 'catalog');
    expect(after?.countsVerified).toBe(true);
    // The screens' catalog lists follow this key, so the flag write re-reads no catalog (part 1).
    expect(catalogVersionKey(after)).toBe(catalogVersionKey(before));
    expect(await getTableVersions(db)).toEqual(versions);
  });
});
