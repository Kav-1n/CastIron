import { describe, expect, it } from 'vitest';
import type { NutritionTrendDay } from '@castiron/core/nutrition';
import type { DayTargets, NutritionDay } from '@/db';
import type { Day } from '@/lib/dates';
import {
  MICRO_KEYS,
  averageWaterMl,
  chartColumns,
  computeTrend,
  dayTotalsOf,
  latestTrendKg,
  microRows,
  rangeDays,
  trendDays,
  trendWindow,
} from './trendData';

const TODAY = '2026-12-09' as Day;

function nutritionDay(
  day: string,
  entryCount: number,
  known: Record<string, number | null>,
): NutritionDay {
  const nutrients: Record<string, { sum: number; known: number }> = {};
  for (const [key, value] of Object.entries(known)) {
    nutrients[key] = { sum: value ?? 0, known: value === null ? entryCount - 1 : entryCount };
  }
  return {
    day,
    empty: entryCount === 0,
    entryCount,
    energyKcal: known['energyKcal'] ?? null,
    proteinG: known['proteinG'] ?? null,
    carbsG: null,
    fatG: null,
    fiberG: null,
    nutrients,
    waterMl: 0,
    completeness: { manual: null },
  } as unknown as NutritionDay;
}

function targetsFor(energyKcal: number): DayTargets {
  return {
    targets: { energyKcal, proteinG: 150, fatG: 70, carbsG: 250, fiberG: 30 },
  } as unknown as DayTargets;
}

describe('trendWindow (r1: one unfinished-today rule for the detail screen and the overview card)', () => {
  const withManual = (d: NutritionDay, manual: boolean | null): NutritionDay =>
    ({ ...d, completeness: { ...d.completeness, manual } }) satisfies NutritionDay;
  const sixFull = [3, 4, 5, 6, 7, 8].map((n) =>
    nutritionDay(`2026-12-0${String(n)}`, 2, { proteinG: 120 }),
  );

  it('leaves out a today with food whose diary is not marked complete, ending the window yesterday', () => {
    const today = nutritionDay(TODAY, 1, { proteinG: 30 });
    const span = trendWindow([...sixFull, today], TODAY, 7);
    expect(span.todayLeftOut).toBe(true);
    expect(span.days.map((d) => d.day)).not.toContain(TODAY);
    expect(span.days).toHaveLength(6);
    expect(span.lastDay).toBe('2026-12-08');
    expect(span.windowDays).toBe(6);
  });

  it('keeps a today marked complete, and a today marked incomplete stays out', () => {
    const today = nutritionDay(TODAY, 1, { proteinG: 30 });
    const kept = trendWindow([...sixFull, withManual(today, true)], TODAY, 7);
    expect(kept).toMatchObject({ todayLeftOut: false, lastDay: TODAY, windowDays: 7 });
    expect(kept.days).toHaveLength(7);
    expect(trendWindow([...sixFull, withManual(today, false)], TODAY, 7).todayLeftOut).toBe(true);
  });

  it('keeps the full window when today has no food yet (nothing to leave out)', () => {
    const span = trendWindow([...sixFull, nutritionDay(TODAY, 0, {})], TODAY, 7);
    expect(span).toMatchObject({ todayLeftOut: false, lastDay: TODAY, windowDays: 7 });
    expect(trendWindow(sixFull, TODAY, 30)).toMatchObject({ todayLeftOut: false, windowDays: 30 });
  });

  it('gives the 6 + unfinished today trend the 6 full days only: 6 of 6 logged, protein 120 g', () => {
    const span = trendWindow([...sixFull, nutritionDay(TODAY, 1, { proteinG: 30 })], TODAY, 7);
    const trend = computeTrend(span.lastDay, trendDays(span.days, []), span.windowDays);
    expect(trend?.daysLogged).toBe(6);
    expect(trend?.nutrients['proteinG']?.averageIntake).toBe(120);
  });
});

describe('rangeDays', () => {
  it('ends on today with exactly the window length, oldest first', () => {
    const days = rangeDays(TODAY, 7);
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-12-03');
    expect(days.at(-1)).toBe(TODAY);
  });
});

describe('dayTotalsOf', () => {
  it('keeps a nutrient only when every entry recorded it', () => {
    const totals = dayTotalsOf(nutritionDay(TODAY, 3, { energyKcal: 2000, sodiumMg: null }));
    expect(totals).toEqual({ energyKcal: 2000 });
  });
  it('is empty for a day with no entries', () => {
    expect(dayTotalsOf(nutritionDay(TODAY, 0, { energyKcal: 0 }))).toEqual({});
  });
});

