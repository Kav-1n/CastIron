/**
 * Recovery estimates, evaluated at read time so they change as hours pass without a database write.
 */
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { muscleFreshness } from '@castiron/core/training';
import type { WeeklyVolumeValue } from './weeklyVolumeCompute';

const WEEK_MS = 7 * 24 * 3_600_000;

/** Weeks of training so far: from the first completed workout to `nowMs` (0 with none, which is a beginner). */
export function trainingAgeWeeks(firstWorkoutAtMs: number | null, nowMs: number): number {
  if (firstWorkoutAtMs === null) return 0;
  return Math.max(0, (nowMs - firstWorkoutAtMs) / WEEK_MS);
}

/** 0–100 per muscle (100 = fully fresh), at `nowMs`, honouring each muscle's reset time. */
export function freshnessByMuscle(
  value: Pick<WeeklyVolumeValue, 'recentSets' | 'firstWorkoutAtMs'>,
  resets: Readonly<Record<string, number>>,
  nowMs: number,
): Record<Muscle, number> {
  const age = trainingAgeWeeks(value.firstWorkoutAtMs, nowMs);
  const out = {} as Record<Muscle, number>;
  for (const muscle of MUSCLES) {
    const resetAtMs = Object.hasOwn(resets, muscle) ? resets[muscle] : undefined;
    const fresh = muscleFreshness(value.recentSets, {
      muscle,
      nowMs,
      trainingAgeWeeks: age,
      ...(resetAtMs !== undefined ? { resetAtMs } : {}),
    });
    out[muscle] = fresh ?? 100;
  }
  return out;
}
