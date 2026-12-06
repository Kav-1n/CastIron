/** Epley estimates and validity limits (science.md §8). */
export const E1RM_RULE = {
  maxReps: 12,
  divisor: 30,
  minRpe: 6.5,
  maxRpe: 10,
  uncertaintyFraction: 0.05,
} as const;

/**
 * Estimated percentage of 1RM for effective reps 1 through 15.5 in half-rep steps
 * (science.md §8). Verified against the E1RM table by Mike Tuchscherer, Reactive Training Systems.
 * https://store.reactivetrainingsystems.com/blogs/advanced-concepts/customizing-your-rpe-chart
 */
export const RTS_PERCENT = [
  100, 97.8, 95.5, 93.9, 92.2, 90.7, 89.2, 87.8, 86.3, 85, 83.7, 82.4, 81.1, 79.9, 78.6, 77.4, 76.2,
  75.1, 73.9, 72.3, 70.7, 69.4, 68, 66.7, 65.3, 64, 62.6, 61.3, 59.9, 58.6,
] as const;

export interface LiftSet {
  loadKg: number | null;
  reps: number | null;
  rir?: number | null;
  rpe?: number | null;
  kind?: 'warmup' | 'working' | 'drop' | 'failure';
}

export function repsInReserve(set: Pick<LiftSet, 'rir' | 'rpe'>) {
  if (set.rir != null && set.rir >= 0 && Number.isFinite(set.rir)) return set.rir;
  return set.rpe != null && set.rpe >= 0 && set.rpe <= E1RM_RULE.maxRpe
    ? E1RM_RULE.maxRpe - set.rpe
    : null;
}

export function bodyweightLoadKg(bodyweightKg: number, fraction: number, addedKg: number) {
  const load = bodyweightKg * fraction + addedKg;
  return Number.isFinite(bodyweightKg) &&
    bodyweightKg > 0 &&
    fraction > 0 &&
    fraction <= 1 &&
    Number.isFinite(load) &&
    load > 0
    ? load
    : null;
}

export function e1rm(set: LiftSet): number | null {
  const { loadKg, reps, kind } = set;
  if (
    kind === 'warmup' ||
    loadKg == null ||
    loadKg <= 0 ||
    reps == null ||
    !Number.isInteger(reps) ||
    reps < 1 ||
    reps > E1RM_RULE.maxReps
  )
    return null;
  const rir = repsInReserve(set);
  // Clamp easier logged sets to the lowest verified RTS row to keep e1RM monotone in RIR.
  const fraction =
    rir === null
      ? null
      : effortLoadFraction(reps, Math.max(E1RM_RULE.minRpe, E1RM_RULE.maxRpe - rir));
  const value =
    fraction === null
      ? reps === 1
        ? loadKg
        : loadKg * (1 + reps / E1RM_RULE.divisor)
      : loadKg / fraction;
  return Number.isFinite(value) ? value : null;
}

/** RTS fraction, interpolated for numeric effort values between the table's half steps. */
export function effortLoadFraction(reps: number, targetRpe: number): number | null {
  if (
    !Number.isInteger(reps) ||
    reps < 1 ||
    reps > E1RM_RULE.maxReps ||
    !(targetRpe >= E1RM_RULE.minRpe && targetRpe <= E1RM_RULE.maxRpe)
  )
    return null;
  const effectiveReps = reps + E1RM_RULE.maxRpe - targetRpe;
  const index = (effectiveReps - 1) * 2;
  const lower = Math.floor(index);
  const below = RTS_PERCENT[lower];
  const above = RTS_PERCENT[Math.ceil(index)];
  if (below === undefined || above === undefined) return null;
  return (below + (above - below) * (index - lower)) / 100;
}
