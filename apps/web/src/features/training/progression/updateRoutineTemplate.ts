/**
 * "Update routine template" from a completed workout (PRD TR-9, PG-8; `docs/task-specs/B6b-2.md` §3).
 *
 * Rewrites `routines.exercises` from completed workout slots and their completed working sets
 * while preserving:
 * - k-th `exerciseId` progression rules (counting skipped workout slots, excluding gym-adapted slots),
 * - exact old routine slots for `gymAdapt.swappedKeys` and `gymAdapt.leftOutKeys` in their
 *   specified positions (counting toward the K17 size caps),
 * - K17 size guards (`ROUTINE_EXERCISES_MAX` 30, `PLANNED_SETS_MAX` 20, `canonicalByteLength <= 40,960`,
 *   and `worstCaseWorkoutBytes <= 40,960`) before enabling or writing,
 * - exact Undo restoring the previous `routines` record field-for-field.
 */
import type {
  ExerciseId,
  PlannedSet,
  Progression,
  RoutineExercise,
  TableRecord,
} from '@castiron/core/schema';
import { isReadOnlyRecord, put, type PutInput } from '@/db';
import { routineToPutInput } from '../routines/data';
import { validateRoutineSizeGuard, type RoutineGuardFailureCode } from '../routines/sizeGuard';
import { UPDATE_ROUTINE_COPY } from './copy';

const DEFAULT_PROGRESSION: Progression = { rule: 'double', increment: null };

function cloneProgression(prog: Progression): Progression {
  return {
    rule: prog.rule,
    increment: prog.increment !== null ? { ...prog.increment } : null,
  };
}

function clonePlannedSet(ps: PlannedSet): PlannedSet {
  return {
    kind: ps.kind,
    reps: ps.reps !== null ? { ...ps.reps } : null,
    load: ps.load !== null ? { ...ps.load } : null,
    rir: ps.rir,
    durationSec: ps.durationSec,
    distance: ps.distance !== null ? { ...ps.distance } : null,
  };
}

function cloneRoutineExercise(slot: RoutineExercise): RoutineExercise {
  return {
    key: slot.key,
    exerciseId: slot.exerciseId,
    supersetGroup: slot.supersetGroup,
    restSec: slot.restSec,
    notes: slot.notes,
    sets: slot.sets.map(clonePlannedSet),
    progression: cloneProgression(slot.progression),
  };
}

/**
 * True iff `routine` is eligible for `"Update routine template"` (live, non-archived, writable `v <= known`).
 */
export function isRoutineUpdatable(
  routine: TableRecord<'routines'> | null | undefined,
): routine is TableRecord<'routines'> {
  return (
    routine !== null &&
    routine !== undefined &&
    !routine.deleted &&
    !routine.archived &&
    !isReadOnlyRecord('routines', routine)
  );
}

/**
 * Pure builder computing the updated `routines` record from `routine`, `workout`, and `sets`.
 * Preserves `id`, `name`, `folder`, `notes`, `archived` and rewrites `exercises` per B6b-2 §3.
 * Does NOT slice sets to `PLANNED_SETS_MAX` so the K17 size guard catches >20 working sets cleanly.
 */
