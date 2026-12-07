import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { deleteDatabase, ensureMeta, openDb, put, putMany } from '@/db';
import { buildCheckInInput, intakeFromNutritionDays } from './checkInInput';

const TODAY = '2026-12-06';

beforeEach(async () => {
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  await deleteDatabase();
});

describe('intakeFromNutritionDays', () => {
  it('takes `complete` from the manual completeness flag', () => {
    const rows = intakeFromNutritionDays([
      { day: '2026-12-01', entryCount: 2, energyKcal: 1800, completeness: { manual: true } },
      { day: '2026-12-02', entryCount: 2, energyKcal: 900, completeness: { manual: false } },
      { day: '2026-12-03', entryCount: 0, energyKcal: null, completeness: { manual: null } },
    ]);
    expect(rows).toEqual([
      { day: '2026-12-01', energyKcal: 1800, entryCount: 2, complete: true },
      { day: '2026-12-02', energyKcal: 900, entryCount: 2, complete: false },
      { day: '2026-12-03', energyKcal: null, entryCount: 0, complete: null },
    ]);
  });
});

describe('buildCheckInInput', () => {
  it('marks missing profile answers as NaN so a proposal says "inputs"', async () => {
    const input = await buildCheckInInput(TODAY);
    expect(input.today).toBe(TODAY);
    expect(input.mode).toBe('adaptive');
    expect(Number.isNaN(input.profile.heightCm)).toBe(true);
    expect(Number.isNaN(input.profile.ageYears)).toBe(true);
    expect(Number.isNaN(input.trendWeightKg)).toBe(true);
    expect(input.weighIns).toEqual([]);
    expect(input.previousTdee).toBeNull();
  });

  it('reads settings, weigh-ins (not excluded, lb converted) and the latest body-fat estimate', async () => {
    await put('settings', {
      id: SINGLETON_IDS.settings,
      profile: {
        equationSex: 'female',
        birthYearMonth: '1990-06',
        heightCm: 165,
        activityPal: 1.55,
        lifeStage: 'none',
      },
    } as never);
    await putMany([
      {
        op: 'put',
        table: 'bodyMetrics',
        record: {
          id: crypto.randomUUID(),
          kind: 'weight',
          day: '2026-12-05',
          loggedAt: 1,
          measure: { value: 154.32, unit: 'lb' },
          note: '',
          excludeFromTrend: false,
        },
      },
      {
        op: 'put',
        table: 'bodyMetrics',
        record: {
          id: crypto.randomUUID(),
          kind: 'weight',
          day: '2026-12-04',
          loggedAt: 1,
          measure: { value: 300, unit: 'kg' },
          note: '',
          excludeFromTrend: true,
        },
      },
      {
        op: 'put',
        table: 'bodyMetrics',
        record: {
          id: crypto.randomUUID(),
          kind: 'bodyFat',
          day: '2026-12-03',
          loggedAt: 1,
          measure: { value: 28, unit: 'percent' },
          note: '',
          excludeFromTrend: false,
        },
      },
    ] as never);

    const input = await buildCheckInInput(TODAY);
    expect(input.profile.equationSex).toBe('female');
    expect(input.profile.heightCm).toBe(165);
    expect(input.profile.ageYears).toBe(36);
    expect(input.profile.bodyFatPct).toBe(28);
    expect(input.weighIns).toHaveLength(1);
    expect(input.weighIns[0]?.weightKg).toBeCloseTo(70, 1);
    expect(input.trendWeightKg).toBeCloseTo(70, 1);
    expect(input.activityPal).toBe(1.55);
  });
});
