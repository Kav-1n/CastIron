/**
 * Prefill seam for the Workout Logger (B6a deliverable 5).
 *
 * Planned rows are computed on demand and NEVER stored in Dexie until the user edits or
 * completes them (ARCHITECTURE §4.9).
 *
 * B6b-2 replaces this function's body with routine targets and progression suggestions,
 * so its input and output contracts are intentionally small, pure, documented and tested.
 */
import type {
  Load,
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
}

export const DEFAULT_EMPTY_PREFILL_ROWS = 3;

/**
 * Computes the initial planned rows for an exercise slot.
 *
 * In B6a:
 * - If the slot already carries a snapshotted `target.sets` prescription (for example from a
 *   routine or future B6b start), uses those planned sets as the base.
 * - Otherwise, if `lastSessionSets` has working (non-warmup) sets, repeats those working sets.
 * - Otherwise, offers 3 empty working rows (`DEFAULT_EMPTY_PREFILL_ROWS`).
 */
export function prefillExerciseSlot(input: PrefillSlotInput): PlannedRowPrefill[] {
  const { slot, lastSessionSets } = input;

  if (slot.target.sets.length > 0) {
    return slot.target.sets.map((planned) => ({
      kind: planned.kind,
      weight: planned.load,
      reps: planned.reps ? planned.reps.min : null,
      rir: planned.rir,
      rpe: null,
      durationSec: planned.durationSec,
      distance: planned.distance,
    }));
  }

  const lastWorking = lastSessionSets.filter(
    (s) => !s.deleted && s.completedAt !== null && s.kind !== 'warmup',
  );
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
