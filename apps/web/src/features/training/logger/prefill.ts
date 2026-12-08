/**
 * Progression-aware prefill for the Workout Logger (PRD TR-3, PG-4; B6b-1 deliverable 5).
 *
 * Planned rows are computed on demand and NEVER stored in Dexie until the user edits or
 * completes them (ARCHITECTURE §4.9).
 *
 * Precedence:
 * 1. When `slot.target.sets` is non-empty (routine / program workout):
 *    - `wave531` (or ramped multi-load deload sets): keeps each planned set's distinct load and reps.
 *    - Other progression suggestions (`increaseLoad`, `increaseReps`, `repeat`, `capped`, `targetRpe`,
 *      `reset`, `deload`, `gzclpStage`, or unknown codes): prefills working rows from
 *      `slot.target.suggestion` (`load` / `reps`), falling back to `planned.load` / `planned.reps.min`.
 *    - When `slot.target.suggestion` is `null`: prefills from `planned.load` (or matching working set
 *      from `lastSessionSets` when `planned.load` is null) and `planned.reps.min`.
 *    - If `rpeBackoffLoad` is supplied (after a logged top-set RPE on an `rpe` slot), applies it to
 *      remaining working rows (`workingIndex > 0`).
 * 2. Otherwise (ad-hoc exercise): repeats completed working sets from `lastSessionSets`.
 * 3. Otherwise (no history): offers 3 empty working rows (`DEFAULT_EMPTY_PREFILL_ROWS`).
 */
import type {
  Load,
  MassUnit,
  Measure,
  SetKind,
  TableRecord,
  TrackingMode,
  WorkoutExercise,
} from '@castiron/core/schema';

export interface PlannedRowPrefill {
  readonly kind: SetKind;
  readonly weight: Load | null;
  readonly reps: number | null;
  readonly rir: TableRecord<'sets'>['rir'];
  readonly rpe: TableRecord<'sets'>['rpe'];
  readonly durationSec: number | null;
  readonly distance: TableRecord<'sets'>['distance'];
}

export interface PrefillSlotInput {
  /** The workout exercise slot being prefilled. */
  readonly slot: WorkoutExercise;
  /** How the exercise is tracked (weightReps, reps, time, distanceTime, weightTime). */
  readonly trackingMode: TrackingMode;
  /**
   * Completed sets from the most recent completed workout containing this exercise,
   * ordered by `order` ascending (empty when the user has no prior history for this exercise).
   */
  readonly lastSessionSets: readonly TableRecord<'sets'>[];
  /**
   * Optional RPE-backoff adjusted load for remaining working sets (`workingIndex >= 1`)
   * computed via `rpeBackoff(...)` after a top-set RPE is logged on an `'rpe'` slot.
   */
  readonly rpeBackoffLoad?: Measure<MassUnit> | null | undefined;
}

export const DEFAULT_EMPTY_PREFILL_ROWS = 3;

function hasDistinctPlannedLoads(slot: WorkoutExercise): boolean {
  const workingLoads = slot.target.sets
    .filter((s) => s.kind === 'working' && s.load !== null)
    .map((s) => `${String(s.load?.value)}:${s.load?.unit ?? ''}`);
  return new Set(workingLoads).size > 1;
}

export function prefillExerciseSlot(input: PrefillSlotInput): PlannedRowPrefill[] {
  const { slot, lastSessionSets, rpeBackoffLoad } = input;
  const lastWorking = lastSessionSets.filter(
    (s) => !s.deleted && s.completedAt !== null && s.kind !== 'warmup',
  );

  if (slot.target.sets.length > 0) {
    const suggestion = slot.target.suggestion;
    const preservePerSetWave =
      suggestion !== null &&
      (suggestion.reason === 'wave531' ||
        (suggestion.reason === 'deload' && hasDistinctPlannedLoads(slot)));

    let workingIdx = 0;
    return slot.target.sets.map((planned) => {
      if (planned.kind !== 'working') {
        return {
          kind: planned.kind,
          weight: planned.load,
          reps: planned.reps ? planned.reps.min : null,
          rir: planned.rir,
          rpe: null,
          durationSec: planned.durationSec,
          distance: planned.distance,
        };
      }

      const idx = workingIdx;
      workingIdx += 1;
      const lastMatch = lastWorking[idx] ?? lastWorking[lastWorking.length - 1] ?? null;

      let weight: Load | null;
      let reps: number | null;

      if (suggestion !== null && !preservePerSetWave) {
        weight = suggestion.load ?? planned.load ?? lastMatch?.weight ?? null;
        reps = suggestion.reps ?? (planned.reps ? planned.reps.min : (lastMatch?.reps ?? null));
      } else {
        weight = planned.load ?? suggestion?.load ?? lastMatch?.weight ?? null;
        reps = planned.reps ? planned.reps.min : (suggestion?.reps ?? lastMatch?.reps ?? null);
      }

      if (idx > 0 && rpeBackoffLoad != null) {
        weight = rpeBackoffLoad;
      }

      return {
        kind: planned.kind,
        weight,
        reps,
        rir: planned.rir,
        rpe: planned.rir !== null ? Number((10 - planned.rir).toPrecision(4)) : null,
        durationSec: planned.durationSec,
        distance: planned.distance,
      };
    });
  }

  if (lastWorking.length > 0) {
    return lastWorking.map((s) => ({
      kind: s.kind,
      weight: s.weight,
      reps: s.reps,
      rir: s.rir,
      rpe: s.rpe,
      durationSec: s.durationSec,
      distance: s.distance,
    }));
  }

  return Array.from({ length: DEFAULT_EMPTY_PREFILL_ROWS }, () => ({
    kind: 'working' as const,
    weight: null,
    reps: null,
    rir: null,
    rpe: null,
    durationSec: null,
    distance: null,
  }));
}

/**
 * Maps row `n` of a given `kind` in the current exercise slot to the `n`-th set of that same
 * `kind` from `lastSessionSets` (ARCHITECTURE §6, B6a deliverable 5).
 */
export function matchPreviousSet(
  lastSessionSets: readonly TableRecord<'sets'>[],
  kind: SetKind,
  indexWithinKind: number,
): TableRecord<'sets'> | null {
  let seen = 0;
  for (const s of lastSessionSets) {
    if (s.deleted || s.completedAt === null) continue;
    if (s.kind !== kind) continue;
    if (seen === indexWithinKind) return s;
    seen += 1;
  }
  return null;
}
