/** `settings`: the singleton holding the user's preferences (ARCHITECTURE §4.9 Targets and body). */
import { z } from '../zod.ts';
import {
  ENERGY_UNITS,
  EpochMs,
  LENGTH_UNITS,
  MASS_UNITS,
  MassUnit,
  Name,
  NutrientName,
  REST_DEFAULTS_SEC,
  SINGLETON_IDS,
  TimeOfDay,
  Uuid,
  VOLUME_UNITS,
  YearMonth,
  measure,
} from '../common.ts';
import { checkSingletonId, checkUnique, defineTable } from '../define.ts';
import { withEnvelope } from '../envelope.ts';

/** Most diary sections (meals) a user can define. */
export const DIARY_SECTIONS_MAX = 12;
/** Most micronutrients pinned in the diary drawer. */
export const MICROS_SHOWN_MAX = 40;
/** Most water presets. */
export const WATER_PRESETS_MAX = 8;
/** Most bars in the equipment profile. */
export const BARS_MAX = 20;
/** Most plate sizes in the equipment profile. */
export const PLATES_MAX = 30;
/** Most dumbbell sizes in the equipment profile. */
export const DUMBBELLS_MAX = 100;
/** Longest rest default, in seconds. */
export const REST_SEC_MAX = 3600;
/** Most entries in `freshnessResets`: room for every muscle, present and future. */
export const FRESHNESS_RESETS_MAX = 64;
/** A muscle slug as a `freshnessResets` key: lowercase words joined by `-`, such as `lower-back`. */
export const MUSCLE_SLUG_RE = /^[a-z][a-z-]{0,31}$/;

export const EQUATION_SEXES = ['female', 'male', 'neither'] as const;
export const EquationSex = z.enum(EQUATION_SEXES);
export type EquationSex = z.infer<typeof EquationSex>;

export const LIFE_STAGES = [
  'none',
  'pregnancyT1',
  'pregnancyT2',
  'pregnancyT3',
  'lactation0to6',
  'lactation7to12',
] as const;
export const LifeStage = z.enum(LIFE_STAGES);
export type LifeStage = z.infer<typeof LifeStage>;

export const Profile = z.looseObject({
  /** Which BMR equation to use; null until onboarding asks. */
  equationSex: EquationSex.nullable(),
  birthYearMonth: YearMonth.nullable(),
  heightCm: z.number().min(50).max(275).nullable(),
  /** Physical activity level, a BMR multiplier. */
  activityPal: z.number().min(1).max(2.5).nullable(),
  lifeStage: LifeStage,
});
export type Profile = z.infer<typeof Profile>;

export const UnitPrefs = z.looseObject({
  mass: z.enum(MASS_UNITS),
  length: z.enum(LENGTH_UNITS),
  volume: z.enum(VOLUME_UNITS),
  energy: z.enum(ENERGY_UNITS),
});
export type UnitPrefs = z.infer<typeof UnitPrefs>;

export const DiarySection = z.looseObject({
  id: Uuid,
  name: Name.min(1),
  startsAt: TimeOfDay,
});
export type DiarySection = z.infer<typeof DiarySection>;

export const DiaryPrefs = z
  .looseObject({
    mode: z.enum(['sections', 'timeline']),
    sections: z.array(DiarySection).min(1).max(DIARY_SECTIONS_MAX),
    showRemaining: z.boolean(),
    microsShown: z.array(NutrientName).max(MICROS_SHOWN_MAX),
    waterPresets: z.array(measure(VOLUME_UNITS, { gt: 0 })).max(WATER_PRESETS_MAX),
  })
  .superRefine((diary, ctx) => {
    checkUnique(diary.sections, (s) => s.id, ctx, ['sections'], 'section id');
    checkUnique(diary.microsShown, (key) => key, ctx, ['microsShown'], 'nutrient');
  });
export type DiaryPrefs = z.infer<typeof DiaryPrefs>;

export const TrainingPrefs = z.looseObject({
  effort: z.enum(['rir', 'rpe', 'off']),
  autoStartRest: z.boolean(),
  wakeLock: z.boolean(),
  haptics: z.boolean(),
  sound: z.boolean(),
  /** First day of the week: 0 = Sunday, 1 = Monday. */
  weekStart: z.union([z.literal(0), z.literal(1)]),
  /** Ask for a quick readiness check before a workout (PRD TR-10). Off by default. */
  readinessPrompt: z.boolean(),
});
export type TrainingPrefs = z.infer<typeof TrainingPrefs>;

const restSec = z.int().min(0).max(REST_SEC_MAX);
export const RestDefaults = z.looseObject({
  heavyCompound: restSec,
  compound: restSec,
  isolation: restSec,
  highRep: restSec,
});
export type RestDefaults = z.infer<typeof RestDefaults>;

export const Bar = z.looseObject({
  id: Uuid,
  name: Name.min(1),
  weight: measure(MASS_UNITS, { min: 0 }),
});
export type Bar = z.infer<typeof Bar>;

export const PlateStock = z.looseObject({
  weight: measure(MASS_UNITS, { gt: 0 }),
  /** Pairs owned. */
  pairs: z.int().min(0).max(50),
});
export type PlateStock = z.infer<typeof PlateStock>;

