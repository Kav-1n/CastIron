/**
 * Food reads for the search worker and the nutrition screens (§2.1, §5). Worker-safe: no write path, no hooks.
 *
 * Custom foods, recipes and saved meals are synced tables; their live records are filtered and defaulted like every
 * read. The `foodCache` reads below see UPC-shard and Open Food Facts foods (writes are in `db/foodCache.ts`); catalog
 * reads are in `./catalog.ts`.
 */
import type { TableRecord } from '@castiron/core/schema';
import { getDb } from '../open.ts';
import type { CastironDb, FoodCacheRow } from '../schema.ts';
import { getRecord, listAll, listByIndex } from './records.ts';

export type CustomFood = TableRecord<'customFoods'>;
export type Recipe = TableRecord<'recipes'>;
export type SavedMeal = TableRecord<'savedMeals'>;

/** Every live custom food. */
export function listCustomFoods(db: CastironDb = getDb()): Promise<CustomFood[]> {
  return listAll('customFoods', db);
}

/** One live custom food by id. */
export function getCustomFood(
  id: string,
  db: CastironDb = getDb(),
): Promise<CustomFood | undefined> {
  return getRecord('customFoods', id, db);
}

/** Live custom foods with this GTIN-14 (usually one; two devices may each have created one). */
export function findCustomFoodsByBarcode(
  gtin14: string,
  db: CastironDb = getDb(),
): Promise<CustomFood[]> {
  return listByIndex('customFoods', 'barcode', { equals: gtin14 }, {}, db);
}

/** Every live recipe. */
export function listRecipes(db: CastironDb = getDb()): Promise<Recipe[]> {
  return listAll('recipes', db);
}

export function getRecipe(id: string, db: CastironDb = getDb()): Promise<Recipe | undefined> {
  return getRecord('recipes', id, db);
}

/** Every live saved meal. */
export function listSavedMeals(db: CastironDb = getDb()): Promise<SavedMeal[]> {
  return listAll('savedMeals', db);
}

export function getSavedMeal(id: string, db: CastironDb = getDb()): Promise<SavedMeal | undefined> {
  return getRecord('savedMeals', id, db);
}

/** One cached food by key, or `undefined`. A read never touches `lastUsedAt`; call `touchFoodCache` on use. */
export function getFoodCache(
  key: string,
  db: CastironDb = getDb(),
): Promise<FoodCacheRow | undefined> {
  return db.foodCache.get(key);
}

/**
 * Every cached food, for the search index (the cache is an LRU of at most 5,000 rows, §5.1). Like every read it never
 * touches `lastUsedAt`.
 */
export function listFoodCache(db: CastironDb = getDb()): Promise<FoodCacheRow[]> {
  return db.foodCache.toArray();
}

/**
 * The cached food found by this GTIN-14, or `undefined`. When several rows share the GTIN (a UPC-shard item and an
 * Open Food Facts product), the most recently used one wins.
 */
export async function getFoodCacheByGtin(
  gtin14: string,
  db: CastironDb = getDb(),
): Promise<FoodCacheRow | undefined> {
  const rows = await db.foodCache.where('gtin').equals(gtin14).toArray();
  let best: FoodCacheRow | undefined;
  for (const row of rows) if (best === undefined || row.lastUsedAt > best.lastUsedAt) best = row;
  return best;
}
