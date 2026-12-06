/**
 * Food reads for the search worker and the nutrition screens (§2.1, §5). Worker-safe: no write path, no hooks.
 *
 * Custom foods, recipes and saved meals are synced tables; their live records are filtered and defaulted like every
 * read. Catalog and food-cache reads join them once B2's catalog schemas are in (phase 2 of B4a).
 */
import type { TableRecord } from '@castiron/core/schema';
import { getDb } from '../open.ts';
import type { CastironDb } from '../schema.ts';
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
