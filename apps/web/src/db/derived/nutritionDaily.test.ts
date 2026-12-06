import { act, renderHook, waitFor } from '@testing-library/react';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, DEFAULT_SECTION_IDS, diffDays, type Envelope } from '@castiron/core/schema';
import { dayCompleteness, type IntakeDay } from '@castiron/core/nutrition';
import type { CastironDb } from '../schema.ts';
import { put, remove, type PutInput } from '../write.ts';
import { freshDb, resetDatabase, testId, water } from '../test/helpers.ts';
import { buildSeedFile } from '../testing/e2eSeed.ts';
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

/** One generated day of history. */
interface ModelDay {
  readonly day: string;
  readonly entries: readonly { readonly kcal: number; readonly deleted: boolean }[];
  /** `undefined`: no dayStatus row. */
  readonly status: { readonly complete: boolean | null; readonly deleted: boolean } | undefined;
}

/** Writes the model as raw stamped rows (no write-path cost, so a property run stays fast). */
async function writeModel(target: CastironDb, model: readonly ModelDay[]): Promise<void> {
  const deleted = new Set<string>();
  const diaryEntries: PutInput<'diaryEntries'>[] = [];
  const dayStatus: PutInput<'dayStatus'>[] = [];
  for (const m of model) {
    for (const e of m.entries) {
      const row = entry(m.day, { energyKcal: e.kcal });
      diaryEntries.push(row);
      if (e.deleted) deleted.add(row.id);
    }
    if (m.status !== undefined) {
      const id = testId();
      dayStatus.push({ id, day: m.day, complete: m.status.complete, note: '' });
      if (m.status.deleted) deleted.add(id);
    }
  }
  const file = buildSeedFile({ diaryEntries, dayStatus } as never);
  const tomb = (rows: readonly Envelope[]): Envelope[] =>
    rows.map((r) => (deleted.has(r.id) ? { ...r, deleted: true } : r));
  await target.diaryEntries.bulkPut(tomb(file.tables.diaryEntries ?? []) as never);
  await target.dayStatus.bulkPut(tomb(file.tables.dayStatus ?? []) as never);
}

/** Core `dayCompleteness` of `day` over the model's full history (the oracle). */
function coreAuto(model: readonly ModelDay[], day: string): string {
  const history: IntakeDay[] = model.map((m) => {
    const live = m.entries.filter((e) => !e.deleted);
    return {
      day: m.day,
      energyKcal: live.length === 0 ? null : live.reduce((sum, e) => sum + e.kcal, 0),
      entryCount: live.length,
      complete: m.status === undefined || m.status.deleted ? null : m.status.complete,
    };
  });
  const own = history.find((h) => h.day === day) ?? { day, energyKcal: null, entryCount: 0 };
  return dayCompleteness({ day, energyKcal: own.energyKcal, entryCount: own.entryCount }, history);
}

