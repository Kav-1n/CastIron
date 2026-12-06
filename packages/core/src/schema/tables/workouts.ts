/** `workouts`: one training session (ARCHITECTURE §4.9 Training). Its sets live in `sets`. */
import { z } from 'zod';
import { Day, EpochMs, ExerciseId, MASS_UNITS, Name, Note, Uuid, measure } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { Load, PLANNED_SETS_MAX, PlannedSet, SlotRestSec, SupersetGroup } from './slots.ts';

/**
 * Most exercise slots in one workout (§4.9). Being within this and `PLANNED_SETS_MAX` does not guarantee a
 * workout fits: the write path throws `RecordTooLargeError` when the stamped record is over `MAX_RECORD_BYTES`
 * (40,960). With 200-character notes and suggestion reasons, 12 slots × 6 planned sets is about 17.7 kB, 20 slots
 * fit at most 11 planned sets each and 40 slots at most 2 (`stamp.test.ts`, realistic workout sizes).
 */
export const WORKOUT_EXERCISES_MAX = 40;

export const WORKOUT_STATUSES = ['active', 'completed', 'discarded'] as const;
export const WorkoutStatus = z.enum(WORKOUT_STATUSES);
export type WorkoutStatus = z.infer<typeof WorkoutStatus>;

/** The progression engine's suggestion for the next set, with the reason shown to the user. */
export const Suggestion = z.looseObject({
  load: Load.nullable(),
  reps: z.int().min(0).max(1000).nullable(),
  reason: Note,
});
export type Suggestion = z.infer<typeof Suggestion>;

export const WorkoutExercise = z.looseObject({
  /** Slot id, so one exercise can appear twice in a workout. Sets point at it via `exerciseKey`. */
  key: Uuid,
  exerciseId: ExerciseId,
  supersetGroup: SupersetGroup,
  restSec: SlotRestSec,
  notes: Note,
  /**
   * The prescription snapshotted when the workout started (from the routine or program, or as the user planned
   * it), so later edits to the routine don't rewrite history, and the progression engine's suggestion.
   */
  target: z.looseObject({
    sets: z.array(PlannedSet).max(PLANNED_SETS_MAX),
    suggestion: Suggestion.nullable(),
  }),
});
export type WorkoutExercise = z.infer<typeof WorkoutExercise>;

export const workoutShape = {
  day: Day,
  startedAt: EpochMs,
  endedAt: EpochMs.nullable(),
  status: WorkoutStatus,
  name: Name,
  routineId: Uuid.nullable(),
  programId: Uuid.nullable(),
  /** Which day of the program this workout is, or null. */
  programDayIndex: z.int().min(0).max(1000).nullable(),
  isDeload: z.boolean(),
  notes: Note,
  /** How ready the user felt, 1–5, or null. */
  readiness: z.int().min(1).max(5).nullable(),
  bodyweight: measure(MASS_UNITS, { gt: 0 }).nullable(),
  exercises: z.array(WorkoutExercise).max(WORKOUT_EXERCISES_MAX),
};

type WorkoutShaped = z.infer<z.ZodObject<typeof workoutShape>>;

/**
 * Rules inside one merge unit only (§4.4): slot keys are unique (`exercises`), and the `g:lifecycle` group
 * agrees with itself (an active workout has no end; a completed one has).
 */
function checkWorkout(workout: WorkoutShaped, ctx: z.RefinementCtx<WorkoutShaped>): void {
  checkUnique(workout.exercises, (slot) => slot.key, ctx, ['exercises'], 'slot key');
  if (workout.status === 'active' && workout.endedAt !== null) {
    ctx.addIssue({ code: 'custom', path: ['endedAt'], message: 'An active workout has no end' });
  }
  if (workout.status === 'completed' && workout.endedAt === null) {
    ctx.addIssue({ code: 'custom', path: ['endedAt'], message: 'A completed workout has an end' });
  }
}

const WorkoutFieldsBase = z.looseObject(workoutShape);
export type WorkoutFields = z.infer<typeof WorkoutFieldsBase>;
export const WorkoutFields = WorkoutFieldsBase.superRefine(checkWorkout);

export const Workout = withEnvelope(workoutShape).superRefine(checkWorkout);
export type Workout = z.infer<typeof Workout>;

export const workouts = defineTable({
  name: 'workouts',
  version: 1,
  fields: WorkoutFields,
  record: Workout,
  fieldNames: Object.keys(workoutShape),
  writeGroups: {
    'g:placement': ['day', 'startedAt'],
    'g:lifecycle': ['status', 'endedAt'],
    'g:source': ['routineId', 'programId', 'programDayIndex'],
  },
  logicalKey: null,
  defaults: {
    endedAt: null,
    name: '',
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: null,
    bodyweight: null,
    exercises: [],
  },
});
