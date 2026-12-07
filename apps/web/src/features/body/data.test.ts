import { beforeEach, describe, expect, it } from 'vitest';
import { remove, restore, put } from '@/db';
import {
  BODY_CALC_VERSION,
  WEIGHT_TREND_KEY,
  getWeightTrend,
  isReadOnlyMetric,
  type BodyMetricRow,
} from './data';
import { computeWeightTrend, weighInOf } from './trendCompute';
import { freshDb, putWeighIn, uuid, waistFields, weighInFields } from './test/helpers';

describe('weight trend (derived cache)', () => {
  beforeEach(async () => {
    await freshDb();
  });

  it('is empty, and does not throw, with no data', async () => {
    const db = await freshDb();
    expect(await computeWeightTrend(db)).toEqual({ points: [] });
    expect((await getWeightTrend(db)).points).toEqual([]);
  });

  it('leaves the trend unchanged when a weigh-in is excluded', async () => {
    const db = await freshDb();
    await putWeighIn('2026-12-01', 80);
    await putWeighIn('2026-12-02', 79.8);
    await putWeighIn('2026-12-03', 79.6);
    const before = await getWeightTrend(db);
    expect(before.points.map((p) => p.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);

    const odd = weighInFields('2026-12-04', 95, { excludeFromTrend: true });
    await put('bodyMetrics', odd);
    const after = await getWeightTrend(db);

    expect(after.points).toEqual(before.points);
  });

  it('recomputes when an exclusion is switched off', async () => {
    const db = await freshDb();
    await putWeighIn('2026-12-01', 80);
    const odd = weighInFields('2026-12-02', 92, { excludeFromTrend: true });
    await put('bodyMetrics', odd);
    const excluded = await getWeightTrend(db);
    expect(excluded.points).toHaveLength(1);

    await put('bodyMetrics', { ...odd, excludeFromTrend: false });
    const included = await getWeightTrend(db);
    expect(included.points).toHaveLength(2);
    expect(included.points[1]?.weightKg).toBe(92);
  });

  it('caches by calc version: a bump recomputes and stores the new version', async () => {
    const db = await freshDb();
    await putWeighIn('2026-12-01', 80);
    await getWeightTrend(db);
    expect((await db.derived.get(WEIGHT_TREND_KEY))?.calcVersion).toBe(BODY_CALC_VERSION);

    const bumped = await getWeightTrend(db, BODY_CALC_VERSION + 1);
    expect(bumped.points).toHaveLength(1);
    expect((await db.derived.get(WEIGHT_TREND_KEY))?.calcVersion).toBe(BODY_CALC_VERSION + 1);
  });

  it('drops a deleted weigh-in and brings it back on restore', async () => {
    const db = await freshDb();
    const row = await putWeighIn('2026-12-01', 80);
    await putWeighIn('2026-12-02', 79.5);
    expect((await getWeightTrend(db)).points).toHaveLength(2);

    await remove('bodyMetrics', row.id);
    expect((await getWeightTrend(db)).points).toHaveLength(1);

    await restore('bodyMetrics', row.id);
    expect((await getWeightTrend(db)).points).toHaveLength(2);
  });

  it('ignores measurements and averages several weigh-ins in one day', async () => {
    const db = await freshDb();
    await putWeighIn('2026-12-01', 80);
    await putWeighIn('2026-12-01', 82, { loggedAt: Date.parse('2026-12-01T18:00:00Z') });
    await put('bodyMetrics', waistFields('2026-12-01', 90));
    const trend = await getWeightTrend(db);
    expect(trend.points).toHaveLength(1);
    expect(trend.points[0]?.weightKg).toBeCloseTo(81, 5);
  });

  it('converts pounds to kilograms', async () => {
    const db = await freshDb();
    await putWeighIn('2026-12-01', 176.37, { unit: 'lb' });
    const trend = await getWeightTrend(db);
    expect(trend.points[0]?.weightKg).toBeCloseTo(80, 1);
  });
});

describe('weighInOf and read-only rows', () => {
  const base = weighInFields('2026-12-01', 80);

  function row(patch: Record<string, unknown>): BodyMetricRow {
    return { ...base, id: uuid(), ...patch } as unknown as BodyMetricRow;
  }

  it('reads a valid weigh-in', () => {
    expect(weighInOf(row({}))).toEqual({
      day: '2026-12-01',
      weightKg: 80,
      excludeFromTrend: false,
    });
  });

  it('skips a measurement, a bad value and an unknown unit', () => {
    expect(weighInOf(row({ kind: 'waist', measure: { value: 90, unit: 'cm' } }))).toBeNull();
    expect(weighInOf(row({ measure: { value: -1, unit: 'kg' } }))).toBeNull();
    expect(weighInOf(row({ measure: { value: Number.NaN, unit: 'kg' } }))).toBeNull();
    expect(weighInOf(row({ measure: { value: 80, unit: 'st' } }))).toBeNull();
  });

  it('flags a record from a newer version as read-only', () => {
    expect(isReadOnlyMetric(row({}))).toBe(false);
    expect(isReadOnlyMetric(row({ v: 999 }))).toBe(true);
  });
});
