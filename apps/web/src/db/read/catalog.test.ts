import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CastironDb } from '../schema.ts';
import { catalogExercise, catalogFood, freshDb, resetDatabase } from '../test/helpers.ts';
import {
  countCatalogExercises,
  countCatalogFoods,
  getCatalogExercise,
  getCatalogExercises,
  getCatalogFood,
  getCatalogFoods,
  listCatalogExercises,
  listCatalogFoods,
} from './catalog.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
  await db.catalogFoods.bulkPut([catalogFood(20), catalogFood(3)]);
  await db.catalogExercises.bulkPut([catalogExercise('fx:Squat'), catalogExercise('fx:Bench')]);
});

afterEach(async () => {
  await resetDatabase();
});

describe('catalog reads', () => {
  it('reads catalog foods by key, in bulk, in key order and by count', async () => {
    expect((await getCatalogFood('usda:3', db))?.fdcId).toBe(3);
    expect(await getCatalogFood('usda:404', db)).toBeUndefined();
    expect(
      (await getCatalogFoods(['usda:20', 'usda:404', 'usda:3'], db)).map((f) => f?.fdcId),
    ).toEqual([20, undefined, 3]);
    expect((await listCatalogFoods(db)).map((f) => f.key)).toEqual(['usda:20', 'usda:3']);
    expect(await countCatalogFoods(db)).toBe(2);
  });

  it('reads catalog exercises by id, in bulk, in id order and by count', async () => {
    expect((await getCatalogExercise('fx:Squat'))?.name).toBe('Squat');
    expect(await getCatalogExercise('fx:Missing')).toBeUndefined();
    expect((await getCatalogExercises(['fx:Bench', 'fx:Missing'])).map((e) => e?.id)).toEqual([
      'fx:Bench',
      undefined,
    ]);
    expect((await listCatalogExercises()).map((e) => e.id)).toEqual(['fx:Bench', 'fx:Squat']);
    expect(await countCatalogExercises()).toBe(2);
  });
});
