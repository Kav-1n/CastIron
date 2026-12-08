/**
 * Workout lifecycle and multi-record write actions (PRD TR-3, TR-8, TR-9, PG-6).
 *
 * Every delete/discard/remove offers Undo via `remove` → `restore` or status flip,
 * and every multi-record operation runs in a single `putMany` transaction.
 */
import type { TableRecord, WorkoutExercise } from '@castiron/core/schema';
import { getDb, getMeta, listByIndex, put, putMany, type PutInput, type WriteOp } from '@/db';
import { todayDay } from '@/lib/dates';
import { defaultWorkoutName } from './copy';
import { getLatestTrendWeight, listActiveWorkouts } from './data';
import {
  clearDismissedOrders,
  clearDismissedOrdersForSlot,
  restoreDismissedOrdersForSlot,
  setDismissedOrdersMap,
} from './logger/dismissedOrders';
import { clearRestTimer } from './logger/restTimer';
import { checkWorkoutSize } from './sizeGuards';

export {
  buildRepeatedWorkout,
  repeatWorkout,
  type BuildRepeatedWorkoutOptions,
  type RepeatWorkoutOptions,
  type RepeatWorkoutResult,
  type RepeatWorkoutSource,
} from './history/repeat';

export function workoutToPutInput(workout: TableRecord<'workouts'>): PutInput<'workouts'> {
  return {
    id: workout.id,
    day: workout.day,
    startedAt: workout.startedAt,
    endedAt: workout.endedAt,
    status: workout.status,
    name: workout.name,
    routineId: workout.routineId,
    programId: workout.programId,
    programDayIndex: workout.programDayIndex,
    isDeload: workout.isDeload,
    notes: workout.notes,
    readiness: workout.readiness,
    bodyweight: workout.bodyweight,
    exercises: workout.exercises,
    gymAdapt: workout.gymAdapt,
  };
}

export function setToPutInput(set: TableRecord<'sets'>): PutInput<'sets'> {
  return {
    id: set.id,
    workoutId: set.workoutId,
    exerciseKey: set.exerciseKey,
    exerciseId: set.exerciseId,
    order: set.order,
    kind: set.kind,
    weight: set.weight,
    reps: set.reps,
    rir: set.rir,
    rpe: set.rpe,
    durationSec: set.durationSec,
    distance: set.distance,
    side: set.side,
    completedAt: set.completedAt,
    pain: set.pain,
    note: set.note,
  };
}

/**
 * Starts a new empty workout (`status: 'active'`, local day, `startedAt`, default name,
 * latest trend bodyweight copied in kg if available, `programId: null`, `programDayIndex: null`, `gymAdapt: null`).
 */
export async function startEmptyWorkout(
  options: {
    readonly name?: string;
    readonly now?: Date;
    readonly readiness?: 1 | 2 | 3 | 4 | 5 | null;
    readonly isDeload?: boolean;
  } = {},
): Promise<TableRecord<'workouts'>> {
  const now = options.now ?? new Date();
  const trend = await getLatestTrendWeight();
  const record: PutInput<'workouts'> = {
    id: crypto.randomUUID(),
    day: todayDay(now),
    startedAt: now.getTime(),
    endedAt: null,
    status: 'active',
    name: (options.name ?? defaultWorkoutName(now)).trim() || 'Workout',
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: options.isDeload ?? false,
    notes: '',
    readiness: options.readiness ?? null,
    bodyweight: trend ? { value: Number(trend.weightKg.toFixed(2)), unit: 'kg' } : null,
    exercises: [],
    gymAdapt: null,
  };
  return put('workouts', record);
}

/**
 * Resumes the active workout if one already exists on this device; otherwise creates a new empty workout.
 */
export async function startOrResumeWorkout(): Promise<TableRecord<'workouts'>> {
  const active = await listActiveWorkouts();
  if (active[0]) return active[0];
  return startEmptyWorkout();
}

/**
 * Marks a workout completed (`status: 'completed'`, `endedAt: now`), and clears `meta.restTimer`
 * if the timer belongs to this workout.
 */
export async function finishWorkout(
  workout: TableRecord<'workouts'>,
  nowMs = Date.now(),
): Promise<TableRecord<'workouts'>> {
  const endedAt = Math.max(workout.startedAt, nowMs);
  const updated = await put('workouts', {
    ...workoutToPutInput(workout),
    status: 'completed',
    endedAt,
  });
  const timer = await getMeta(getDb(), 'restTimer');
  if (timer && timer.workoutId === workout.id) {
    await clearRestTimer();
  }
  await clearDismissedOrders(workout.id);
  return updated;
}

/**
 * Discards an active workout (`status: 'discarded'`, `endedAt: now`), keeping its sets intact,
 * and returns an `undo()` callback that restores it back to `status: 'active', endedAt: null`.
 */
export async function discardWorkout(
  workout: TableRecord<'workouts'>,
  nowMs = Date.now(),
): Promise<{
  readonly discarded: TableRecord<'workouts'>;
  readonly undo: () => Promise<TableRecord<'workouts'>>;
}> {
  const endedAt = Math.max(workout.startedAt, nowMs);
  const previous = workoutToPutInput(workout);
  const discarded = await put('workouts', {
    ...previous,
    status: 'discarded',
    endedAt,
  });
  const timer = await getMeta(getDb(), 'restTimer');
  if (timer && timer.workoutId === workout.id) {
    await clearRestTimer();
  }
  const previousDismissed = await clearDismissedOrders(workout.id);
  return {
    discarded,
    undo: async () => {
      const restored = await put('workouts', {
        ...previous,
        status: 'active',
        endedAt: null,
      });
      if (Object.keys(previousDismissed).length > 0) {
        await setDismissedOrdersMap(workout.id, previousDismissed);
      }
      return restored;
    },
  };
}