export const EquipmentProfile = z
  .looseObject({
    bars: z.array(Bar).max(BARS_MAX),
    plates: z.array(PlateStock).max(PLATES_MAX),
    /** Weight of one collar, or null when collars aren't counted. */
    collars: measure(MASS_UNITS, { min: 0 }).nullable(),
    dumbbells: z.array(measure(MASS_UNITS, { gt: 0 })).max(DUMBBELLS_MAX),
  })
  .superRefine((equipment, ctx) => {
    checkUnique(equipment.bars, (b) => b.id, ctx, ['bars'], 'bar id');
  });
export type EquipmentProfile = z.infer<typeof EquipmentProfile>;

export const settingsShape = {
  profile: Profile,
  units: UnitPrefs,
  diary: DiaryPrefs,
  training: TrainingPrefs,
  /** Rest per rest class, in seconds. */
  restDefaults: RestDefaults,
  equipment: EquipmentProfile,
  /** Hide numbers that can feel judgmental (weight, calories) where possible. */
  wellbeing: z.looseObject({ numbersLight: z.boolean() }),
  /** Whether barcode and name lookups may ask Open Food Facts. */
  privacy: z.looseObject({ offLookups: z.enum(['ask', 'allow', 'deny']) }),
  onboardingCompletedAt: EpochMs.nullable(),
  recoveryKitCheckedAt: EpochMs.nullable(),
  /**
   * When the user last reset a muscle to 100% freshness (PRD PR-3, science §11): muscle slug → epoch ms. Muscles
   * never reset are absent. A top-level field, so it is its own merge unit. Keys are checked by pattern, not
   * against `MUSCLES`, so a muscle added later parses on older clients: adding a `MUSCLES` member needs a `v` bump
   * on `customExercises` (whose muscle lists are enums), not on `settings`. At most
   * {@link FRESHNESS_RESETS_MAX} entries.
   */
  freshnessResets: z
    .record(z.string().regex(MUSCLE_SLUG_RE), EpochMs)
    .refine((resets) => Object.keys(resets).length <= FRESHNESS_RESETS_MAX, {
      error: `At most ${String(FRESHNESS_RESETS_MAX)} freshness resets`,
    }),
};

export const SettingsFields = z.looseObject(settingsShape);
export type SettingsFields = z.infer<typeof SettingsFields>;

export const Settings = withEnvelope(settingsShape).superRefine(
  checkSingletonId(SINGLETON_IDS.settings),
);
export type Settings = z.infer<typeof Settings>;

/** Fixed ids of the default diary sections, so two fresh installs converge on the same sections. */
export const DEFAULT_SECTION_IDS = {
  breakfast: '00000000-0000-4000-8000-000000000101',
  lunch: '00000000-0000-4000-8000-000000000102',
  dinner: '00000000-0000-4000-8000-000000000103',
  snacks: '00000000-0000-4000-8000-000000000104',
} as const;

/** Fixed id of the default barbell. */
export const DEFAULT_BAR_ID = '00000000-0000-4000-8000-000000000201';

const kg = (value: number): { value: number; unit: MassUnit } => ({ value, unit: 'kg' });

/** The settings a new install starts with (metric; onboarding offers imperial). */
export const SETTINGS_DEFAULTS = {
  profile: {
    equationSex: null,
    birthYearMonth: null,
    heightCm: null,
    activityPal: null,
    lifeStage: 'none',
  },
  units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' },
  diary: {
    mode: 'sections',
    sections: [
      { id: DEFAULT_SECTION_IDS.breakfast, name: 'Breakfast', startsAt: '05:00' },
      { id: DEFAULT_SECTION_IDS.lunch, name: 'Lunch', startsAt: '11:00' },
      { id: DEFAULT_SECTION_IDS.dinner, name: 'Dinner', startsAt: '16:00' },
      { id: DEFAULT_SECTION_IDS.snacks, name: 'Snacks', startsAt: '20:00' },
    ],
    showRemaining: true,
    microsShown: [
      'fiberG',
      'sugarsG',
      'addedSugarsG',
      'sodiumMg',
      'satFatG',
      'cholesterolMg',
      'potassiumMg',
      'calciumMg',
      'ironMg',
      'vitaminCMg',
      'vitaminDMcg',
    ],
    waterPresets: [{ value: 250, unit: 'ml' }],
  },
  training: {
    effort: 'rir',
    autoStartRest: true,
    wakeLock: true,
    haptics: true,
    sound: false,
    weekStart: 1,
    readinessPrompt: false,
  },
  restDefaults: { ...REST_DEFAULTS_SEC },
  equipment: {
    bars: [{ id: DEFAULT_BAR_ID, name: 'Barbell', weight: kg(20) }],
    plates: [
      { weight: kg(25), pairs: 4 },
      { weight: kg(20), pairs: 2 },
      { weight: kg(15), pairs: 2 },
      { weight: kg(10), pairs: 2 },
      { weight: kg(5), pairs: 2 },
      { weight: kg(2.5), pairs: 2 },
      { weight: kg(1.25), pairs: 2 },
    ],
    collars: null,
    dumbbells: [],
  },
  wellbeing: { numbersLight: false },
  privacy: { offLookups: 'ask' },
  onboardingCompletedAt: null,
  recoveryKitCheckedAt: null,
  freshnessResets: {},
} as const satisfies SettingsFields;

export const settings = defineTable({
  name: 'settings',
  version: 1,
  fields: SettingsFields,
  record: Settings,
  fieldNames: Object.keys(settingsShape),
  writeGroups: {},
  logicalKey: null,
  defaults: SETTINGS_DEFAULTS,
});
