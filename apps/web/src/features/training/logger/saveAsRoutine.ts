/**
 * "Save as new routine" from a completed workout (PRD TR-9, B6a deliverables 11 & 20).
 *
 * Writes a `routines` record with exercises, set count, rep range from what was performed,
 * rest overrides, superset groups, and default progression rule `double`. Enforces
 * `ROUTINE_EXERCISES_MAX` (30) and `worstCaseWorkoutBytes <= MAX_RECORD_BYTES` before writing.
 */
import {
  PLANNED_SETS_MAX,
  ROUTINE_EXERCISES_MAX,
  type PlannedSet,
  type RoutineExercise,
  type TableRecord,
} from '@castiron/core/schema';
import { put, type PutInput } from '@/db';
import { checkRoutineSize, type SizeCheckResult } from '../sizeGuards';

export function buildRoutineDraftFromWorkout(
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
  nameOverride?: string,
): PutInput<'routines'> {
  const setsByKey = new Map<string, TableRecord<'sets'>[]>();
  for (const s of sets) {
    if (s.deleted || s.completedAt === null) continue;
    const list = setsByKey.get(s.exerciseKey);
    if (list === undefined) setsByKey.set(s.exerciseKey, [s]);
    else list.push(s);
  }

  const exercises: RoutineExercise[] = workout.exercises.map((slot) => {
    const performed = (setsByKey.get(slot.key) ?? []).sort((a, b) => a.order - b.order);
    const working = performed.filter((s) => s.kind !== 'warmup');
    const sourceSets = working.length > 0 ? working : performed;

    const repsValues = sourceSets
      .map((s) => s.reps)
      .filter((r): r is number => r !== null && Number.isInteger(r) && r >= 0);
    const repMin = repsValues.length > 0 ? Math.min(...repsValues) : null;
    const repMax = repsValues.length > 0 ? Math.max(...repsValues) : null;

    const plannedSets: PlannedSet[] =
      sourceSets.length > 0
        ? sourceSets.slice(0, PLANNED_SETS_MAX).map((s) => ({
            kind: s.kind,
            reps:
              repMin !== null && repMax !== null
                ? { min: repMin, max: repMax }
                : s.reps !== null
                  ? { min: s.reps, max: s.reps }
                  : null,
            load: s.weight,
            rir: s.rir,
            durationSec: s.durationSec,
            distance: s.distance !== null && s.distance.value > 0 ? s.distance : null,
          }))
        : slot.target.sets.slice(0, PLANNED_SETS_MAX);

    return {
      key: crypto.randomUUID(),
      exerciseId: slot.exerciseId,
      supersetGroup: slot.supersetGroup,
      restSec: slot.restSec,
      notes: slot.notes,
      sets: plannedSets,
      progression: { rule: 'double', increment: null },
    };
  });

  const rawName = (nameOverride ?? workout.name).trim();
  return {
    id: crypto.randomUUID(),
    name: rawName.length > 0 ? rawName.slice(0, 200) : 'Saved routine',
    folder: '',
    notes: workout.notes,
    archived: false,
    exercises,
  };
}

/** Validates whether a workout can be saved as a routine (≤ 30 slots and worst-case workout fits 40 KB). */
export function canSaveWorkoutAsRoutine(
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
): SizeCheckResult {
  if (workout.exercises.length === 0) {
    return { ok: false, bytes: 0, reason: 'Add at least one exercise to save as a routine.' };
  }
  if (workout.exercises.length > ROUTINE_EXERCISES_MAX) {
    return {
      ok: false,
      bytes: 0,
      reason: `Routines hold up to ${String(ROUTINE_EXERCISES_MAX)} exercises.`,
    };
  }
  const draft = buildRoutineDraftFromWorkout(workout, sets);
  return checkRoutineSize(draft);
}

/** Persists a new `routines` record from `workout` and `sets`. Throws if size check fails. */
export async function saveWorkoutAsRoutine(
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
  nameOverride?: string,
): Promise<TableRecord<'routines'>> {
  const draft = buildRoutineDraftFromWorkout(workout, sets, nameOverride);
  const check = checkRoutineSize(draft);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  return put('routines', draft);
}