describe('nutritionDaily completeness history', () => {
  it('gives a day the same completeness from a 1-day and a 90-day range, equal to core (review repro)', async () => {
    const model: ModelDay[] = [];
    for (let d = 0; d < 8; d += 1) {
      model.push({
        day: addDays('2026-09-20', d),
        entries: [{ kcal: 2400, deleted: false }],
        status: undefined,
      });
    }
    model.push({ day: '2026-12-06', entries: [{ kcal: 400, deleted: false }], status: undefined });
    await writeModel(db, model);

    expect(coreAuto(model, '2026-12-06')).toBe('incomplete');
    const [single] = await getNutritionDaily('2026-12-06', '2026-12-06', db);
    const ninety = await getNutritionDaily('2026-09-08', '2026-12-06', db);
    expect(single?.completeness.auto).toBe('incomplete');
    expect(single?.completeness.effective).toBe('incomplete');
    expect(ninety.find((d) => d.day === '2026-12-06')?.completeness.auto).toBe('incomplete');
  });

  it('counts zero-kcal days with entries as history, and skips days marked incomplete', async () => {
    const model: ModelDay[] = [];
    // Seven zero-kcal logged days: history of 7 zeros, so a 10 kcal day is complete (10 >= 0).
    for (let d = 0; d < 7; d += 1) {
      model.push({
        day: addDays('2026-01-01', d),
        entries: [{ kcal: 0, deleted: false }],
        status: undefined,
      });
    }
    // A big day the user marked incomplete: never part of the median.
    model.push({
      day: '2026-01-08',
      entries: [{ kcal: 9000, deleted: false }],
      status: { complete: false, deleted: false },
    });
    model.push({ day: '2026-06-01', entries: [{ kcal: 10, deleted: false }], status: undefined });
    await writeModel(db, model);
    const [day] = await readNutritionDaily('2026-06-01', '2026-06-01', db);
    expect(day?.completeness.auto).toBe(coreAuto(model, '2026-06-01'));
    expect(day?.completeness.auto).toBe('complete');
  });

  it('stops the diary cursor after 28 eligible whole days before from', async () => {
    const model: ModelDay[] = [];
    for (let d = 0; d < 100; d += 1) {
      model.push({
        day: addDays('2026-01-01', d),
        entries: [
          { kcal: 1000, deleted: false },
          { kcal: 1000, deleted: false },
        ],
        status: undefined,
      });
    }
    await writeModel(db, model);
    const collection = Object.getPrototypeOf(db.diaryEntries.toCollection()) as {
      until: (fn: (row: unknown) => boolean, include?: boolean) => unknown;
    };
    const original = collection.until;
    let visited = 0;
    const spy = vi.spyOn(collection, 'until').mockImplementation(function (
      this: unknown,
      fn: (row: unknown) => boolean,
      include?: boolean,
    ) {
      return original.call(
        this,
        (row: unknown) => {
          visited += 1;
          return fn(row);
        },
        include,
      );
    });
    try {
      const from = addDays('2026-01-01', 99);
      const [day] = await readNutritionDaily(from, from, db);
      expect(day?.completeness.auto).toBe(coreAuto(model, from));
      // The range day (2 rows), 28 whole history days (56 rows) and the stop row of the 29th.
      expect(visited).toBe(2 + 56 + 1);
    } finally {
      spy.mockRestore();
    }
  });

  it('property: every day gets core dayCompleteness over the full history, whatever the range', async () => {
    const dayArb = fc.record({
      gap: fc.oneof(fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 120 })),
      entries: fc.array(
        fc.record({
          kcal: fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 4000 })),
          deleted: fc.integer({ min: 0, max: 4 }).map((n) => n === 0),
        }),
        { maxLength: 3 },
      ),
      status: fc.option(
        fc.record({
          complete: fc.constantFrom<boolean | null>(true, false, null),
          deleted: fc.boolean(),
        }),
        { nil: undefined },
      ),
    });
    await fc.assert(
      fc.asyncProperty(
        fc.array(dayArb, { maxLength: 40 }),
        fc.nat(),
        fc.integer({ min: 0, max: 10 }),
        async (days, fromSeed, length) => {
          await Promise.all([db.diaryEntries.clear(), db.dayStatus.clear(), db.derived.clear()]);
          let day = '2020-01-01';
          const model: ModelDay[] = days.map((d) => {
            day = addDays(day, d.gap);
            return { day, entries: d.entries, status: d.status };
          });
          await writeModel(db, model);
          const span = diffDays('2020-01-01', day) + 10;
          const from = addDays('2020-01-01', fromSeed % span);
          const to = addDays(from, length);
          const range = await getNutritionDaily(from, to, db);
          for (const result of range) {
            const [single] = await getNutritionDaily(result.day, result.day, db);
            expect(result.completeness.auto).toBe(single?.completeness.auto);
            expect(result.completeness.effective).toBe(single?.completeness.effective);
            expect(result.completeness.auto).toBe(coreAuto(model, result.day));
          }
        },
      ),
      { numRuns: 60 },
    );
  }, 60_000);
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
