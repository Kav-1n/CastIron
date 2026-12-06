/** `routines`: a reusable workout template (ARCHITECTURE §4.9 Training). */
import { z } from 'zod';
import { ExerciseId, MASS_UNITS, Name, Note, Uuid, measure } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { Rir, SET_DURATION_SEC_MAX, SET_REPS_MAX, SetKind } from './sets.ts';
import { Load, PLANNED_SETS_MAX, SlotRestSec, SupersetGroup } from './workouts.ts';

/** Most exercise slots in one routine (§4.9). */
export const ROUTINE_EXERCISES_MAX = 30;

export const PROGRESSION_RULES = ['double', 'linear', 'rpe', 'none'] as const;
export const ProgressionRule = z.enum(PROGRESSION_RULES);
export type ProgressionRule = z.infer<typeof ProgressionRule>;

/** A rep target or range; `min` ≤ `max`. */
export const RepRange = z
  .looseObject({
    min: z.int().min(0).max(SET_REPS_MAX),
    max: z.int().min(0).max(SET_REPS_MAX),
  })
  .superRefine((range, ctx) => {
    if (range.min > range.max) {
      ctx.addIssue({ code: 'custom', path: ['max'], message: 'max must be at least min' });
    }
  });
export type RepRange = z.infer<typeof RepRange>;

export const PlannedSet = z.looseObject({
  kind: SetKind,
  reps: RepRange.nullable(),
  load: Load.nullable(),
  rir: Rir.nullable(),
  durationSec: z.number().min(0).max(SET_DURATION_SEC_MAX).nullable(),
});
export type PlannedSet = z.infer<typeof PlannedSet>;

export const Progression = z.looseObject({
  rule: ProgressionRule,
  /** Load step, or null for the exercise's default increment. */
  increment: measure(MASS_UNITS, { gt: 0 }).nullable(),
});
export type Progression = z.infer<typeof Progression>;

export const RoutineExercise = z.looseObject({
  key: Uuid,
  exerciseId: ExerciseId,
  supersetGroup: SupersetGroup,
  restSec: SlotRestSec,
  notes: Note,
  sets: z.array(PlannedSet).max(PLANNED_SETS_MAX),
  progression: Progression,
});
export type RoutineExercise = z.infer<typeof RoutineExercise>;

export const routineShape = {
  name: Name.min(1),
  /** Folder name; `''` when the routine is not in a folder. */
  folder: Name,
  notes: Note,
  archived: z.boolean(),
  exercises: z.array(RoutineExercise).max(ROUTINE_EXERCISES_MAX),
};

type RoutineShaped = z.infer<z.ZodObject<typeof routineShape>>;

function checkRoutine(routine: RoutineShaped, ctx: z.RefinementCtx<RoutineShaped>): void {
  checkUnique(routine.exercises, (slot) => slot.key, ctx, ['exercises'], 'slot key');
}

const RoutineFieldsBase = z.looseObject(routineShape);
export type RoutineFields = z.infer<typeof RoutineFieldsBase>;
export const RoutineFields = RoutineFieldsBase.superRefine(checkRoutine);

export const Routine = withEnvelope(routineShape).superRefine(checkRoutine);
export type Routine = z.infer<typeof Routine>;

export const routines = defineTable({
  name: 'routines',
  version: 1,
  fields: RoutineFields,
  record: Routine,
  fieldNames: Object.keys(routineShape),
  writeGroups: {},
  logicalKey: null,
  defaults: { folder: '', notes: '', archived: false, exercises: [] },
});