describe('trendDays and computeTrend', () => {
  const days = [
    nutritionDay('2026-12-07', 2, { energyKcal: 2000, proteinG: 140 }),
    nutritionDay('2026-12-08', 2, { energyKcal: 2400, proteinG: 160 }),
    nutritionDay('2026-12-09', 0, {}),
  ];
  const targets = [
    { day: '2026-12-07', value: targetsFor(2200) },
    { day: '2026-12-08', value: null },
    { day: '2026-12-09', value: targetsFor(2200) },
  ];

  it('pairs each day with its own targets, null where there are none', () => {
    const paired = trendDays(days, targets);
    expect(paired[0]?.targets).toMatchObject({ energyKcal: 2200 });
    expect(paired[1]?.targets).toBeNull();
  });

  it('averages the target comparison over paired days only', () => {
    const trend = computeTrend(TODAY, trendDays(days, targets), 7);
    expect(trend?.daysLogged).toBe(2);
    const energy = trend?.nutrients['energyKcal'];
    expect(energy?.averageIntake).toBe(2200);
    expect(energy?.comparison?.days).toBe(1);
    expect(energy?.comparison?.averageIntake).toBe(2000);
    expect(energy?.comparison?.averageTarget).toBe(2200);
  });

  it('rejects an invalid window', () => {
    expect(computeTrend(TODAY, [], 0)).toBeNull();
  });
});

describe('chartColumns', () => {
  it('uses null, not 0, for a day that recorded nothing and has no target', () => {
    const rows: NutritionTrendDay[] = [
      { day: '2026-12-08', entryCount: 0, totals: {}, targets: null },
      {
        day: '2026-12-09',
        entryCount: 1,
        totals: { energyKcal: 1800, proteinG: 120 },
        targets: { energyKcal: 2000 },
      },
    ];
    const columns = chartColumns(rows);
    expect(columns.days).toEqual(['2026-12-08', '2026-12-09']);
    expect(columns.calories).toEqual([null, 1800]);
    expect(columns.calorieTarget).toEqual([null, 2000]);
    expect(columns.protein).toEqual([null, 120]);
    expect(columns.carbs).toEqual([null, null]);
    expect(columns.fat).toEqual([null, null]);
  });
});

describe('microRows', () => {
  const days: NutritionTrendDay[] = [
    {
      day: '2026-12-08',
      entryCount: 2,
      totals: { energyKcal: 2000, sodiumMg: 2000 },
      targets: null,
    },
    { day: '2026-12-09', entryCount: 2, totals: { energyKcal: 2200 }, targets: null },
  ];
  const trend = computeTrend(TODAY, days, 7);

  it('has one row per label nutrient and shows a nutrient nobody recorded as missing, not 0', () => {
    if (trend === null) throw new Error('no trend');
    const { rows, hasReferences } = microRows(trend, {
      ageYears: 36,
      equationSex: 'male',
      lifeStage: 'none',
    });
    expect(hasReferences).toBe(true);
    expect(rows.map((r) => r.key)).toEqual([...MICRO_KEYS]);
    const sodium = rows.find((r) => r.key === 'sodiumMg');
    expect(sodium?.average).toBe(2000);
    expect(sodium?.knownDays).toBe(1);
    expect(sodium?.daysLogged).toBe(2);
    const iron = rows.find((r) => r.key === 'ironMg');
    expect(iron?.average).toBeNull();
    expect(iron?.knownDays).toBe(0);
  });

  it('has no references when the profile cannot give one', () => {
    if (trend === null) throw new Error('no trend');
    const { rows, hasReferences } = microRows(trend, {
      ageYears: null,
      equationSex: null,
      lifeStage: 'none',
    });
    expect(hasReferences).toBe(false);
    expect(rows.every((r) => r.goal === null && r.upper === null && !r.over)).toBe(true);
  });
});

describe('latestTrendKg', () => {
  it('is null with no weigh-ins and ignores weigh-ins after today', () => {
    expect(latestTrendKg([], TODAY)).toBeNull();
    expect(latestTrendKg([{ day: '2026-12-20', weightKg: 90 }], TODAY)).toBeNull();
    expect(latestTrendKg([{ day: '2026-12-01', weightKg: 90 }], TODAY)).toBe(90);
  });
});

describe('averageWaterMl', () => {
  const withWater = (day: string, waterMl: number): NutritionDay => ({
    ...nutritionDay(day, 1, { energyKcal: 2000 }),
    waterMl,
  });

  it('averages only the days that logged water; a day without is missing, never 0', () => {
    const days = [
      withWater('2026-12-07', 2000),
      withWater('2026-12-08', 0),
      withWater('2026-12-09', 3000),
    ];
    expect(averageWaterMl(days)).toBe(2500);
  });

  it('is null when no day logged water', () => {
    expect(averageWaterMl([withWater('2026-12-08', 0), withWater('2026-12-09', 0)])).toBeNull();
    expect(averageWaterMl([])).toBeNull();
  });
});
