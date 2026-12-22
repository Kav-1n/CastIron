import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLogSink, type LogEntry } from '../lib/log.ts';
import { CATALOG_CHUNK_SIZE, runCatalogLoad, type CatalogLoadOptions } from './catalog.ts';
import { getMeta, getTableVersions } from './meta.ts';
import type { CastironDb, CatalogExerciseRow, CatalogFoodRow } from './schema.ts';
import {
  makeRelease as release,
  noPause,
  serveRelease as serve,
  type ServedRelease as Served,
} from './test/catalogFixtures.ts';
import { catalogExercise, catalogFood, freshDb, resetDatabase, water } from './test/helpers.ts';
import { put } from './write.ts';

// PERF-K96c: a set the user ticks while the first-boot catalog load runs waits for the catalog write ahead of it, so
// the food chunks are short, cost no extra flush each, and a user write still lands in the middle of the load. These
// tests sit beside catalog.test.ts, which keeps the loader's results covered unchanged.

/** More than one food chunk at the default size. */
const FOODS = 600;

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
  setLogSink(() => undefined);
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await resetDatabase();
});

function load(served: Served, extra: Partial<CatalogLoadOptions> = {}): Promise<string> {
  return runCatalogLoad({ db, fetch: serve(served).fetch, pause: noPause, ...extra });
}

/** `count` foods with keys of equal length, so their key order (the bundle's required order) is numeric. */
function foods(count: number): CatalogFoodRow[] {
  return Array.from({ length: count }, (_, i) => catalogFood(100_000 + i));
}

function exercises(count: number): CatalogExerciseRow[] {
  return Array.from({ length: count }, (_, i) =>
    catalogExercise(`fx:Lift_${String(i).padStart(4, '0')}`),
  );
}

/** Records the row count of every `bulkPut` and `bulkDelete` the loader makes on `store`. */
function recordWrites(store: 'catalogFoods' | 'catalogExercises'): {
  puts: number[];
  deletes: number[];
} {
  const table = db.table<object, string>(store);
  const bulkPut = table.bulkPut.bind(table);
  const bulkDelete = table.bulkDelete.bind(table);
  const seen = { puts: [] as number[], deletes: [] as number[] };
  vi.spyOn(table, 'bulkPut').mockImplementation((...args: Parameters<typeof bulkPut>) => {
    seen.puts.push(args[0].length);
    return bulkPut(...args);
  });
  vi.spyOn(table, 'bulkDelete').mockImplementation((keys) => {
    seen.deletes.push(keys.length);
    return bulkDelete(keys);
  });
  return seen;
}

/** Records how many keys each `primaryKeys()` read of catalog foods returns, in call order. */
function recordFoodKeyReads(): number[] {
  const proto = Object.getPrototypeOf(db.catalogFoods.toCollection()) as {
    primaryKeys: (...args: unknown[]) => Promise<unknown[]>;
  };
  const primaryKeys = proto.primaryKeys;
  const reads: number[] = [];
  vi.spyOn(proto, 'primaryKeys').mockImplementation(async function (
    this: unknown,
    ...args: unknown[]
  ) {
    const keys = await primaryKeys.apply(this, args);
    if (keys.every((key) => typeof key === 'string' && key.startsWith('usda:'))) {
      reads.push(keys.length);
    }
    return keys;
  });
  return reads;
}

