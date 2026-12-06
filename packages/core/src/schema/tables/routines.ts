/** `routines`: a reusable workout template (ARCHITECTURE §4.9 Training). */
import { z } from '../zod.ts';
import { ExerciseId, MASS_UNITS, Name, Note, Uuid, measure } from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { PLANNED_SETS_MAX, PlannedSet, SlotNote, SlotRestSec, SupersetGroup } from './slots.ts';

/** Most exercise slots in one routine (§4.9). */
export const ROUTINE_EXERCISES_MAX = 30;

export const PROGRESSION_RULES = ['double', 'linear', 'rpe', 'none'] as const;
export const ProgressionRule = z.enum(PROGRESSION_RULES);
export type ProgressionRule = z.infer<typeof ProgressionRule>;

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
  notes: SlotNote,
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
