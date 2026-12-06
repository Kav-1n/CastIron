/**
 * `foodCache` writes (ARCHITECTURE §5.1): UPC-shard and Open Food Facts foods the user has looked up, kept as an LRU
 * of {@link FOOD_CACHE_MAX} rows by `lastUsedAt`. Local-only: nothing here stamps or enqueues.
 *
 * Every write bumps `meta.tableVersions.foodCache` in its transaction and, after it commits, posts
 * `{type: 'tables', tables: ['foodCache']}` on `castiron-data`, so the search worker and other tabs refresh.
 * Reads (`getFoodCache`, `getFoodCacheByGtin`) are in `read/foods.ts`; the daily trim is in housekeeping.
 */
import { FOOD_CACHE_MAX } from './housekeeping.ts';
import { bumpLocalStores } from './meta.ts';
import { getDb } from './open.ts';
import type { CastironDb, FoodCacheFood, FoodCacheRow } from './schema.ts';

export interface FoodCacheInput {
  /** The cache key, for example `upc:<gtin14>` or `off:<gtin14>`. */
  readonly key: string;
  /** The GTIN-14 the food was found by (B1b's `normalizeGtin`), or null. */
  readonly gtin: string | null;
  readonly food: FoodCacheFood;
  /** When the food was fetched (epoch ms). Default: now. */
  readonly fetchedAt?: number;
}

export interface FoodCacheWriteOptions {
  readonly now?: number;
  /** The LRU size. Default {@link FOOD_CACHE_MAX}. */
  readonly max?: number;
}

/**
 * Stores (or replaces) a cached food, marks it used now, and drops the least recently used rows beyond the LRU size,
 * all in one transaction. Returns the stored row.
 */
export async function putFoodCache(
  input: FoodCacheInput,
  options: FoodCacheWriteOptions = {},
  db: CastironDb = getDb(),
): Promise<FoodCacheRow> {
  const now = options.now ?? Date.now();
  const max = Math.max(1, options.max ?? FOOD_CACHE_MAX);
  const row: FoodCacheRow = {
    key: input.key,
    gtin: input.gtin,
    food: input.food,
    fetchedAt: input.fetchedAt ?? now,
    lastUsedAt: now,
  };
  await db.transaction('rw', ['foodCache', 'meta'], async () => {
    await db.foodCache.put(row);
    const count = await db.foodCache.count();
    if (count > max) {
      const oldest = await db.foodCache
        .orderBy('lastUsedAt')
        .filter((r) => r.key !== row.key)
        .limit(count - max)
        .primaryKeys();
      await db.foodCache.bulkDelete(oldest);
    }
    await bumpLocalStores(db, ['foodCache']);
  });
  return row;
}

/**
 * Marks a cached food as used now (it moves to the back of the LRU). Resolves `false`, writing nothing, when the key
 * isn't cached.
 */
export async function touchFoodCache(
  key: string,
  now: number = Date.now(),
  db: CastironDb = getDb(),
): Promise<boolean> {
  return db.transaction('rw', ['foodCache', 'meta'], async () => {
    const updated = await db.foodCache.update(key, { lastUsedAt: now });
    if (updated === 0) return false;
    await bumpLocalStores(db, ['foodCache']);
    return true;
  });
}

/**
 * Removes every cached food (B8's Diagnostics "Clear caches") and resolves how many rows it deleted. Like the other
 * writes it bumps `meta.tableVersions.foodCache` and posts `tables`; an already empty cache writes nothing.
 */
export async function clearFoodCache(db: CastironDb = getDb()): Promise<number> {
  return db.transaction('rw', ['foodCache', 'meta'], async () => {
    const count = await db.foodCache.count();
    if (count === 0) return 0;
    await db.foodCache.clear();
    await bumpLocalStores(db, ['foodCache']);
    return count;
  });
}

/** Removes one cached food. Resolves `false`, writing nothing, when the key isn't cached. */
export async function deleteFoodCache(key: string, db: CastironDb = getDb()): Promise<boolean> {
  return db.transaction('rw', ['foodCache', 'meta'], async () => {
    if ((await db.foodCache.get(key)) === undefined) return false;
    await db.foodCache.delete(key);
    await bumpLocalStores(db, ['foodCache']);
    return true;
  });
}
