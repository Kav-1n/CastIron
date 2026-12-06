import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetDatabase } from '../test/helpers.ts';
import {
  BUDGET_QUERIES,
  measureAgain,
  percentile,
  REFERENCE_QUERIES,
  seedAndMeasure,
} from './e2e.ts';

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  await resetDatabase();
});

describe('percentile', () => {
  it('uses the nearest rank', () => {
    const samples = Array.from({ length: 20 }, (_, i) => 20 - i);
    expect(percentile(samples, 95)).toBe(19);
    expect(percentile(samples, 50)).toBe(10);
    expect(percentile(samples, 100)).toBe(20);
    expect(percentile(samples, 0)).toBe(1);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBeNaN();
  });
});

describe('seedAndMeasure', () => {
  it('refuses to measure again before anything was seeded', async () => {
    await expect(measureAgain()).rejects.toThrow('seedAndMeasure has not run');
  });

  it('seeds a profile and times every budget query, each returning rows', async () => {
    const result = await seedAndMeasure({
      scale: 0.02,
      endDay: '2026-12-06',
      validate: false,
      runs: 3,
    });
    expect(result.runs).toBe(3);
    expect(result.seed.to).toBe('2026-12-06');
    expect(result.seedMs).toBeGreaterThan(0);
    expect(result.timings.map((t) => t.query)).toEqual([...BUDGET_QUERIES, ...REFERENCE_QUERIES]);
    expect(result.timings.filter((t) => t.budgeted).map((t) => t.query)).toEqual([
      ...BUDGET_QUERIES,
    ]);
    for (const timing of result.timings) {
      expect(timing.rows, timing.query).toBeGreaterThan(0);
      expect(timing.p95Ms).toBeGreaterThanOrEqual(timing.p50Ms);
      expect(timing.maxMs).toBeGreaterThanOrEqual(timing.p95Ms);
    }
    expect(result.timings.find((t) => t.query === 'latestBodyMetric')?.rows).toBe(1);
    // The page is the newest sets of the exercise, newest first; the all-time read returns at least as many.
    const page = result.timings.find((t) => t.query === 'setsOfExerciseByDate');
    const allTime = result.timings.find((t) => t.query === 'setsOfExerciseAllTime');
    expect(page?.rows).toBeLessThanOrEqual(100);
    expect(allTime?.rows).toBeGreaterThanOrEqual(page?.rows ?? Number.POSITIVE_INFINITY);

    // A second round times the same queries on the same profile.
    const again = await measureAgain(2);
    expect(again.map((t) => [t.query, t.rows])).toEqual(
      result.timings.map((t) => [t.query, t.rows]),
    );
  }, 30_000);

  it('defaults to 40 runs', async () => {
    const result = await seedAndMeasure({ scale: 0.01, validate: false });
    expect(result.runs).toBe(40);
  }, 30_000);
});
