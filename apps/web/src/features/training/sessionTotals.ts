/**
 * Shared workout set-load resolution and session totals helper (`docs/task-specs/CH-1.md`).
 *
 * Single source of truth used by `FinishSummarySheet`, TR-15 (`SessionComparison`) and PR-8
 * (`readinessTrend`), so a workout's volume and duration are identical on every screen:
 * - Bodyweight exercises use the workout's snapshotted `bodyweight`, else `bodyweightKgOn(workout.day)`.
 * - Dumbbell loads keep `doublePerHandDumbbell: false`, matching `FinishSummarySheet`.
 * - Volume comes from core `workoutStats` over completed, non-deleted, non-warmup sets with
 *   `loadKg > 0` and `reps > 0`, and returns `null` when no set qualifies.
 * - Duration is `(endedAt - startedAt) / 1000`, or `null` when `endedAt` is absent or before `startedAt`.
 */
import { toKg, type Day, type ExerciseId, type TableRecord } from '@castiron/core/schema';
import { workoutStats, type HistorySet } from '@castiron/core/training';
import { exerciseToInfo, type ExerciseRecord } from './data';
import { resolveSetLoadKg } from './strength';

export interface SessionTotals {
  readonly volumeKg: number | null;
  readonly durationSec: number | null;
}

export interface SessionTotalsContext {
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly bodyweightKgOn: (day: Day) => number | null;
  /** Optional fallback timestamp when `workout.endedAt` is null (e.g. a workout being finished). */
  readonly fallbackEndedAt?: number;
}

/** Resolves the effective bodyweight (kg) for a workout: its own snapshot, else trend weight on its day. */
export function resolveWorkoutBodyweightKg(
  workout: Pick<TableRecord<'workouts'>, 'bodyweight' | 'day'>,
  bodyweightKgOn: (day: Day) => number | null,
): number | null {
  return workout.bodyweight !== null ? toKg(workout.bodyweight) : bodyweightKgOn(workout.day);
}

/**
 * Converts one persisted set record into a core `HistorySet` using the shared load rule
 * (`doublePerHandDumbbell: false`), returning `null` for deleted or incomplete sets.
 */
export function toWorkoutHistorySet(
  set: TableRecord<'sets'>,
  exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>,
  bodyweightKg: number | null,
): HistorySet | null {
  if (set.deleted || set.completedAt === null) return null;
  const ex = exercisesById.get(set.exerciseId);
  const loadKg = ex
    ? resolveSetLoadKg(set, exerciseToInfo(ex), bodyweightKg, { doublePerHandDumbbell: false })
    : set.weight !== null
      ? toKg(set.weight)
      : null;
  return {
    exerciseId: set.exerciseId,
    loadKg,
    reps: set.reps,
    rir: set.rir,
    rpe: set.rpe,
    kind: set.kind,
    completedAt: set.completedAt,
  };
}

/** Converts all sets of one workout into `HistorySet[]` using its resolved bodyweight. */
export function toWorkoutHistorySets(
  workout: Pick<TableRecord<'workouts'>, 'bodyweight' | 'day'>,
  sets: readonly TableRecord<'sets'>[],
  exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>,
  bodyweightKgOn: (day: Day) => number | null,
): HistorySet[] {
  const bwKg = resolveWorkoutBodyweightKg(workout, bodyweightKgOn);
  const history: HistorySet[] = [];
  for (const s of sets) {
    const h = toWorkoutHistorySet(s, exercisesById, bwKg);
    if (h) history.push(h);
  }
  return history;
}

function hasWeightedWorkingSet(sets: readonly HistorySet[]): boolean {
  for (const set of sets) {
    if (set.kind === 'warmup' || !Number.isFinite(set.completedAt)) continue;
    if (
      set.loadKg != null &&
      Number.isFinite(set.loadKg) &&
      set.loadKg > 0 &&
      set.reps != null &&
      Number.isSafeInteger(set.reps) &&
      set.reps > 0
    ) {
      return true;
    }
  }
  return false;
}

/** Computes `{ volumeKg, durationSec }` for a single workout using core `workoutStats`. */
export function computeSessionTotals(
  workout: Pick<TableRecord<'workouts'>, 'startedAt' | 'endedAt' | 'bodyweight' | 'day'>,
  sets: readonly TableRecord<'sets'>[],
  ctx: SessionTotalsContext,
): SessionTotals {
  const historySets = toWorkoutHistorySets(workout, sets, ctx.exercisesById, ctx.bodyweightKgOn);
  const endedAt = workout.endedAt ?? ctx.fallbackEndedAt ?? null;

  if (endedAt !== null) {
    const stats = workoutStats({
      startedAt: workout.startedAt,
      endedAt,
      sets: historySets,
    });
    if (stats !== null) {
      return {
        volumeKg: hasWeightedWorkingSet(historySets) ? stats.volumeKg : null,
        durationSec: stats.durationSec,
      };
    }
  }

  // Invalid or missing endedAt: duration is null, but volume still comes from core `workoutStats`.
  const volOnly = workoutStats({ startedAt: 0, endedAt: 0, sets: historySets });
  return {
    volumeKg: volOnly !== null && hasWeightedWorkingSet(historySets) ? volOnly.volumeKg : null,
    durationSec: null,
  };
}
