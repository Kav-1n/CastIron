/**
 * `sets`: one performed set (ARCHITECTURE §4.9 Training). A set record is created on its first edit or
 * completion; untouched planned sets are never stored.
 */
import { z } from '../zod.ts';
import { DISTANCE_UNITS, EpochMs, ExerciseId, Note, Uuid, measure } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { Load, Rir, Rpe, SET_DURATION_SEC_MAX, SET_REPS_MAX, SetKind } from './slots.ts';

export const workoutSetShape = {
  workoutId: Uuid,
  /** The workout slot (`workouts.exercises[].key`) this set belongs to. */
  exerciseKey: Uuid,
  exerciseId: ExerciseId,
  /** Sort position; an insert takes the midpoint of its neighbours. */
  order: z.number(),
  kind: SetKind,
  /** null for unloaded sets; negative means assistance. */
  weight: Load.nullable(),
  reps: z.int().min(0).max(SET_REPS_MAX).nullable(),
  rir: Rir.nullable(),
  rpe: Rpe.nullable(),
  durationSec: z.number().min(0).max(SET_DURATION_SEC_MAX).nullable(),
  distance: measure(DISTANCE_UNITS, { min: 0 }).nullable(),
  side: z.enum(['left', 'right']).nullable(),
  completedAt: EpochMs.nullable(),
  /** The user flagged pain on this set; progression pauses. */
  pain: z.boolean(),
  note: Note,
};

export const WorkoutSetFields = z.looseObject(workoutSetShape);
export type WorkoutSetFields = z.infer<typeof WorkoutSetFields>;

/** A `sets` record. Named `WorkoutSet` so it doesn't shadow the built-in `Set`. */
export const WorkoutSet = withEnvelope(workoutSetShape);
export type WorkoutSet = z.infer<typeof WorkoutSet>;

export const sets = defineTable({
  name: 'sets',
  version: 1,
  fields: WorkoutSetFields,
  record: WorkoutSet,
  fieldNames: Object.keys(workoutSetShape),
  writeGroups: {},
  logicalKey: null,
  defaults: {
    weight: null,
    reps: null,
    rir: null,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: null,
    pain: false,
    note: '',
  },
});