export function buildUpdatedRoutineFromWorkout(
  routine: TableRecord<'routines'>,
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
): PutInput<'routines'> {
  const completedWorkingByKey = new Map<string, TableRecord<'sets'>[]>();
  for (const s of sets) {
    if (s.deleted || s.completedAt === null || s.kind === 'warmup') continue;
    const list = completedWorkingByKey.get(s.exerciseKey);
    if (list === undefined) completedWorkingByKey.set(s.exerciseKey, [s]);
    else list.push(s);
  }
  for (const list of completedWorkingByKey.values()) {
    list.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }

  const adaptedKeys = new Set<string>(
    workout.gymAdapt ? [...workout.gymAdapt.swappedKeys, ...workout.gymAdapt.leftOutKeys] : [],
  );

  const oldSlotByKey = new Map<string, RoutineExercise>(routine.exercises.map((s) => [s.key, s]));
  const oldProgressionsByExId = new Map<ExerciseId, Progression[]>();
  for (const oldSlot of routine.exercises) {
    // Kept (gym-adapted) slots keep their own progression and are left out of k-th matching.
    if (adaptedKeys.has(oldSlot.key)) continue;
    const list = oldProgressionsByExId.get(oldSlot.exerciseId);
    if (list === undefined) oldProgressionsByExId.set(oldSlot.exerciseId, [oldSlot.progression]);
    else list.push(oldSlot.progression);
  }

  const resultSlots: RoutineExercise[] = [];
  const placedKeptKeys = new Set<string>();
  const seenWorkoutCountByExId = new Map<ExerciseId, number>();

  // Step 1: Walk workout slots one by one, in order.
  for (const wSlot of workout.exercises) {
    if (adaptedKeys.has(wSlot.key)) {
      // A workout slot with an adapted key never enters the routine itself and never increments k.
      const keptOld = oldSlotByKey.get(wSlot.key);
      if (keptOld && !placedKeptKeys.has(keptOld.key)) {
        resultSlots.push(cloneRoutineExercise(keptOld));
        placedKeptKeys.add(keptOld.key);
      }
      continue;
    }

    // Skipped slots still count in the k-th matching for their exerciseId.
    const k = seenWorkoutCountByExId.get(wSlot.exerciseId) ?? 0;
    seenWorkoutCountByExId.set(wSlot.exerciseId, k + 1);

    const working = completedWorkingByKey.get(wSlot.key) ?? [];
    if (working.length === 0) continue;

    const repsValues = working
      .map((s) => s.reps)
      .filter((r): r is number => r !== null && Number.isInteger(r) && r >= 0);
    const repMin = repsValues.length > 0 ? Math.min(...repsValues) : null;
    const repMax = repsValues.length > 0 ? Math.max(...repsValues) : null;

    const plannedSets: PlannedSet[] = working.map((s) => ({
      kind: s.kind,
      reps:
        repMin !== null && repMax !== null
          ? { min: repMin, max: repMax }
          : s.reps !== null
            ? { min: s.reps, max: s.reps }
            : null,
      load: s.weight !== null ? { ...s.weight } : null,
      rir: s.rir,
      durationSec: s.durationSec,
      distance: s.distance !== null ? { ...s.distance } : null,
    }));

    const matchedProgression =
      oldProgressionsByExId.get(wSlot.exerciseId)?.[k] ?? DEFAULT_PROGRESSION;

    resultSlots.push({
      key: wSlot.key,
      exerciseId: wSlot.exerciseId,
      supersetGroup: wSlot.supersetGroup,
      restSec: wSlot.restSec,
      notes: wSlot.notes,
      sets: plannedSets,
      progression: cloneProgression(matchedProgression),
    });
  }

  // Step 2: Insert remaining kept old slots (e.g. leftOutKeys or removed swappedKeys) right after
  // the nearest earlier old routine slot present in `resultSlots`, or first if none.
  for (let i = 0; i < routine.exercises.length; i += 1) {
    const oldSlot = routine.exercises[i];
    if (!oldSlot || !adaptedKeys.has(oldSlot.key) || placedKeptKeys.has(oldSlot.key)) continue;

    let insertAt = 0;
    for (let j = i - 1; j >= 0; j -= 1) {
      const earlier = routine.exercises[j];
      if (!earlier) continue;
      const idxInResult = resultSlots.findIndex((s) => s.key === earlier.key);
      if (idxInResult !== -1) {
        insertAt = idxInResult + 1;
        break;
      }
    }

    resultSlots.splice(insertAt, 0, cloneRoutineExercise(oldSlot));
    placedKeptKeys.add(oldSlot.key);
  }

  return {
    id: routine.id,
    name: routine.name,
    folder: routine.folder,
    notes: routine.notes,
    archived: routine.archived,
    exercises: resultSlots,
  };
}

export type UpdateRoutineCheckResult =
  | {
      readonly ok: true;
      readonly candidate: PutInput<'routines'>;
      readonly routineBytes: number;
      readonly worstCaseWorkoutBytes: number;
    }
  | {
      readonly ok: false;
      readonly code: RoutineGuardFailureCode | 'empty';
      readonly reason: string;
      readonly routineBytes: number;
      readonly worstCaseWorkoutBytes: number;
    };

/**
 * Validates whether updating `routine` from `workout` and `sets` fits all K17 limits:
 * `exercises <= 30`, every slot's `sets <= 20`, valid `RoutineFields`,
 * `canonicalByteLength(stampedRoutine) <= 40,960`, and `worstCaseWorkoutBytes <= 40,960`.
 */
export function canUpdateRoutineTemplate(
  routine: TableRecord<'routines'>,
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
): UpdateRoutineCheckResult {
  const candidate = buildUpdatedRoutineFromWorkout(routine, workout, sets);
  if (candidate.exercises.length === 0) {
    return {
      ok: false,
      code: 'empty',
      reason: UPDATE_ROUTINE_COPY.noCompletedWorkingSets,
      routineBytes: 0,
      worstCaseWorkoutBytes: 0,
    };
  }

  const guard = validateRoutineSizeGuard(candidate);
  if (!guard.ok) {
    return guard;
  }

  return {
    ok: true,
    candidate,
    routineBytes: guard.routineBytes,
    worstCaseWorkoutBytes: guard.worstCaseWorkoutBytes,
  };
}

/**
 * Writes the updated routine template to Dexie and returns an `undo()` callback that
 * restores the exact previous `routines` record field-for-field.
 */
export async function updateRoutineTemplate(
  routine: TableRecord<'routines'>,
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
): Promise<{
  readonly updated: TableRecord<'routines'>;
  readonly undo: () => Promise<TableRecord<'routines'>>;
}> {
  if (!isRoutineUpdatable(routine)) {
    throw new Error('This routine cannot be updated.');
  }
  const check = canUpdateRoutineTemplate(routine, workout, sets);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const previous = routineToPutInput(routine);
  const updated = await put('routines', check.candidate);
  return {
    updated,
    undo: () => put('routines', previous),
  };
}
