import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  SINGLETON_IDS,
  SETTINGS_DEFAULTS,
  TARGETS_DEFAULTS,
  type TableName,
} from '@castiron/core/schema';
import { fieldsArb } from '@castiron/core/testing';
import type { CastironDb } from '../schema.ts';
import { put, remove, type PutInput } from '../write.ts';
import { freshDb, resetDatabase, testId, water, weight } from '../test/helpers.ts';
import {
  findCustomFoodsByBarcode,
  getCustomFood,
  getRecipe,
  getSavedMeal,
  listCustomFoods,
  listRecipes,
  listSavedMeals,
} from './foods.ts';
import {
  countLive,
  getRecord,
  getRecords,
  listAll,
  listByDay,
  listByDayRange,
  listByIndex,
  liveRecord,
} from './records.ts';
import { defaultSettings, defaultTargets, getSettings, getTargets } from './settings.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

/** Valid fields of `table` from core's arbitraries (seeded, so the same every run). */
function sampleFields<T extends TableName>(table: T, seed: number): PutInput<T> {
  const [fields] = fc.sample(fieldsArb(table), { numRuns: 1, seed });
  if (fields === undefined) throw new Error('no sample');
  return { ...fields, id: testId() };
}

const GTIN = '00012345678905';

describe('record reads', () => {
  it('hides tombstones and applies read-time defaults', async () => {
    const kept = await put('waterLogs', water());
    const gone = await put('waterLogs', water());
    await remove('waterLogs', gone.id);
    expect(await getRecord('waterLogs', kept.id, db)).toEqual(kept);
    expect(await getRecord('waterLogs', gone.id, db)).toBeUndefined();
    expect(await getRecord('waterLogs', testId(), db)).toBeUndefined();
    expect(liveRecord('waterLogs', undefined)).toBeNull();
    expect(await getRecords('waterLogs', [gone.id, kept.id, testId()], db)).toEqual([
      undefined,
      kept,
      undefined,
    ]);

    // A record stored without a defaulted field (an older client) reads with the default.
    const stored = await put('bodyMetrics', weight(80));
    const withoutNote: Partial<typeof stored> = { ...stored };
    delete withoutNote.note;
    await db.bodyMetrics.put(withoutNote as never);
    expect((await getRecord('bodyMetrics', stored.id, db))?.note).toBe('');
  });

  it('lists by index value or range, in index order, honoring includeUpper', async () => {
    const a = await put('bodyMetrics', weight(80, { day: '2026-12-01' }));
    const b = await put('bodyMetrics', weight(81, { day: '2026-12-02' }));
    const c = await put('bodyMetrics', weight(82, { day: '2026-12-03' }));
    const ids = (rows: readonly { id: string }[]): string[] => rows.map((r) => r.id);
    expect(ids(await listByIndex('bodyMetrics', 'day', { equals: '2026-12-02' }, {}, db))).toEqual([
      b.id,
    ]);
    expect(
      ids(
        await listByIndex('bodyMetrics', 'day', { between: ['2026-12-01', '2026-12-03'] }, {}, db),
      ),
    ).toEqual([a.id, b.id, c.id]);
    expect(
      ids(
        await listByIndex(
          'bodyMetrics',
          'day',
          { between: ['2026-12-01', '2026-12-03'], includeUpper: false },
          { reverse: true },
          db,
        ),
      ),
    ).toEqual([b.id, a.id]);
  });

  it('lists a day of diary entries in logged order; tombstones never use up the limit', async () => {
    const at = (h: number): number => Date.parse(`2026-12-06T${String(h).padStart(2, '0')}:00:00Z`);
    const late = await put('waterLogs', water({ loggedAt: at(20) }));
    const early = await put('waterLogs', water({ loggedAt: at(8) }));
    await put('waterLogs', water({ day: '2026-12-07' }));
    const ids = (rows: readonly { id: string }[]): string[] => rows.map((r) => r.id);
    expect(new Set(ids(await listByDay('waterLogs', '2026-12-06', {}, db)))).toEqual(
      new Set([late.id, early.id]),
    );

    const diary = sampleFields('diaryEntries', 7);
    const first = await put('diaryEntries', {
      ...diary,
      id: testId(),
      day: '2026-12-06',
      loggedAt: at(7),
    });
    const second = await put('diaryEntries', {
      ...diary,
      id: testId(),
      day: '2026-12-06',
      loggedAt: at(12),
    });
    const third = await put('diaryEntries', {
      ...diary,
      id: testId(),
      day: '2026-12-06',
      loggedAt: at(19),
    });
    expect(ids(await listByDay('diaryEntries', '2026-12-06', {}, db))).toEqual([
      first.id,
      second.id,
      third.id,
    ]);
    await remove('diaryEntries', third.id);
    expect(
      ids(await listByDay('diaryEntries', '2026-12-06', { reverse: true, limit: 1 }, db)),
    ).toEqual([second.id]);
  });

  it('lists a range of days, and nothing for an inverted range', async () => {
    await put('waterLogs', water({ day: '2026-12-01' }));
    await put('waterLogs', water({ day: '2026-12-03' }));
    await put('waterLogs', water({ day: '2026-12-05' }));
    const days = (rows: readonly { day: string }[]): string[] => rows.map((r) => r.day);
    expect(days(await listByDayRange('waterLogs', '2026-12-02', '2026-12-05', {}, db))).toEqual([
      '2026-12-03',
      '2026-12-05',
    ]);
    expect(
      days(await listByDayRange('waterLogs', '2026-12-01', '2026-12-05', { limit: 2 }, db)),
    ).toEqual(['2026-12-01', '2026-12-03']);
    expect(await listByDayRange('waterLogs', '2026-12-05', '2026-12-01', {}, db)).toEqual([]);
  });

  it('lists and counts every live record of a table', async () => {
    const a = await put('waterLogs', water());
    const b = await put('waterLogs', water());
    await remove('waterLogs', a.id);
    expect((await listAll('waterLogs', db)).map((r) => r.id)).toEqual([b.id]);
    expect(await countLive('waterLogs', db)).toBe(1);
    expect(await countLive('sets', db)).toBe(0);
  });
});

