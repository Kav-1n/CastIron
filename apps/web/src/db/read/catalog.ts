/**
 * Catalog reads (ARCHITECTURE §11) for the search worker, the food and exercise screens and derived caches.
 * Worker-safe: no write path, no hooks. The rows are B2's validated `CatalogFood` and `CatalogExercise` objects,
 * written by the catalog loader (`db/catalog.ts`); `meta.tableVersions.catalogFoods`/`catalogExercises` change
 * whenever a load changed them, and `{type: 'tables'}` on `castiron-data` announces it.
 */
import { getDb } from '../open.ts';
import type { CastironDb, CatalogExerciseRow, CatalogFoodRow } from '../schema.ts';

/** One catalog food by key (`usda:<fdcId>`), or `undefined`. */
export function getCatalogFood(
  key: string,
  db: CastironDb = getDb(),
): Promise<CatalogFoodRow | undefined> {
  return db.catalogFoods.get(key);
}

/** Catalog foods by key, in the order asked (`undefined` for a missing key). One `bulkGet`. */
export function getCatalogFoods(
  keys: readonly string[],
  db: CastironDb = getDb(),
): Promise<(CatalogFoodRow | undefined)[]> {
  return db.catalogFoods.bulkGet([...keys]);
}

/** Every catalog food, in key order (the search worker builds its index from this). */
export function listCatalogFoods(db: CastironDb = getDb()): Promise<CatalogFoodRow[]> {
  return db.catalogFoods.toArray();
}

/** How many catalog foods are stored. */
export function countCatalogFoods(db: CastironDb = getDb()): Promise<number> {
  return db.catalogFoods.count();
}

/** One catalog exercise by id (`fx:<id>`), or `undefined`. */
export function getCatalogExercise(
  id: string,
  db: CastironDb = getDb(),
): Promise<CatalogExerciseRow | undefined> {
  return db.catalogExercises.get(id);
}

/** Catalog exercises by id, in the order asked (`undefined` for a missing id). One `bulkGet`. */
export function getCatalogExercises(
  ids: readonly string[],
  db: CastironDb = getDb(),
): Promise<(CatalogExerciseRow | undefined)[]> {
  return db.catalogExercises.bulkGet([...ids]);
}

/** Every catalog exercise, in id order. */
export function listCatalogExercises(db: CastironDb = getDb()): Promise<CatalogExerciseRow[]> {
  return db.catalogExercises.toArray();
}

/** How many catalog exercises are stored. */
export function countCatalogExercises(db: CastironDb = getDb()): Promise<number> {
  return db.catalogExercises.count();
}
