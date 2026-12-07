import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearFoodCache, deleteFoodCache, putFoodCache, touchFoodCache } from './foodCache.ts';
import { FOOD_CACHE_MAX } from './housekeeping.ts';
import { getTableVersions } from './meta.ts';
import { getFoodCache, getFoodCacheByGtin, listFoodCache } from './read/foods.ts';
import type { CastironDb } from './schema.ts';
import { freshDb, resetDatabase } from './test/helpers.ts';

const GTIN = '00012345678905';
const FOOD = { name: 'Oat drink', energyKcal: 46 };

let db: CastironDb;
let posts: { channel: string; message: unknown }[];

beforeEach(async () => {
  db = await freshDb();
  posts = [];
  vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(function (
    this: BroadcastChannel,
    message: unknown,
  ) {
    if (this.name.startsWith('castiron-')) posts.push({ channel: this.name, message });
  });
});

afterEach(async () => {
  await resetDatabase();
});

const TABLES_POST = {
  channel: 'castiron-data',
  message: { type: 'tables', tables: ['foodCache'] },
};

async function foodCacheVersion(): Promise<number> {
  return (await getTableVersions(db)).foodCache ?? 0;
}

describe('foodCache writes and reads', () => {
  it('puts a food, reads it by key and by GTIN, and announces the write', async () => {
    const row = await putFoodCache(
      { key: `upc:${GTIN}`, gtin: GTIN, food: FOOD },
      { now: 1000 },
      db,
    );
    expect(row).toEqual({
      key: `upc:${GTIN}`,
      gtin: GTIN,
      food: FOOD,
      fetchedAt: 1000,
      lastUsedAt: 1000,
    });
    expect(await getFoodCache(`upc:${GTIN}`, db)).toEqual(row);
    expect(await getFoodCacheByGtin(GTIN, db)).toEqual(row);
    expect(await getFoodCache('upc:missing', db)).toBeUndefined();
    expect(await getFoodCacheByGtin('00000000000000', db)).toBeUndefined();
    expect(await foodCacheVersion()).toBe(1);
    expect(posts).toEqual([TABLES_POST]);
  });

  it('keeps fetchedAt when given and defaults now to the clock', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(5000);
    const row = await putFoodCache({ key: 'off:1', gtin: null, food: FOOD, fetchedAt: 10 });
    expect(row).toMatchObject({ fetchedAt: 10, lastUsedAt: 5000 });
    expect(await getFoodCache('off:1')).toEqual(row);
  });

  it('returns the most recently used row when two rows share a GTIN', async () => {
    await putFoodCache({ key: `upc:${GTIN}`, gtin: GTIN, food: FOOD }, { now: 1000 }, db);
    await putFoodCache({ key: `off:${GTIN}`, gtin: GTIN, food: FOOD }, { now: 2000 }, db);
    expect((await getFoodCacheByGtin(GTIN, db))?.key).toBe(`off:${GTIN}`);
    await touchFoodCache(`upc:${GTIN}`, 3000, db);
    expect((await getFoodCacheByGtin(GTIN, db))?.key).toBe(`upc:${GTIN}`);
  });

  it('drops the least recently used rows beyond the LRU size, never the row just written', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await putFoodCache(
        { key: `off:${String(i)}`, gtin: null, food: FOOD },
        { now: i * 100, max: 3 },
        db,
      );
    }
    await touchFoodCache('off:1', 400, db);
    await putFoodCache({ key: 'off:4', gtin: null, food: FOOD }, { now: 50, max: 3 }, db);
    expect((await db.foodCache.toCollection().primaryKeys()).sort()).toEqual([
      'off:1',
      'off:3',
      'off:4',
    ]);
  });

  it('lists every cached food without touching lastUsedAt', async () => {
    await putFoodCache({ key: 'off:1', gtin: null, food: FOOD }, { now: 100 }, db);
    await putFoodCache({ key: `upc:${GTIN}`, gtin: GTIN, food: FOOD }, { now: 200 }, db);
    const version = await foodCacheVersion();
    const rows = await listFoodCache(db);
    expect(rows.map((row) => [row.key, row.lastUsedAt]).sort()).toEqual([
      ['off:1', 100],
      [`upc:${GTIN}`, 200],
    ]);
    expect(await foodCacheVersion()).toBe(version);
    await clearFoodCache(db);
    expect(await listFoodCache(db)).toEqual([]);
  });

  it('defaults the LRU size to 5,000', () => {
    expect(FOOD_CACHE_MAX).toBe(5000);
  });

  it('touches a cached food, bumping the version once and posting tables', async () => {
    await putFoodCache({ key: 'off:1', gtin: null, food: FOOD }, { now: 100 }, db);
    posts.length = 0;
    expect(await touchFoodCache('off:1', 900, db)).toBe(true);
    expect((await getFoodCache('off:1', db))?.lastUsedAt).toBe(900);
    expect(await foodCacheVersion()).toBe(2);
    expect(posts).toEqual([TABLES_POST]);
  });

  it('deletes a cached food, bumping the version and posting tables', async () => {
    await putFoodCache({ key: 'off:1', gtin: null, food: FOOD }, { now: 100 }, db);
    posts.length = 0;
    expect(await deleteFoodCache('off:1', db)).toBe(true);
    expect(await getFoodCache('off:1', db)).toBeUndefined();
    expect(await foodCacheVersion()).toBe(2);
    expect(posts).toEqual([TABLES_POST]);
  });

  it('clears every cached food, bumping the version once and posting tables', async () => {
    await putFoodCache({ key: 'off:1', gtin: null, food: FOOD }, { now: 100 }, db);
    await putFoodCache({ key: `upc:${GTIN}`, gtin: GTIN, food: FOOD }, { now: 200 }, db);
    posts.length = 0;
    expect(await clearFoodCache(db)).toBe(2);
    expect(await db.foodCache.count()).toBe(0);
    expect(await getFoodCacheByGtin(GTIN, db)).toBeUndefined();
    expect(await foodCacheVersion()).toBe(3);
    expect(posts).toEqual([TABLES_POST]);
  });

  it('writes nothing when touching, deleting or clearing what is not cached', async () => {
    expect(await touchFoodCache('off:missing', 1)).toBe(false);
    expect(await deleteFoodCache('off:missing')).toBe(false);
    expect(await clearFoodCache()).toBe(0);
    expect(await foodCacheVersion()).toBe(0);
    expect(posts).toEqual([]);
  });
});
