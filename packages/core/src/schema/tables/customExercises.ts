/**
 * `customExercises`: an exercise the user added to the library (ARCHITECTURE §4.9 Training). Custom exercises
 * are not scored in the v1 Strength Score. Their ids in other tables are `custom:<record id>`.
 */
import { z } from '../zod.ts';
import {
  Equipment,
  LoadType,
  MASS_UNITS,
  MUSCLES,
  Muscle,
  Name,
  RestClass,
  TrackingMode,
  measure,
} from '../common.ts';
import { checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** Most aliases (alternative search names) per custom exercise. */
export const ALIASES_MAX = 20;

export const MuscleTargets = z
  .looseObject({
    primary: z.array(Muscle).max(MUSCLES.length),
    secondary: z.array(Muscle).max(MUSCLES.length),
  })
  .superRefine((muscles, ctx) => {
    checkUnique(muscles.primary, (m) => m, ctx, ['primary'], 'muscle');
    checkUnique(muscles.secondary, (m) => m, ctx, ['secondary'], 'muscle');
    muscles.secondary.forEach((muscle, index) => {
      if (muscles.primary.includes(muscle)) {
        ctx.addIssue({
          code: 'custom',
          path: ['secondary', index],
          message: 'A muscle is either primary or secondary',
        });
      }
    });
  });
export type MuscleTargets = z.infer<typeof MuscleTargets>;

export const customExerciseShape = {
  name: Name.min(1),
  aliases: z.array(Name.min(1)).max(ALIASES_MAX),
  equipment: Equipment,
  loadType: LoadType,
  trackingMode: TrackingMode,
  muscles: MuscleTargets,
  /** Trained one side at a time. */
  unilateral: z.boolean(),
  /** Default load step, or null. */
  increment: measure(MASS_UNITS, { gt: 0 }).nullable(),
  /** Share of bodyweight moved, for `bodyweight` load type (0–1). */
  bodyweightFraction: z.number().min(0).max(1),
  restClass: RestClass,
  archived: z.boolean(),
};

export const CustomExerciseFields = z.looseObject(customExerciseShape);
export type CustomExerciseFields = z.infer<typeof CustomExerciseFields>;

export const CustomExercise = withEnvelope(customExerciseShape);
export type CustomExercise = z.infer<typeof CustomExercise>;

export const customExercises = defineTable({
  name: 'customExercises',
  version: 1,
  fields: CustomExerciseFields,
  record: CustomExercise,
  fieldNames: Object.keys(customExerciseShape),
  writeGroups: {},
  logicalKey: null,
  defaults: {
    aliases: [],
    unilateral: false,
    increment: null,
    bodyweightFraction: 0,
    archived: false,
  },
});
