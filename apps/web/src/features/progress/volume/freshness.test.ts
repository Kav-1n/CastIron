import { describe, expect, it } from 'vitest';
import type { Muscle } from '@castiron/core/schema';
import type { MuscleSet } from '@castiron/core/training';
import { freshnessByMuscle, trainingAgeWeeks } from './freshness';

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

const quad: MuscleSet = {
  kind: 'working',
  day: '2026-12-01',
  completedAt: 0,
  primary: ['quadriceps'],
  secondary: ['glutes'],
  rir: 0,
  rpe: null,
};
const sets = Array.from({ length: 10 }, () => quad);

function fresh(nowMs: number, resets: Record<string, number> = {}, firstWorkoutAtMs = -9 * WEEK) {
  return freshnessByMuscle({ recentSets: sets, firstWorkoutAtMs }, resets, nowMs);
}

describe('trainingAgeWeeks', () => {
  it('is 0 with no workout and never negative', () => {
    expect(trainingAgeWeeks(null, 5 * WEEK)).toBe(0);
    expect(trainingAgeWeeks(10 * WEEK, 5 * WEEK)).toBe(0);
    expect(trainingAgeWeeks(0, 3 * WEEK)).toBe(3);
  });
});

describe('freshnessByMuscle', () => {
  it('recovers over 24, 48 and 72 hours with no database write', () => {
    const at = (h: number) => Math.round(fresh(h * HOUR).quadriceps);
    expect([at(0), at(24), at(48), at(72)]).toEqual([0, 49, 74, 86]);
  });

  it('keeps an untrained muscle fully fresh and covers every muscle', () => {
    const value = fresh(24 * HOUR);
    expect(value.chest).toBe(100);
    expect(Object.keys(value).length).toBeGreaterThanOrEqual(15);
    for (const muscle of Object.keys(value) as Muscle[]) {
      expect(value[muscle]).toBeGreaterThanOrEqual(0);
      expect(value[muscle]).toBeLessThanOrEqual(100);
    }
  });

  it('recovers a beginner more slowly than a trained lifter', () => {
    expect(fresh(24 * HOUR, {}, 0).quadriceps).toBeLessThan(fresh(24 * HOUR).quadriceps);
  });

  it('honours a reset after the last set, and ignores one before it', () => {
    expect(fresh(24 * HOUR, { quadriceps: 12 * HOUR }).quadriceps).toBe(100);
    expect(fresh(24 * HOUR, { quadriceps: -HOUR }).quadriceps).toBeLessThan(100);
  });

  it('does not read a reset off the prototype', () => {
    expect(
      fresh(24 * HOUR, Object.create({ quadriceps: 12 * HOUR }) as Record<string, number>)
        .quadriceps,
    ).toBeLessThan(100);
  });
});