describe('catalog chunks (PERF-K96c)', () => {
  it('writes the foods in transactions of at most 400 rows by default, and the exercises in one', async () => {
    expect(CATALOG_CHUNK_SIZE).toEqual({ foods: 400, exercises: 2000 });
    const food = recordWrites('catalogFoods');
    const exercise = recordWrites('catalogExercises');

    expect(await load(await release({ foods: foods(FOODS), exercises: exercises(300) }))).toBe(
      'updated',
    );
    expect(food.puts).toEqual([400, 200]);
    expect(exercise.puts).toEqual([300]);
    expect(await db.catalogFoods.count()).toBe(FOODS);
    expect(await db.catalogExercises.count()).toBe(300);
  });

  it('deletes exactly the rows a release dropped when the stored keys span several pages', async () => {
    expect(await load(await release({ foods: foods(FOODS) }))).toBe('updated');
    // Chunks of 25 rows read the stored keys in pages of 200: drop one key in each page, the key that ends the first
    // page (a page that started at it again would list it twice), and the very last one.
    const dropped = new Set([
      'usda:100006',
      'usda:100199',
      'usda:100299',
      'usda:100519',
      'usda:100599',
    ]);
    const next = foods(FOODS).filter((row) => !dropped.has(row.key));
    const food = recordWrites('catalogFoods');
    const reads = recordFoodKeyReads();

    expect(
      await load(await release({ foods: next, release: '2026-11-30' }), { chunkSize: 25 }),
    ).toBe('updated');
    const keyReads = [...reads];
    expect(keyReads.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...keyReads)).toBeLessThanOrEqual(200);
    expect(keyReads.reduce((sum, n) => sum + n, 0)).toBe(FOODS);
    expect(food.deletes).toEqual([dropped.size]);
    const keys = await db.catalogFoods.toCollection().primaryKeys();
    expect(keys).toHaveLength(FOODS - dropped.size);
    expect(keys.filter((key) => dropped.has(key))).toEqual([]);
    expect(new Set(keys)).toEqual(new Set(next.map((row) => row.key)));
  });

  it('reloads a bundle whose rows went missing with its hash unchanged (a lost relaxed chunk)', async () => {
    const served = await release({ foods: foods(FOODS) });
    const counted = vi.spyOn(db.catalogFoods, 'count');
    expect(await load(served)).toBe('updated');
    // No meta.catalog yet: nothing to compare, so the first load reads no count.
    expect(counted).not.toHaveBeenCalled();

    // A crash kept the meta.catalog swap and lost the last chunk.
    await db.catalogFoods.where(':id').aboveOrEqual('usda:100400').delete();
    expect(await db.catalogFoods.count()).toBe(400);
    const logs: LogEntry[] = [];
    setLogSink((entry) => logs.push(entry));

    expect(await load(served)).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(FOODS);
    const updated = logs.find((e) => e.area === 'catalog' && e.code === 'updated');
    expect(updated?.data).toMatchObject({ validated: 1, foods: FOODS, foodsReason: 'count' });
    expect(updated?.data).not.toHaveProperty('exercisesReason');
    // Healed: the next load finds nothing to do.
    expect(await load(served)).toBe('unchanged');
  });

  it('reloads a bundle whose store holds rows the bundle does not have, and deletes them', async () => {
    const served = await release({ foods: foods(FOODS) });
    expect(await load(served)).toBe('updated');
    await db.catalogFoods.bulkPut([catalogFood(900_000), catalogFood(900_001)]);
    const logs: LogEntry[] = [];
    setLogSink((entry) => logs.push(entry));

    expect(await load(served)).toBe('updated');
    expect(await db.catalogFoods.count()).toBe(FOODS);
    expect(await db.catalogFoods.get('usda:900000')).toBeUndefined();
    const updated = logs.find((e) => e.area === 'catalog' && e.code === 'updated');
    expect(updated?.data).toMatchObject({ foods: FOODS, deleted: 2, foodsReason: 'count' });
  });

  it('names the hash as the reason when a bundle changed', async () => {
    expect(await load(await release({ foods: foods(FOODS) }))).toBe('updated');
    const logs: LogEntry[] = [];
    setLogSink((entry) => logs.push(entry));

    expect(await load(await release({ foods: foods(FOODS - 1) }))).toBe('updated');
    const updated = logs.find((e) => e.area === 'catalog' && e.code === 'updated');
    expect(updated?.data).toMatchObject({ foods: FOODS - 1, deleted: 1, foodsReason: 'hash' });
  });

  it('lands a user write made during the load, and still ends with the whole catalog swapped in', async () => {
    const served = await release({ foods: foods(FOODS) });
    const before = await getTableVersions(db);
    let write: Promise<{ id: string }> | null = null;
    const pause = (): Promise<void> => {
      // After the first food chunk, the user saves a water log, as a tick saves a set; the load does not wait for it.
      write ??= put('waterLogs', water());
      return Promise.resolve();
    };

    expect(await load(served, { pause })).toBe('updated');
    expect(write).not.toBeNull();
    const saved = await (write as unknown as Promise<{ id: string }>);
    expect((await db.waterLogs.get(saved.id))?.deleted).toBe(false);
    expect(await db.catalogFoods.count()).toBe(FOODS);

    const manifest = served.manifest as Record<string, { sha256: string }>;
    const catalog = await getMeta(db, 'catalog');
    expect(catalog?.hashes.foods).toBe(manifest.foods?.sha256);
    expect(catalog?.hashes.exercises).toBe(manifest.exercises?.sha256);
    const after = await getTableVersions(db);
    expect(after.catalogFoods ?? 0).toBeGreaterThan(before.catalogFoods ?? 0);
  });
});

describe('catalog write durability (PERF-K96c)', () => {
  /** The `durability` option of every native read-write transaction, with its stores. */
  function recordDurability(): { stores: string[]; durability: unknown }[] {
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
    return seen;
  }

  it('relaxes only the catalog stores’ writes; the meta swap and user writes keep the default', async () => {
    const served = await release({ foods: foods(FOODS) });
    // Dexie binds the native `transaction` when it opens, so the spy goes in before a reopen.
    const seen = recordDurability();
    db.close();
    await db.open();

    expect(await load(served)).toBe('updated');
    await put('waterLogs', water());

    const catalogWrites = seen.filter((t) => t.stores.every((s) => s.startsWith('catalog')));
    expect(catalogWrites.length).toBeGreaterThanOrEqual(3);
    expect(catalogWrites.every((t) => t.durability === 'relaxed')).toBe(true);
    const others = seen.filter((t) => !t.stores.every((s) => s.startsWith('catalog')));
    expect(others.some((t) => t.stores.includes('meta'))).toBe(true);
    expect(others.some((t) => t.stores.includes('waterLogs'))).toBe(true);
    expect(others.every((t) => t.durability !== 'relaxed')).toBe(true);
  });

  it('keeps the default for a write transaction that mixes a catalog store with another store', async () => {
    const seen = recordDurability();
    db.close();
    await db.open();

    await db.transaction('rw', ['catalogFoods', 'meta'], () => db.meta.get('catalog'));
    expect(seen).toEqual([{ stores: ['catalogFoods', 'meta'], durability: undefined }]);
  });
});
