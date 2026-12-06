/** `targets`: the singleton holding the user's nutrition-target settings (ARCHITECTURE §4.9, TG-1–TG-6). */
import { z } from '../zod.ts';
import { DailyTargets, MASS_UNITS, SINGLETON_IDS, Weekday, measure } from '../common.ts';
import { checkSingletonId, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

export const TARGET_MODES = ['adaptive', 'static', 'manual', 'off'] as const;
export const TargetMode = z.enum(TARGET_MODES);
export type TargetMode = z.infer<typeof TargetMode>;

export const GOALS = ['lose', 'maintain', 'gain', 'track'] as const;
export const Goal = z.enum(GOALS);
export type Goal = z.infer<typeof Goal>;

/** Macro presets (science.md §4). Presets change only the fat/carb split. */
export const MACRO_PRESETS = ['balanced', 'highProtein', 'lowCarb', 'keto', 'custom'] as const;
export const MacroPreset = z.enum(MACRO_PRESETS);
export type MacroPreset = z.infer<typeof MacroPreset>;

/** How static mode treats exercise (TG-4). */
export const STATIC_EXERCISE_MODES = ['palIncludesExercise', 'addBack50'] as const;
export const StaticExerciseMode = z.enum(STATIC_EXERCISE_MODES);
export type StaticExerciseMode = z.infer<typeof StaticExerciseMode>;

/** Largest weekly rate offered, in percent of body weight (science.md §3 hard cap). */
export const RATE_PCT_PER_WEEK_MAX = 1;

/**
 * The custom macro split, in the order of calculation (science.md §4): protein in g per kg of protein basis, then
 * fat as a percentage of energy; carbs are the remainder. The protein basis is lean mass (lean-mass mode with a
 * known body fat) or the reference weight (body weight, or the BMI-25 reference weight at BMI 30 and above); see
 * `macroTargets` in core/nutrition/macros. The bounds match `CUSTOM_MACRO_LIMITS` in
 * `nutrition/macros.ts` (protein 0.8–4 g/kg, fat 20–80 %), so every stored split is one `macroTargets` accepts.
 */
export const CustomMacros = z.looseObject({
  proteinGPerKg: z.number().min(0.8).max(4),
  fatPct: z.number().min(20).max(80),
});
export type CustomMacros = z.infer<typeof CustomMacros>;

export const MacroSettings = z
  .looseObject({
    preset: MacroPreset,
    /** The custom split; kept when another preset is chosen, so switching back restores it. */
    custom: CustomMacros.nullable(),
    /** Base protein on lean mass when body fat is known (science.md §4). */
    leanMassMode: z.boolean(),
  })
  .superRefine((macros, ctx) => {
    if (macros.preset === 'custom' && macros.custom === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['custom'],
        message: 'The custom preset needs a split',
      });
    }
  });
export type MacroSettings = z.infer<typeof MacroSettings>;

export const targetsShape = {
  mode: TargetMode,
  goal: Goal,
  /** The goal rate in percent of body weight per week, as a magnitude; `goal` gives the direction. */
  ratePctPerWeek: z.number().min(0).max(RATE_PCT_PER_WEEK_MAX),
  goalWeight: measure(MASS_UNITS, { gt: 0 }).nullable(),
  macros: MacroSettings,
  staticExercise: StaticExerciseMode,
  /**
   * The user's own targets for manual mode, or null. `mode: 'manual'` with `manual: null` is valid: manual targets
   * not entered yet, so readers show the entry form. `mode` and `manual` are separate merge units, so no rule
   * ties them together.
   */
  manual: DailyTargets.nullable(),
  /** Day of the weekly check-in, 0 = Sunday. */
  checkInWeekday: Weekday,
  /** Move `pct` percent of weekly energy to training days, keeping the weekly total (TG-6). */
  trainingDayShift: z.looseObject({ enabled: z.boolean(), pct: z.number().min(0).max(50) }),
  /** Daily water target in ml, or null for none. */
  waterMl: z.number().positive().nullable(),
  /** The user acknowledged a target below the safety floor (TG-5). */
  belowFloorAck: z.boolean(),
};

export const TargetsFields = z.looseObject(targetsShape);
export type TargetsFields = z.infer<typeof TargetsFields>;

export const Targets = withEnvelope(targetsShape).superRefine(
  checkSingletonId(SINGLETON_IDS.targets),
);
export type Targets = z.infer<typeof Targets>;

/** The targets a new install starts with; onboarding fills in the rest. */
export const TARGETS_DEFAULTS = {
  mode: 'adaptive',
  goal: 'maintain',
  ratePctPerWeek: 0.5,
  goalWeight: null,
  macros: { preset: 'balanced', custom: null, leanMassMode: false },
  staticExercise: 'palIncludesExercise',
  manual: null,
  checkInWeekday: 1,
  trainingDayShift: { enabled: false, pct: 10 },
  waterMl: null,
  belowFloorAck: false,
} as const satisfies TargetsFields;

export const targets = defineTable({
  name: 'targets',
  version: 1,
  fields: TargetsFields,
  record: Targets,
  fieldNames: Object.keys(targetsShape),
  writeGroups: {},
  logicalKey: null,
  defaults: TARGETS_DEFAULTS,
});
