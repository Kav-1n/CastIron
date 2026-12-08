/**
 * Repeat a past workout (`TR-12`, `docs/task-specs/HV-1.md` deliverable 1).
 *
 * - `buildRepeatedWorkout`: pure builder creating a new `active` `PutInput<'workouts'>`
 *   with copied exercise slots, order, superset groups, rest overrides and slot notes;
 *   logged completed sets (warm-ups included) mapped to `PlannedSet`s; and cleared source/program
 *   links, workout notes, `isDeload` and `gymAdapt`.
 * - `repeatWorkout`: enforces active-workout guard, read-only guard and `checkWorkoutSize`
 *   before writing to IndexedDB.
 */
import {
  PLANNED_SETS_MAX,
  type MassUnit,
  type Measure,
  type PlannedSet,
  type TableRecord,
  type WorkoutExercise,
  type WorkoutFields,
} from '@castiron/core/schema';
import { isReadOnlyRecord, listByIndex, put, type PutInput } from '@/db';
import { todayDay } from '@/lib/dates';
import { pushToast } from '@/ui/Toast';
import { getLatestTrendWeight, listActiveWorkouts } from '../data';
import type { ReadinessScore } from '../progression/copy';
import { checkWorkoutSize } from '../sizeGuards';
import { HISTORY_COPY } from './copy';

export interface BuildRepeatedWorkoutOptions {
  readonly now: Date;
  readonly readiness: ReadinessScore | null;
  readonly bodyweight: Measure<MassUnit> | null;
}

export type RepeatWorkoutSource = Pick<WorkoutFields, 'name' | 'exercises'> & {
  readonly id?: string;
};

function rirFromLoggedSet(set: Pick<TableRecord<'sets'>, 'rir' | 'rpe'>): number | null {
  if (set.rir !== null) return set.rir;
  if (set.rpe !== null) {
    const derived = Number((10 - set.rpe).toPrecision(4));
    return Math.min(10, Math.max(0, derived));
  }
  return null;
}

function loggedSetToPlannedSet(set: TableRecord<'sets'>): PlannedSet {
  return {
    kind: set.kind,
    reps: set.reps !== null ? { min: set.reps, max: set.reps } : null,
    load: set.weight,
    rir: rirFromLoggedSet(set),
    durationSec: set.durationSec,
    distance: set.distance !== null && set.distance.value > 0 ? set.distance : null,
  };
}

/**
 * Purely constructs a `PutInput<'workouts'>` for a new `active` workout repeating `source`.
 */
export function buildRepeatedWorkout(
  source: RepeatWorkoutSource,
  sets: readonly TableRecord<'sets'>[],
  options: BuildRepeatedWorkoutOptions,
): PutInput<'workouts'> {
  const setsByKey = new Map<string, TableRecord<'sets'>[]>();
  for (const s of sets) {
    if (s.deleted || s.completedAt === null) continue;
    if (source.id !== undefined && s.workoutId !== source.id) continue;
    const list = setsByKey.get(s.exerciseKey);
    if (list === undefined) setsByKey.set(s.exerciseKey, [s]);
    else list.push(s);
  }

  const exercises: WorkoutExercise[] = source.exercises.map((slot) => {
    const completed = (setsByKey.get(slot.key) ?? []).sort((a, b) => a.order - b.order);
    const plannedSets: PlannedSet[] =
      completed.length > 0
        ? completed.slice(0, PLANNED_SETS_MAX).map(loggedSetToPlannedSet)
        : slot.target.sets.slice(0, PLANNED_SETS_MAX);

    return {
      key: crypto.randomUUID(),
      exerciseId: slot.exerciseId,
      supersetGroup: slot.supersetGroup,
      restSec: slot.restSec,
      notes: slot.notes,
      target: {
        sets: plannedSets,
        suggestion: null,
      },
    };
  });

  return {
    id: crypto.randomUUID(),
    day: todayDay(options.now),
    startedAt: options.now.getTime(),
    endedAt: null,
    status: 'active',
    name: source.name,
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: options.readiness,
    bodyweight: options.bodyweight,
    exercises,
    gymAdapt: null,
  };
}

export interface RepeatWorkoutOptions {
  readonly sets?: readonly TableRecord<'sets'>[];
  readonly now?: Date;
  readonly readiness?: ReadinessScore | null;
}

export type RepeatWorkoutResult =
  | { readonly ok: true; readonly workout: TableRecord<'workouts'> }
  | {
      readonly ok: false;
      readonly code: 'activeWorkout' | 'readOnly' | 'tooLarge' | 'writeFailed';
      readonly reason: string;
      readonly activeWorkoutId?: string;
    };

/**
 * Repeats a completed workout into a new `active` workout if no workout is currently active
 * and `checkWorkoutSize` passes. Shows an error toast and writes nothing on failure.
 */
export async function repeatWorkout(
  source: TableRecord<'workouts'>,
  options: RepeatWorkoutOptions = {},
): Promise<RepeatWorkoutResult> {
  if (isReadOnlyRecord('workouts', source)) {
    return {
      ok: false,
      code: 'readOnly',
      reason: HISTORY_COPY.couldNotRepeatWorkout,
    };
  }

  // Separate parallel single-store reads (K25).
  const [activeWorkouts, trend, resolvedSets] = await Promise.all([
    listActiveWorkouts(),
    getLatestTrendWeight(),
    options.sets !== undefined
      ? Promise.resolve(options.sets)
      : listByIndex('sets', 'workoutId', { equals: source.id }),
  ]);

  const existingActive = activeWorkouts[0];
  if (existingActive) {
    pushToast({ variant: 'error', message: HISTORY_COPY.repeatActiveGuard });
    return {
      ok: false,
      code: 'activeWorkout',
      reason: HISTORY_COPY.repeatActiveGuard,
      activeWorkoutId: existingActive.id,
    };
  }

  const now = options.now ?? new Date();
  const bodyweight: Measure<MassUnit> | null = trend
    ? { value: Number(trend.weightKg.toFixed(2)), unit: 'kg' }
    : null;

  const candidate = buildRepeatedWorkout(source, resolvedSets, {
    now,
    readiness: options.readiness ?? null,
    bodyweight,
  });

  const sizeCheck = checkWorkoutSize(candidate);
  if (!sizeCheck.ok) {
    pushToast({ variant: 'error', message: sizeCheck.reason });
    return {
      ok: false,
      code: 'tooLarge',
      reason: sizeCheck.reason,
    };
  }

  try {
    const workout = await put('workouts', candidate);
    return { ok: true, workout };
  } catch (err) {
    const reason =
      err instanceof Error && err.message ? err.message : HISTORY_COPY.couldNotRepeatWorkout;
    pushToast({ variant: 'error', message: reason });
    return {
      ok: false,
      code: 'writeFailed',
      reason,
    };
  }
}
