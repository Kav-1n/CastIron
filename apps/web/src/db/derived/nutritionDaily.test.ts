import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SECTION_IDS } from '@castiron/core/schema';
import type { CastironDb } from '../schema.ts';
import { put, remove, type PutInput } from '../write.ts';
import { freshDb, resetDatabase, testId, water } from '../test/helpers.ts';
import {
  calcVersion,
  getNutritionDaily,
  NUTRITION_DAILY_MAX_DAYS,
  nutritionDailyKey,
  readNutritionDaily,
  useNutritionDaily,
} from './nutritionDaily.ts';

let db: CastironDb;

beforeEach(async () => {
  db = await freshDb();
});

afterEach(async () => {
  await resetDatabase();
});

function entry(
  day: string,
  totals: Record<string, number>,
  overrides: Partial<PutInput<'diaryEntries'>> = {},
): PutInput<'diaryEntries'> {
  return {
    id: testId(),
    foodKey: 'usda:171705',
    source: 'usda',
    name: 'Chicken breast, roasted',
    brand: null,
    qty: 200,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165, proteinG: 31 } },
    resolvedQty: 200,
    portions: [],
    totals,
    day,
    loggedAt: Date.parse(`${day}T12:00:00Z`),
    sectionId: DEFAULT_SECTION_IDS.lunch,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
    ...overrides,
  };
}

describe('readNutritionDaily', () => {
  it('sums the stored totals of live entries and never treats a missing value as 0', async () => {
    await put(
      'diaryEntries',
      entry('2026-12-01', { energyKcal: 330, proteinG: 62, carbsG: 0, fatG: 7.2 }),
    );
    await put('diaryEntries', entry('2026-12-01', { energyKcal: 130, proteinG: 2.7, carbsG: 28 }));
    const gone = await put('diaryEntries', entry('2026-12-01', { energyKcal: 999, fatG: 50 }));
    await remove('diaryEntries', gone.id);

    const [day] = await readNutritionDaily('2026-12-01', '2026-12-01', db);
    expect(day).toMatchObject({
      day: '2026-12-01',
      empty: false,
      entryCount: 2,
      energyKcal: 460,
      proteinG: 64.7,
      carbsG: 28,
      fatG: null,
      fiberG: null,
    });
    expect(day?.nutrients.fatG).toEqual({ sum: 7.2, known: 1, unknown: 1 });
    expect(day?.nutrients.energyKcal).toEqual({ sum: 460, known: 2, unknown: 0 });
    expect(day?.nutrients.fiberG).toEqual({ sum: 0, known: 0, unknown: 2 });
  });

  it('returns every day of the range in order, empty days included, with water in ml', async () => {
    await put('waterLogs', water({ day: '2026-12-02', amount: { value: 500, unit: 'ml' } }));
    await put('waterLogs', water({ day: '2026-12-02', amount: { value: 10, unit: 'floz' } }));
    const gone = await put('waterLogs', water({ day: '2026-12-02' }));
    await remove('waterLogs', gone.id);

    const days = await readNutritionDaily('2026-12-01', '2026-12-03', db);
    expect(days.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(days.map((d) => d.empty)).toEqual([true, false, true]);
    expect(days[1]?.waterMl).toBeCloseTo(500 + 295.735, 2);
    expect(days[1]?.entryCount).toBe(0);
    expect(days[1]?.energyKcal).toBeNull();
    expect(days[0]?.completeness).toEqual({
      auto: 'unlogged',
      manual: null,
      effective: 'unlogged',
    });
  });

  it('reports the manual day status next to the automatic state; the latest live status wins', async () => {
    await put('diaryEntries', entry('2026-12-01', { energyKcal: 400 }));
    await put('dayStatus', { id: testId(), day: '2026-12-01', complete: false, note: '' });
    await put('dayStatus', { id: testId(), day: '2026-12-01', complete: true, note: '' });
    const [day] = await readNutritionDaily('2026-12-01', '2026-12-01', db);
    expect(day?.completeness.manual).toBe(true);
    expect(day?.completeness.effective).toBe('complete');
  });

  it('ignores a tombstoned day status', async () => {
    const status = await put('dayStatus', {
      id: testId(),
      day: '2026-12-01',
      complete: true,
      note: '',
    });
    await remove('dayStatus', status.id);
    const [day] = await readNutritionDaily('2026-12-01', '2026-12-01', db);
    expect(day?.completeness.manual).toBeNull();
    expect(day?.empty).toBe(true);
  });

  it('reads one indexed query per input table, whatever the range', async () => {
    const spies = [db.diaryEntries, db.dayStatus, db.waterLogs].map((t) => vi.spyOn(t, 'where'));
    await readNutritionDaily('2026-01-01', '2026-12-31', db);
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
  });

  it('rejects an inverted or too long range', async () => {
    await expect(readNutritionDaily('2026-12-02', '2026-12-01', db)).rejects.toThrow(RangeError);
    await expect(getNutritionDaily('2000-01-01', '2026-12-01', db)).rejects.toThrow(RangeError);
    expect(NUTRITION_DAILY_MAX_DAYS).toBeGreaterThan(3650);
  });
});

describe('getNutritionDaily', () => {
  it('caches per range and recomputes after a diary write', async () => {
    await put('diaryEntries', entry('2026-12-01', { energyKcal: 400 }));
    const first = await getNutritionDaily('2026-12-01', '2026-12-01', db);
    expect(first[0]?.energyKcal).toBe(400);
    expect(await db.derived.get(nutritionDailyKey('2026-12-01', '2026-12-01'))).toMatchObject({
      calcVersion,
    });
    await put('diaryEntries', entry('2026-12-01', { energyKcal: 100 }));
    const second = await getNutritionDaily('2026-12-01', '2026-12-01', db);
    expect(second[0]?.energyKcal).toBe(500);
  });
});

describe('useNutritionDaily', () => {
  it('computes the range for React and follows diary writes', async () => {
    await put('diaryEntries', entry('2026-12-01', { energyKcal: 400 }));
    const { result } = renderHook(() => useNutritionDaily('2026-12-01', '2026-12-02'));
    await waitFor(() => {
      expect(result.current.status).toBe('fresh');
    });
    expect(result.current.value?.map((d) => d.energyKcal)).toEqual([400, null]);
    await act(async () => {
      await put('diaryEntries', entry('2026-12-02', { energyKcal: 250 }));
    });
    await waitFor(() => {
      expect(result.current.value?.map((d) => d.energyKcal)).toEqual([400, 250]);
    });
  });
});
