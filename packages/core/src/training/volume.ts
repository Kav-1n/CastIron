import { diffDays, type Day, type Muscle } from '../schema/common.ts';
import { repsInReserve, type LiftSet } from './e1rm.ts';

/** Fractional counting and recovery estimates (science.md §11). */
export const VOLUME_RULE = {
  secondaryShare: 0.5,
  maxHardRir: 4,
  targetSets: 10,
  greenBand: [6, 20],
  sessionsPerWeek: 2,
  freshTauHours: { large: 36, medium: 30, small: 24 },
  beginnerWeeks: 8,
  beginnerTauFactor: 1.25,
  fullFatigueSets: 10,
  effort: { hard: 1, moderate: 0.85, easy: 0.6 },
} as const;

export interface MuscleSet extends Pick<LiftSet, 'kind' | 'rir' | 'rpe'> {
  day: Day;
  completedAt: number;
  primary: readonly Muscle[];
  secondary: readonly Muscle[];
}

const LARGE: readonly Muscle[] = [
  'quadriceps',
  'hamstrings',
  'glutes',
  'lats',
  'lower-back',
  'middle-back',
  'traps',
  'abductors',
  'adductors',
];
const MEDIUM: readonly Muscle[] = ['chest', 'shoulders'];
const share = (set: MuscleSet, muscle: Muscle) =>
  set.primary.includes(muscle)
    ? 1
    : set.secondary.includes(muscle)
      ? VOLUME_RULE.secondaryShare
      : 0;

export function weeklyVolume(sets: readonly MuscleSet[], weekStart: Day, asOfMs: number) {
  if (!Number.isFinite(asOfMs)) return null;
  const totals: Partial<Record<Muscle, number>> = {};
  for (const set of sets) {
    if (
      !Number.isFinite(set.completedAt) ||
      set.completedAt > asOfMs ||
      set.kind === 'warmup' ||
      (repsInReserve(set) ?? 0) > VOLUME_RULE.maxHardRir
    )
      continue;
    const dayInWeek = diffDays(weekStart, set.day);
    if (dayInWeek < 0 || dayInWeek >= 7) continue;
    for (const muscle of new Set([...set.primary, ...set.secondary])) {
      totals[muscle] = (totals[muscle] ?? 0) + share(set, muscle);
    }
  }
  return totals;
}

export function muscleFreshness(
  sets: readonly MuscleSet[],
  input: { muscle: Muscle; nowMs: number; trainingAgeWeeks: number; resetAtMs?: number },
) {
  const { muscle, nowMs, trainingAgeWeeks, resetAtMs } = input;
  if (
    !Number.isFinite(nowMs) ||
    !Number.isFinite(trainingAgeWeeks) ||
    trainingAgeWeeks < 0 ||
    (resetAtMs !== undefined && !Number.isFinite(resetAtMs))
  )
    return null;
  const rule = VOLUME_RULE;
  const size = LARGE.includes(muscle) ? 'large' : MEDIUM.includes(muscle) ? 'medium' : 'small';
  const tau =
    rule.freshTauHours[size] * (trainingAgeWeeks < rule.beginnerWeeks ? rule.beginnerTauFactor : 1);
  let fatigue = 0;
  for (const set of sets) {
    if (
      set.kind === 'warmup' ||
      !Number.isFinite(set.completedAt) ||
      set.completedAt > nowMs ||
      (resetAtMs !== undefined && set.completedAt <= resetAtMs)
    )
      continue;
    const rir = repsInReserve(set) ?? 0;
    const effort = rir < 2 ? rule.effort.hard : rir < 4 ? rule.effort.moderate : rule.effort.easy;
    fatigue += share(set, muscle) * effort * Math.exp(-(nowMs - set.completedAt) / 3_600_000 / tau);
  }
  return Math.max(0, 100 * (1 - fatigue / rule.fullFatigueSets));
}
