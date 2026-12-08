/**
 * Strength Score record mapping (B6a deliverable 13, B1b Record mapping, `science.md` §9).
 *
 * Pure, non-React module so B7b's `strengthHistory` derived cache and B6a's Finish Summary
 * share the exact same mapping with zero duplication.
 */
import {
  toKg,
  type Anchor,
  type Day,
  type Equipment,
  type ExerciseId,
  type LoadType,
  type MassUnit,
  type Measure,
  type TableRecord,
  type WorkoutStatus,
} from '@castiron/core/schema';
import { bodyweightLoadKg, type ScoredSet } from '@castiron/core/training';
import { dayFromDate } from '@/lib/dates';

export type SetRecord = TableRecord<'sets'> & {
  /** Authoritative local workout day when `ctx.workouts` is not passed. */
  readonly workoutDay?: Day;
  /** Workout-snapshotted bodyweight in kg when `ctx.workouts` is not passed. */
  readonly workoutBodyweightKg?: number | null;
};

export interface ExerciseInfo {
  readonly anchor: Anchor | null;
  readonly kx: number | null;
  readonly bodyweightFraction: number;
  readonly equipment: Equipment;
  readonly loadType?: LoadType;
  readonly unilateral?: boolean;
}

export interface WorkoutScoreInfo {
  readonly day: Day;
  readonly status: WorkoutStatus;
  readonly bodyweight: Measure<MassUnit> | null;
  readonly deleted?: boolean;
}

export type ExercisePrefRecord = TableRecord<'exercisePrefs'>;

export interface ToScoredSetsContext {
  readonly exercises: ReadonlyMap<ExerciseId, ExerciseInfo>;
  readonly prefs: ReadonlyMap<ExerciseId, ExercisePrefRecord>;
  readonly bodyweightKgOn: (day: Day) => number | null;
  /**
   * Optional workout lookup by id. When supplied, sets are filtered strictly to live, `completed`
   * workouts and inherit `workout.day` and `workout.bodyweight` (falling back to `bodyweightKgOn`).
   */
  readonly workouts?: ReadonlyMap<string, WorkoutScoreInfo>;
}

/**
 * Resolves the effective load in kg for a completed set given its exercise metadata and bodyweight.
 * - External loads use `toKg(weight)`.
 * - Bilateral per-hand dumbbell exercises (`equipment === 'dumbbell'` and not unilateral, including
 *   Dumbbell Bench Press) double the per-hand load to match `science.md` §9's total-load anchor conversion.
 * - Bodyweight exercises use `bodyweightLoadKg(bodyweightKg, bodyweightFraction, addedKg)`.
 */
export function resolveSetLoadKg(
  set: Pick<TableRecord<'sets'>, 'weight'>,
  exercise: Pick<ExerciseInfo, 'equipment' | 'loadType' | 'bodyweightFraction' | 'unilateral'>,
  bodyweightKg: number | null,
  options: { readonly doublePerHandDumbbell?: boolean } = {},
): number | null {
  const isBodyweight =
    exercise.loadType === 'bodyweight' ||
    (exercise.equipment === 'bodyweight' && exercise.bodyweightFraction > 0);

  if (isBodyweight) {
    if (bodyweightKg === null || !Number.isFinite(bodyweightKg) || bodyweightKg <= 0) {
      return null;
    }
    const addedKg = set.weight !== null ? toKg(set.weight) : 0;
    return bodyweightLoadKg(bodyweightKg, exercise.bodyweightFraction, addedKg);
  }

  if (set.weight === null) return null;
  const rawKg = toKg(set.weight);
  if (!Number.isFinite(rawKg) || rawKg <= 0) return null;

  if (
    options.doublePerHandDumbbell === true &&
    exercise.equipment === 'dumbbell' &&
    exercise.unilateral !== true
  ) {
    return rawKg * 2;
  }

  return rawKg;
}

/**
 * Pure mapper from Castiron `sets` records to core `ScoredSet[]` inputs for `strengthScore`.
 *
 * Rules (B6a deliverable 13, B1b Record mapping):
 * - Only live, completed, non-warmup sets of completed workouts.
 * - Custom exercises (`custom:*`) and exercises without a positive `(anchor, kx)` are unscored (excluded).
 * - External weights convert with `toKg`; bilateral dumbbell lifts double the per-hand load.
 * - Bodyweight lifts compute system load with `bodyweightLoadKg` using the workout's snapshotted
 *   bodyweight or `ctx.bodyweightKgOn(day)`.
 */
export function toScoredSets(sets: readonly SetRecord[], ctx: ToScoredSetsContext): ScoredSet[] {
  const out: ScoredSet[] = [];

  for (const set of sets) {
    if (set.deleted || set.completedAt === null || set.kind === 'warmup') continue;
    if (set.exerciseId.startsWith('custom:')) continue;

    let day: Day;
    let workoutBwKg: number | null;

    if (ctx.workouts !== undefined) {
      const workout = ctx.workouts.get(set.workoutId);
      if (workout === undefined || workout.deleted === true || workout.status !== 'completed') {
        continue;
      }
      day = workout.day;
      workoutBwKg = workout.bodyweight !== null ? toKg(workout.bodyweight) : null;
    } else {
      day = set.workoutDay ?? dayFromDate(new Date(set.completedAt));
      workoutBwKg = set.workoutBodyweightKg ?? null;
    }

    const info = ctx.exercises.get(set.exerciseId);
    if (
      info === undefined ||
      info.anchor === null ||
      info.kx === null ||
      !Number.isFinite(info.kx) ||
      info.kx <= 0
    ) {
      continue;
    }

    const bwKg = workoutBwKg ?? ctx.bodyweightKgOn(day);
    const loadKg = resolveSetLoadKg(set, info, bwKg, { doublePerHandDumbbell: true });
    if (loadKg === null) continue;

    out.push({
      day,
      loadKg,
      reps: set.reps,
      rir: set.rir,
      rpe: set.rpe,
      kind: set.kind,
      mapping: { anchor: info.anchor, kx: info.kx },
    });
  }

  return out;
}
