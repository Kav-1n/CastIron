import { expect, it } from 'vitest';
import {
  bodyComposition,
  bmi,
  estimateBodyFatPct,
  isWeightOutlier,
  weeklyWeightRate,
  weightTrend,
} from './index.ts';

function present<T>(value: T | null | undefined): T {
  if (value == null) throw new Error('Expected a value');
  return value;
}

it('[BD-1] averages duplicate days, ignores flagged entries and increases the EWMA response after a gap', () => {
  const values = weightTrend([
    { day: '2026-01-04', weightKg: 90 },
    { day: '2026-01-01', weightKg: 100 },
    { day: '2026-01-01', weightKg: 102 },
    { day: '2026-01-03', weightKg: 130, excludeFromTrend: true },
    { day: '2026-01-05', weightKg: NaN },
  ]);
  expect(values).toHaveLength(2);
  expect(values[0]?.trendKg).toBe(101);
  expect(values[1]?.trendKg).toBeCloseTo(98.019);
  expect(weeklyWeightRate(present(values[0]), present(values[1]))).toBeCloseTo(-6.95567);
  expect(weeklyWeightRate(present(values[0]), present(values[0]))).toBeNull();
  expect(isWeightOutlier(104, 100)).toBe(true);
  expect(isWeightOutlier(103, 100)).toBe(false);
  expect(isWeightOutlier(83, 80)).toBe(true);
});

it('[BD-2] derives BMI and body composition without producing non-finite results', () => {
  expect(bmi(90, 180)).toBeCloseTo(27.7778);
  expect(bmi(90, 0)).toBeNull();
  expect(bodyComposition(90, 20)).toEqual({ leanMassKg: 72, fatMassKg: 18 });
  expect(bodyComposition(90, -1)).toBeNull();
  expect(estimateBodyFatPct(27.7778, 30, 'male')).toBeCloseTo(24.033);
  expect(estimateBodyFatPct(100, 30, 'neither')).toBe(55);
  expect(estimateBodyFatPct(1, 18, 'male')).toBe(5);
  expect(estimateBodyFatPct(30, 17, 'male')).toBeNull();
});