/**
 * Deletes a workout and all of its live sets in one `putMany` transaction,
 * returning an `undo()` callback that restores the workout and every deleted set in one `putMany`.
 */
export async function deleteWorkoutAndSets(workoutId: string): Promise<{
  readonly setIds: readonly string[];
  readonly undo: () => Promise<void>;
}> {
  const sets = await listByIndex('sets', 'workoutId', { equals: workoutId });
  const liveSetIds = sets.filter((s) => !s.deleted).map((s) => s.id);
  const removeOps: WriteOp[] = [
    ...liveSetIds.map((id): WriteOp => ({ op: 'remove', table: 'sets', id })),
    { op: 'remove', table: 'workouts', id: workoutId },
  ];
  await putMany(removeOps);

  const timer = await getMeta(getDb(), 'restTimer');
  if (timer && timer.workoutId === workoutId) {
    await clearRestTimer();
  }
  const previousDismissed = await clearDismissedOrders(workoutId);

  return {
    setIds: liveSetIds,
    undo: async () => {
      const restoreOps: WriteOp[] = [
        { op: 'restore', table: 'workouts', id: workoutId },
        ...liveSetIds.map((id): WriteOp => ({ op: 'restore', table: 'sets', id })),
      ];
      await putMany(restoreOps);
      if (Object.keys(previousDismissed).length > 0) {
        await setDismissedOrdersMap(workoutId, previousDismissed);
      }
    },
  };
}

/**
 * Replaces an exercise in a workout slot and updates all of its logged sets' `exerciseId`
 * in one atomic `putMany` transaction (PRD TR-8, B6a deliverable 10).
 */
export async function replaceWorkoutExercise(
  workout: TableRecord<'workouts'>,
  slotKey: string,
  newExerciseId: string,
  slotSets: readonly TableRecord<'sets'>[],
): Promise<void> {
  const nextExercises: WorkoutExercise[] = workout.exercises.map((slot) =>
    slot.key === slotKey ? { ...slot, exerciseId: newExerciseId } : slot,
  );
  const candidate: PutInput<'workouts'> = {
    ...workoutToPutInput(workout),
    exercises: nextExercises,
  };
  const check = checkWorkoutSize(candidate);
  if (!check.ok) {
    throw new Error(check.reason);
  }
  const ops: WriteOp[] = [
    { op: 'put', table: 'workouts', record: candidate },
    ...slotSets
      .filter((s) => !s.deleted && s.exerciseKey === slotKey)
      .map((s): WriteOp => ({
        op: 'put',
        table: 'sets',
        record: { ...setToPutInput(s), exerciseId: newExerciseId },
      })),
  ];
  await putMany(ops);
}

/**
 * Removes an exercise slot and all of its sets in one `putMany` transaction,
 * returning an `undo()` callback that restores the slot and sets in one `putMany`.
 */
export async function removeWorkoutExercise(
  workout: TableRecord<'workouts'>,
  slotKey: string,
  slotSets: readonly TableRecord<'sets'>[],
): Promise<{ readonly undo: () => Promise<void> }> {
  const prevExercises = workout.exercises;
  const nextExercises = prevExercises.filter((slot) => slot.key !== slotKey);
  const setIds = slotSets.filter((s) => !s.deleted && s.exerciseKey === slotKey).map((s) => s.id);

  const ops: WriteOp[] = [
    {
      op: 'put',
      table: 'workouts',
      record: { ...workoutToPutInput(workout), exercises: nextExercises },
    },
    ...setIds.map((id): WriteOp => ({ op: 'remove', table: 'sets', id })),
  ];
  await putMany(ops);
  const prevSlotDismissed = await clearDismissedOrdersForSlot(workout.id, slotKey);

  return {
    undo: async () => {
      const restoreOps: WriteOp[] = [
        {
          op: 'put',
          table: 'workouts',
          record: { ...workoutToPutInput(workout), exercises: prevExercises },
        },
        ...setIds.map((id): WriteOp => ({ op: 'restore', table: 'sets', id })),
      ];
      await putMany(restoreOps);
      await restoreDismissedOrdersForSlot(workout.id, slotKey, prevSlotDismissed);
    },
  };
}

export interface FinishActiveWorkoutResult {
  readonly workout: TableRecord<'workouts'> | null;
  readonly finishedNow: boolean;
}

/**
 * Idempotently finishes a workout only when its stored status is still `'active'`, inside one
 * Dexie `rw` transaction so a double tap, key repeat, stale prop, or second tab cannot finish
 * or advance a program twice. When already `'completed'` (or not `'active'`), writes nothing
 * (preserving `endedAt`) and returns `finishedNow: false`.
 */
export async function finishActiveWorkout(
  workoutId: string,
  nowMs = Date.now(),
): Promise<FinishActiveWorkoutResult> {
  const db = getDb();
  const result = await db.transaction(
    'rw',
    ['workouts', 'outbox', 'meta', 'syncState'],
    async (): Promise<FinishActiveWorkoutResult> => {
      const current = await db.workouts.get(workoutId);
      if (!current || current.deleted) {
        return { workout: null, finishedNow: false };
      }
      if (current.status !== 'active') {
        return { workout: current, finishedNow: false };
      }
      const endedAt = Math.max(current.startedAt, nowMs);
      const updated = await put(
        'workouts',
        {
          ...workoutToPutInput(current),
          status: 'completed',
          endedAt,
        },
        db,
      );
      return { workout: updated, finishedNow: true };
    },
  );
  if (result.finishedNow) {
    const timer = await getMeta(db, 'restTimer');
    if (timer && timer.workoutId === workoutId) {
      await clearRestTimer();
    }
    await clearDismissedOrders(workoutId);
  }
  return result;
}
