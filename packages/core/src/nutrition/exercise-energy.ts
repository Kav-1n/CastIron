import { ACTIVITY_PAL } from './energy.ts';

/**
 * Net exercise estimates (science.md §7).
 * Note: `strideHeightFraction` (0.414) is a single-step length fraction (`steps * 0.414 * heightCm`),
 * sitting within the peer-reviewed comfortable walking step-length/stature range of 0.38–0.42
 * (Öberg et al. 1993; Bohannon 1997; Hollman et al. 2011; checked 2026-12-08).
 */
export const EXERCISE_ENERGY = {
  resistanceMet: 3.5,
  squatDeadliftMet: 5,
  vigorousMet: 6,
  walkingKcalPerKgKm: 0.5,
  runningKcalPerKgKm: 1,
  strideHeightFraction: 0.414,
  addBackFraction: 0.5,
} as const;

export type TargetMode = 'adaptive' | 'static' | 'manual' | 'off';
export type StaticExercise = 'palIncludesExercise' | 'addBack50';

export function netMetKcal(
  bmrKcal: number,
  hours: number,
  met: number = EXERCISE_ENERGY.resistanceMet,
) {
  const kcal = Math.max(0, met - 1) * (bmrKcal / 24) * hours;
  return bmrKcal > 0 && hours >= 0 && met > 0 && Number.isFinite(kcal) ? kcal : null;
}

export function movementKcal(input: {
  weightKg: number;
  distanceKm?: number | null;
  steps?: number;
  heightCm?: number;
  running?: boolean;
}) {
  const { weightKg, distanceKm, steps, heightCm, running } = input;
  const km =
    distanceKm ??
    ((steps ?? -1) * EXERCISE_ENERGY.strideHeightFraction * (heightCm ?? 0)) / 100_000;
  const kcal =
    weightKg *
    km *
    (running ? EXERCISE_ENERGY.runningKcalPerKgKm : EXERCISE_ENERGY.walkingKcalPerKgKm);
  return weightKg > 0 &&
    km >= 0 &&
    (distanceKm != null || ((steps ?? -1) >= 0 && (heightCm ?? 0) > 0)) &&
    Number.isFinite(kcal)
    ? kcal
    : null;
}

export function exerciseBudget(
  mode: TargetMode,
  method: StaticExercise,
  activityPal: number,
  netExerciseKcal: number,
) {
  if (mode === 'static' && method === 'addBack50') {
    if (!Number.isFinite(netExerciseKcal) || netExerciseKcal < 0) return null;
    return {
      pal: ACTIVITY_PAL.seated,
      addBackKcal: netExerciseKcal * EXERCISE_ENERGY.addBackFraction,
    };
  }
  return Number.isFinite(activityPal) ? { pal: activityPal, addBackKcal: 0 } : null;
}
