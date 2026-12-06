/**
 * `exercisePrefs`: per-exercise preferences (ARCHITECTURE §4.9 Training). Logical key `exerciseId`: one live
 * record per exercise (§4.10).
 */
import { z } from '../zod.ts';
import { ExerciseId, MASS_UNITS, Note, Uuid, measure } from '../common.ts';
import { defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';
import { SlotRestSec } from './slots.ts';

export const PAUSED_REASONS = ['pain', 'manual'] as const;
export const PausedReason = z.enum(PAUSED_REASONS);
export type PausedReason = z.infer<typeof PausedReason>;

export const exercisePrefShape = {
  exerciseId: ExerciseId,
  /** Rest override in seconds, or null for the rest-class default. */
  restSec: SlotRestSec,
  /** Load step override, or null. */
  increment: measure(MASS_UNITS, { gt: 0 }).nullable(),
  progressionPaused: z.boolean(),
  /** Why progression is paused, or null. */
  pausedReason: PausedReason.nullable(),
  /** The bar (`settings.equipment.bars[].id`) used for this exercise, or null. */
  barId: Uuid.nullable(),
  notes: Note,
};

type ExercisePrefShaped = z.infer<z.ZodObject<typeof exercisePrefShape>>;

/**
 * Rules inside one merge unit only (§4.4): the `g:pause` group agrees with itself, so a running progression has
 * no pause reason. (A paused one may lack a reason: pausing by hand before reasons existed.)
 */
function checkExercisePref(
  pref: ExercisePrefShaped,
  ctx: z.RefinementCtx<ExercisePrefShaped>,
): void {
  if (!pref.progressionPaused && pref.pausedReason !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['pausedReason'],
      message: 'A running progression has no pause reason',
    });
  }
}

const ExercisePrefFieldsBase = z.looseObject(exercisePrefShape);
export type ExercisePrefFields = z.infer<typeof ExercisePrefFieldsBase>;
export const ExercisePrefFields = ExercisePrefFieldsBase.superRefine(checkExercisePref);

export const ExercisePref = withEnvelope(exercisePrefShape).superRefine(checkExercisePref);
export type ExercisePref = z.infer<typeof ExercisePref>;

export const exercisePrefs = defineTable({
  name: 'exercisePrefs',
  version: 1,
  fields: ExercisePrefFields,
  record: ExercisePref,
  fieldNames: Object.keys(exercisePrefShape),
  writeGroups: { 'g:pause': ['progressionPaused', 'pausedReason'] },
  logicalKey: 'exerciseId',
  defaults: {
    restSec: null,
    increment: null,
    progressionPaused: false,
    pausedReason: null,
    barId: null,
    notes: '',
  },
});
