/** `workouts`: one training session (ARCHITECTURE §4.9 Training). Its sets live in `sets`. */
import { z } from 'zod';
import { Day, EpochMs, ExerciseId, MASS_UNITS, Name, Note, Uuid, measure } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** Most exercise slots in one workout (§4.9). */
export const WORKOUT_EXERCISES_MAX = 40;
/** Longest superset label, such as "A". */
export const SUPERSET_GROUP_MAX = 40;
/** Longest rest between sets, in seconds. */
export const SLOT_REST_SEC_MAX = 3600;
/** Most planned sets per slot. */
export const PLANNED_SETS_MAX = 20;

/** A superset label shared by the slots done back to back, or null. */
export const SupersetGroup = z.string().min(1).max(SUPERSET_GROUP_MAX).nullable();

/** A rest override in seconds, or null for the default. */
export const SlotRestSec = z.int().min(0).max(SLOT_REST_SEC_MAX).nullable();

/** A load: negative means assistance (§4.9 `sets.weight`). */
export const Load = measure(MASS_UNITS);
export type Load = z.infer<typeof Load>;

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
  target: z.looseObject({
    sets: z.int().min(0).max(PLANNED_SETS_MAX),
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