describe('food reads', () => {
  it('reads custom foods, by id and by barcode, without tombstones', async () => {
    const food = await put('customFoods', { ...sampleFields('customFoods', 1), barcode: GTIN });
    const twin = await put('customFoods', { ...sampleFields('customFoods', 2), barcode: GTIN });
    const other = await put('customFoods', { ...sampleFields('customFoods', 3), barcode: null });
    await remove('customFoods', twin.id);
    expect(await getCustomFood(food.id, db)).toEqual(food);
    expect((await findCustomFoodsByBarcode(GTIN, db)).map((f) => f.id)).toEqual([food.id]);
    expect((await listCustomFoods(db)).map((f) => f.id).sort()).toEqual([food.id, other.id].sort());
  });

  it('reads recipes and saved meals', async () => {
    const recipe = await put('recipes', sampleFields('recipes', 4));
    const meal = await put('savedMeals', sampleFields('savedMeals', 5));
    expect(await getRecipe(recipe.id, db)).toEqual(recipe);
    expect(await listRecipes(db)).toEqual([recipe]);
    expect(await getSavedMeal(meal.id, db)).toEqual(meal);
    expect(await listSavedMeals(db)).toEqual([meal]);
  });
});

describe('singletons', () => {
  it('reads defaults when the row is missing or tombstoned, and the stored fields otherwise', async () => {
    expect(await getSettings(db)).toEqual(defaultSettings());
    expect(await getTargets(db)).toEqual(defaultTargets());
    expect(defaultSettings()).toEqual({ id: SINGLETON_IDS.settings, ...SETTINGS_DEFAULTS });

    await put('targets', {
      id: SINGLETON_IDS.targets,
      ...structuredClone(TARGETS_DEFAULTS),
      mode: 'off',
    });
    expect((await getTargets(db)).mode).toBe('off');
    await remove('targets', SINGLETON_IDS.targets);
    expect(await getTargets(db)).toEqual(defaultTargets());

    // Defaults are copies: changing one never changes the next.
    const copy = defaultSettings() as { units: { mass: string } };
    copy.units.mass = 'changed';
    expect(defaultSettings().units.mass).not.toBe('changed');
  });
});
