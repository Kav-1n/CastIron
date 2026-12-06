/** Tests for the value types B1 added to `common.ts`. */
import { describe, expect, it } from 'vitest';
import {
  DailyTargets,
  Gtin14,
  measure,
  NutrientName,
  SnapshotItem,
  TimeOfDay,
  Weekday,
  YearMonth,
} from './common.ts';

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, value: unknown): boolean =>
  schema.safeParse(value).success;

describe('common.ts additions (B1)', () => {
  it('measure honours an exclusive lower bound', () => {
    const positive = measure(['kg'], { gt: 0 });
    expect(ok(positive, { value: 0.001, unit: 'kg' })).toBe(true);
    expect(ok(positive, { value: 0, unit: 'kg' })).toBe(false);
  });

  it('Weekday is an integer 0–6', () => {
    expect(ok(Weekday, 0)).toBe(true);
    expect(ok(Weekday, 6)).toBe(true);
    expect(ok(Weekday, 7)).toBe(false);
    expect(ok(Weekday, 1.5)).toBe(false);
  });

  it('TimeOfDay is HH:MM from 00:00 to 23:59', () => {
    for (const t of ['00:00', '09:30', '23:59']) expect(ok(TimeOfDay, t)).toBe(true);
    for (const t of ['24:00', '9:30', '12:60', '12:00:00', ''])
      expect(ok(TimeOfDay, t)).toBe(false);
  });

  it('YearMonth is YYYY-MM in 1900–2999', () => {
    for (const m of ['1900-01', '1990-12', '2999-06']) expect(ok(YearMonth, m)).toBe(true);
    for (const m of ['1899-12', '3000-01', '1990-13', '1990-00', '1990-1', 1990]) {
      expect(ok(YearMonth, m)).toBe(false);
    }
  });

  it('NutrientName accepts known and future camelCase keys', () => {
    expect(ok(NutrientName, 'fiberG')).toBe(true);
    expect(ok(NutrientName, 'omega3G')).toBe(true);
    expect(ok(NutrientName, 'Fiber')).toBe(false);
    expect(ok(NutrientName, 'fiber_g')).toBe(false);
  });

  it('Gtin14 is 14 digits', () => {
    expect(ok(Gtin14, '00012345678905')).toBe(true);
    expect(ok(Gtin14, '0012345678905')).toBe(false);
    expect(ok(Gtin14, '0001234567890a')).toBe(false);
  });

  it('DailyTargets are finite and not negative', () => {
    const targets = { energyKcal: 2000, proteinG: 150, fatG: 70, carbsG: 200, fiberG: 30 };
    expect(ok(DailyTargets, targets)).toBe(true);
    expect(ok(DailyTargets, { ...targets, fatG: -1 })).toBe(false);
    expect(ok(DailyTargets, { ...targets, carbsG: Number.POSITIVE_INFINITY })).toBe(false);
    const missing: Record<string, unknown> = { ...targets };
    delete missing['fiberG'];
    expect(ok(DailyTargets, missing)).toBe(false);
  });

  it('SnapshotItem is a snapshot with an id, and keeps the snapshot check', () => {
    const item = {
      id: '3f2b8c1e-5d4a-4b6c-9e7f-0a1b2c3d4e5f',
      foodKey: null,
      source: 'quick',
      name: 'Coffee',
      brand: null,
      qty: 1,
      unit: 'serving',
      portionLabel: null,
      per: null,
      resolvedQty: null,
      portions: [],
      totals: { energyKcal: 5 },
    };
    expect(ok(SnapshotItem, item)).toBe(true);
    expect(ok(SnapshotItem, { ...item, id: 'x' })).toBe(false);
    expect(ok(SnapshotItem, { ...item, foodKey: 'usda:1' })).toBe(false);
  });
});
