/**
 * Shared value types used by every synced table, the data catalogs and the domain math
 * (ARCHITECTURE §4.1 and §4.8).
 *
 * The coordinator wrote this file before wave 1 (task C0) so that B1 (tables), B1b (math) and B2 (catalogs)
 * build on one definition. B1 owns it afterwards (§2.2). Conventions for every schema in `core/schema`:
 *
 * - A schema and its inferred type share a name: `Nutrients` is both the Zod schema and the TypeScript type.
 * - Object schemas are loose (`z.looseObject`). Keys written by a newer client survive a round trip through
 *   this one (§4.1 "Forward compatibility"). A nested object is one merge unit (§4.4), so stripping an unknown
 *   key would silently delete it on the next write.
 * - A missing value is `null`, `[]` or `''`, never an absent key. `Nutrients` is the one exception: an absent
 *   key means "unknown".
 * - Schemas validate; they do not transform. Text is normalized with `normalizeText` when the user commits a
 *   field (blur or save), not on every keystroke, and not when a pulled record is parsed.
 * - An object schema with a cross-field check (`NutritionSnapshot`) also exports its plain shape and the check
 *   function. `.extend()` with new keys keeps the check, but `.pick()` and `.omit()` throw on refined objects.
 */
import { z } from './zod.ts';
import { CM_PER_IN, KG_PER_LB, ML_PER_US_FL_OZ, M_PER_MI } from '../units/index.ts';

// ----------------------------------------------------------------------------------------------------------
// Ids, days, timestamps, text
// ----------------------------------------------------------------------------------------------------------

const UUID_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

/** A lowercase UUIDv4, as `crypto.randomUUID()` returns. Ids are unique across all tables (§4.1). */
export const UUID_RE = new RegExp(`^${UUID_SOURCE}$`);
export const Uuid = z.string().regex(UUID_RE, 'Expected a lowercase UUIDv4');
export type Uuid = z.infer<typeof Uuid>;

/** Fixed ids of the singleton records (§4.1). */
export const SINGLETON_IDS = {
  settings: '00000000-0000-4000-8000-000000000001',
  targets: '00000000-0000-4000-8000-000000000002',
} as const;

/** Epoch milliseconds: a non-negative safe integer. Used for ordering within a day and for display. */
export const EpochMs = z.int().min(0);
export type EpochMs = z.infer<typeof EpochMs>;

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1900;
const MAX_YEAR = 2999;
const MS_PER_DAY = 86_400_000;

function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this one.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dayParts(value: string): [number, number, number] | null {
  const match = DAY_RE.exec(value);
  if (match === null) return null;
  const [, y = '', m = '', d = ''] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year, month)) return null;
  return [year, month, day];
}

/** True for a real calendar date `YYYY-MM-DD` in the years 1900–2999. */
export function isDay(value: string): boolean {
  return dayParts(value) !== null;
}

/**
 * A local calendar date `'YYYY-MM-DD'`, fixed when a record is created or moved (§4.1). It never changes
 * because the device changed time zone. Days sort correctly as plain strings.
 */
export const Day = z
  .string()
  .refine(isDay, 'Expected a calendar date YYYY-MM-DD (years 1900–2999)');
export type Day = z.infer<typeof Day>;

function dayNumber(day: Day): number {
  const parts = dayParts(day);
  if (parts === null) throw new RangeError(`Not a valid day: ${day}`);
  const [year, month, date] = parts;
  return Date.UTC(year, month - 1, date) / MS_PER_DAY;
}

function fromDayNumber(n: number): Day {
  const date = new Date(n * MS_PER_DAY);
  const year = date.getUTCFullYear();
  if (!(year >= MIN_YEAR && year <= MAX_YEAR)) {
    throw new RangeError(`Day out of range (years ${MIN_YEAR}–${MAX_YEAR})`);
  }
  return date.toISOString().slice(0, 10);
}

/** `day` moved by `n` calendar days (`n` may be negative). Pure calendar math: no time zones involved. */
export function addDays(day: Day, n: number): Day {
  if (!Number.isSafeInteger(n)) throw new RangeError(`n must be a safe integer, got ${n}`);
  return fromDayNumber(dayNumber(day) + n);
}

/** Calendar days from `from` to `to`: positive when `to` is later. */
export function diffDays(from: Day, to: Day): number {
  return dayNumber(to) - dayNumber(from);
}

/** Day of the week, 0 = Sunday … 6 = Saturday (the `settings.training.weekStart` convention). */
export function weekdayOf(day: Day): number {
  return new Date(dayNumber(day) * MS_PER_DAY).getUTCDay();
}

/** A day of the week as an integer, 0 = Sunday … 6 = Saturday (`weekdayOf`'s convention). */
export const Weekday = z.int().min(0).max(6);
export type Weekday = z.infer<typeof Weekday>;

/** A local wall-clock time `'HH:MM'`, 00:00–23:59, for example a diary section's start (§4.9). */
export const TIME_OF_DAY_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const TimeOfDay = z.string().regex(TIME_OF_DAY_RE, 'Expected a time HH:MM (00:00–23:59)');
export type TimeOfDay = z.infer<typeof TimeOfDay>;

/** A calendar month `'YYYY-MM'` in the years 1900–2999, for example `settings.profile.birthYearMonth`. */
export const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const YearMonth = z.string().refine((value) => {
  const match = YEAR_MONTH_RE.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  return year >= MIN_YEAR && year <= MAX_YEAR;
}, 'Expected a month YYYY-MM (years 1900–2999)');
export type YearMonth = z.infer<typeof YearMonth>;

/** Maximum length of a name (§4.1). */
export const NAME_MAX = 200;
/** Maximum length of a note (§4.1). */
export const NOTE_MAX = 2000;
/** A name or other short text; `''` when empty. */
export const Name = z.string().max(NAME_MAX);
/** A free-text note; `''` when empty. */
export const Note = z.string().max(NOTE_MAX);

/** NFC-normalizes and trims text. Apply it when the user commits a field, before the write (§4.1). */
export function normalizeText(text: string): string {
  return text.normalize('NFC').trim();
}

/**
 * Largest canonical JSON size of one record, envelope included (§4.1). The write path rejects bigger records
 * with a clear message, so the encrypted plaintext stays under the wire limit.
 */
export const MAX_RECORD_BYTES = 40_960;

/**
 * Hybrid logical clock `<ms: 13 digits>-<counter: 4 hex>-<nodeId: 16 hex>`, zero-padded and lowercase, so
 * string order is clock order (§4.3). The clock operations live in `core/sync/hlc.ts`.
 */
export const HLC_RE = /^\d{13}-[0-9a-f]{4}-[0-9a-f]{16}$/;
export const Hlc = z
  .string()
  .regex(HLC_RE, 'Expected an HLC like 1765000000000-0000-0123456789abcdef');
export type Hlc = z.infer<typeof Hlc>;

// ----------------------------------------------------------------------------------------------------------
// Units and measures
// ----------------------------------------------------------------------------------------------------------

export const MASS_UNITS = ['kg', 'lb'] as const;
export const MassUnit = z.enum(MASS_UNITS);
export type MassUnit = z.infer<typeof MassUnit>;

export const LENGTH_UNITS = ['cm', 'in'] as const;
export const LengthUnit = z.enum(LENGTH_UNITS);
export type LengthUnit = z.infer<typeof LengthUnit>;

export const VOLUME_UNITS = ['ml', 'floz'] as const;
export const VolumeUnit = z.enum(VOLUME_UNITS);
export type VolumeUnit = z.infer<typeof VolumeUnit>;

export const DISTANCE_UNITS = ['m', 'km', 'mi'] as const;
export const DistanceUnit = z.enum(DISTANCE_UNITS);
export type DistanceUnit = z.infer<typeof DistanceUnit>;

/** Body fat is the one measure in percent. */
export const PERCENT_UNITS = ['percent'] as const;

export const ENERGY_UNITS = ['kcal', 'kj'] as const;
export const EnergyUnit = z.enum(ENERGY_UNITS);
export type EnergyUnit = z.infer<typeof EnergyUnit>;

/** A quantity as the user typed it, so it displays back exactly (§4.1). Domain math converts it first. */
export type Measure<U extends string = string> = { value: number; unit: U };

/** Optional inclusive bounds on a measure's value. */
export interface MeasureBounds {
  min?: number;
  max?: number;
  /** Exclusive lower bound, for example `{ gt: 0 }` for a quantity that must be positive. */
  gt?: number;
}

/**
 * Builds the schema of a measure restricted to `units`, for example `measure(MASS_UNITS)` for a set weight
 * (negative means assistance) or `measure(VOLUME_UNITS, { min: 0 })` for water. The value is always finite.
 */
export function measure<const U extends readonly [string, ...string[]]>(
  units: U,
  bounds: MeasureBounds = {},
) {
  let value = z.number();
  if (bounds.min !== undefined) value = value.min(bounds.min);
  if (bounds.max !== undefined) value = value.max(bounds.max);
  if (bounds.gt !== undefined) value = value.gt(bounds.gt);
  return z.looseObject({ value, unit: z.enum(units) });
}

/** A mass in kilograms. */
export function toKg(m: Measure<MassUnit>): number {
  return m.unit === 'kg' ? m.value : m.value * KG_PER_LB;
}

/** A length in centimetres. */
export function toCm(m: Measure<LengthUnit>): number {
  return m.unit === 'cm' ? m.value : m.value * CM_PER_IN;
}

/** A volume in millilitres. */
export function toMl(m: Measure<VolumeUnit>): number {
  return m.unit === 'ml' ? m.value : m.value * ML_PER_US_FL_OZ;
}

/** A distance in metres. */
export function toMeters(m: Measure<DistanceUnit>): number {
  switch (m.unit) {
    case 'm':
      return m.value;
    case 'km':
      return m.value * 1000;
    case 'mi':
      return m.value * M_PER_MI;
  }
}

// ----------------------------------------------------------------------------------------------------------
// Nutrition
// ----------------------------------------------------------------------------------------------------------

/** The nutrients Castiron knows about. The suffix is the unit; energy is always stored in kcal (§4.8). */
export const NUTRIENT_KEYS = [
  'energyKcal',
  'proteinG',
  'carbsG',
  'fatG',
  'fiberG',
  'sugarsG',
  'addedSugarsG',
  'satFatG',
  'transFatG',
  'cholesterolMg',
  'sodiumMg',
  'potassiumMg',
  'calciumMg',
  'ironMg',
  'vitaminDMcg',
  'vitaminCMg',
  'alcoholG',
] as const;
export type NutrientKey = (typeof NUTRIENT_KEYS)[number];

export type NutrientUnit = 'kcal' | 'g' | 'mg' | 'mcg';

/** The unit of each known nutrient, as its key's suffix says. */
export const NUTRIENT_UNITS: Readonly<Record<NutrientKey, NutrientUnit>> = {
  energyKcal: 'kcal',
  proteinG: 'g',
  carbsG: 'g',
  fatG: 'g',
  fiberG: 'g',
  sugarsG: 'g',
  addedSugarsG: 'g',
  satFatG: 'g',
  transFatG: 'g',
  cholesterolMg: 'mg',
  sodiumMg: 'mg',
  potassiumMg: 'mg',
  calciumMg: 'mg',
  ironMg: 'mg',
  vitaminDMcg: 'mcg',
  vitaminCMg: 'mg',
  alcoholG: 'g',
};

/** Nutrient keys are camelCase identifiers, so keys from newer clients follow the same shape. */
export const NUTRIENT_KEY_RE = /^[a-z][A-Za-z0-9]{0,47}$/;

/** One nutrient key, known or from a newer client (for example in `settings.diary.microsShown`). */
export const NutrientName = z.string().regex(NUTRIENT_KEY_RE, 'Expected a nutrient key');

/**
 * Nutrient amounts, each finite and ≥ 0. An absent key means unknown and `0` means a known zero; unknown keys
 * (from newer clients) are kept (§4.8). With `noUncheckedIndexedAccess`, `n.proteinG` is `number | undefined`.
 */
export const Nutrients = z.record(z.string().regex(NUTRIENT_KEY_RE), z.number().min(0));
export type Nutrients = z.infer<typeof Nutrients>;

/** Where a logged food came from (§4.8). */
export const FOOD_SOURCES = ['usda', 'usdaBranded', 'off', 'custom', 'recipe', 'quick'] as const;
export const FoodSource = z.enum(FOOD_SOURCES);
export type FoodSource = z.infer<typeof FoodSource>;

/** The FoodKey prefix each source uses; quick add has no food key. */
export const FOOD_KEY_PREFIX = {
  usda: 'usda:',
  usdaBranded: 'upc:',
  off: 'off:',
  custom: 'custom:',
  recipe: 'recipe:',
  quick: null,
} as const satisfies Record<FoodSource, string | null>;

/**
 * A food's stable key (§4.8): `usda:<fdcId>` (generic catalog), `upc:<gtin14>` (USDA Branded shard),
 * `off:<code>` (the Open Food Facts product code, digits only), `custom:<uuid>`, `recipe:<uuid>`, and
 * `meal:<uuid>` (search and usage only: a logged meal becomes one entry per item, so no snapshot holds it).
 */
export const FOOD_KEY_RE = new RegExp(
  `^(?:usda:[1-9]\\d{0,9}|upc:\\d{14}|off:\\d{1,24}|(?:custom|recipe|meal):${UUID_SOURCE})$`,
);
export const FoodKey = z.string().regex(FOOD_KEY_RE, 'Expected a food key such as usda:171705');
export type FoodKey = z.infer<typeof FoodKey>;

/** The unit of a quantity as entered. */
export const SERVING_UNITS = ['g', 'oz', 'ml', 'floz', 'serving', 'portion'] as const;
export const ServingUnit = z.enum(SERVING_UNITS);
export type ServingUnit = z.infer<typeof ServingUnit>;

/** The unit of a food's reference amount. */
export const BASIS_UNITS = ['g', 'ml', 'serving'] as const;
export const BasisUnit = z.enum(BASIS_UNITS);
export type BasisUnit = z.infer<typeof BasisUnit>;

/** Longest portion label, such as "1 cup, chopped". */
export const PORTION_LABEL_MAX = 100;
/** Most portions a food or snapshot keeps (§4.8). */
export const PORTIONS_MAX = 20;

/** A named portion, `amount` in the food's basis unit (for example `{label: '1 cup', amount: 240}`). */
export const Portion = z.looseObject({
  label: z.string().min(1).max(PORTION_LABEL_MAX),
  amount: z.number().positive(),
});
export type Portion = z.infer<typeof Portion>;

/** The `per` field: the food's reference amount and the nutrients in it, for example 100 g. */
export const NutrientBasis = z.looseObject({
  amount: z.number().positive(),
  unit: BasisUnit,
  nutrients: Nutrients,
});
export type NutrientBasis = z.infer<typeof NutrientBasis>;

/**
 * The fields of a NutritionSnapshot: the copy a diary entry, recipe ingredient or saved-meal item keeps of what
 * was logged, so it can be shown and re-edited offline (§4.8). Spread it into a table's shape, or `.extend()`
 * `NutritionSnapshot`, which keeps the check.
 */
export const nutritionSnapshotShape = {
  /** null only for quick add. */
  foodKey: FoodKey.nullable(),
  source: FoodSource,
  name: Name,
  brand: Name.nullable(),
  /** The quantity as entered, in `unit`. */
  qty: z.number().positive(),
  unit: ServingUnit,
  /** The portion's label when `unit` is `portion` (for example "1 cup"), else null. */
  portionLabel: z.string().min(1).max(PORTION_LABEL_MAX).nullable(),
  /** The food's reference amount; null for quick add. */
  per: NutrientBasis.nullable(),
  /** `qty` converted into `per.unit`; null for quick add. */
  resolvedQty: z.number().positive().nullable(),
  /** Up to 20 portions in `per.unit`, copied so the entry can be re-edited offline. */
  portions: z.array(Portion).max(PORTIONS_MAX),
  /** This entry's nutrients: `per.nutrients × resolvedQty / per.amount`, or as typed for quick add. */
  totals: Nutrients,
};

const NutritionSnapshotBase = z.looseObject(nutritionSnapshotShape);
export type NutritionSnapshot = z.infer<typeof NutritionSnapshotBase>;

/**
 * Cross-field rules of a snapshot: the food key matches the source (quick add has none, and therefore no
 * reference amount, resolved quantity or portions), and `portionLabel` is set exactly when `unit` is
 * `portion`. Totals are not re-derived here; `core/nutrition` computes them.
 */
export function checkNutritionSnapshot(
  snapshot: NutritionSnapshot,
  ctx: z.RefinementCtx<NutritionSnapshot>,
): void {
  const issue = (path: string, message: string): void => {
    ctx.addIssue({ code: 'custom', path: [path], message });
  };
  const prefix = FOOD_KEY_PREFIX[snapshot.source];
  if (prefix === null) {
    if (snapshot.foodKey !== null) issue('foodKey', 'A quick-add entry has no food key');
    if (snapshot.per !== null) issue('per', 'A quick-add entry has no reference amount');
    if (snapshot.resolvedQty !== null)
      issue('resolvedQty', 'A quick-add entry has no resolved quantity');
    if (snapshot.portions.length > 0) issue('portions', 'A quick-add entry has no portions');
  } else {
    if (snapshot.foodKey === null || !snapshot.foodKey.startsWith(prefix)) {
      issue('foodKey', `A ${snapshot.source} entry needs a food key starting with "${prefix}"`);
    }
    if (snapshot.per === null) issue('per', `A ${snapshot.source} entry needs a reference amount`);
    if (snapshot.resolvedQty === null) {
      issue('resolvedQty', `A ${snapshot.source} entry needs a resolved quantity`);
    }
  }
  if ((snapshot.unit === 'portion') !== (snapshot.portionLabel !== null)) {
    issue('portionLabel', 'portionLabel is set exactly when unit is "portion"');
  }
}

export const NutritionSnapshot = NutritionSnapshotBase.superRefine(checkNutritionSnapshot);

/** A snapshot with its own id: a recipe ingredient or a saved-meal item (§4.9). Keeps the snapshot check. */
export const SnapshotItem = NutritionSnapshot.extend({ id: Uuid });
export type SnapshotItem = z.infer<typeof SnapshotItem>;

/** A GTIN-14 barcode: 14 digits (UPC-A, EAN-13 and EAN-8 are zero-padded by `core/nutrition` first). */
export const GTIN14_RE = /^\d{14}$/;
export const Gtin14 = z.string().regex(GTIN14_RE, 'Expected a 14-digit GTIN');
export type Gtin14 = z.infer<typeof Gtin14>;

/**
 * A day's nutrition targets (§4.9): what a check-in decides and what manual mode stores. Every value is
 * finite and ≥ 0; energy is in kcal and the rest in grams.
 */
export const DailyTargets = z.looseObject({
  energyKcal: z.number().min(0),
  proteinG: z.number().min(0),
  fatG: z.number().min(0),
  carbsG: z.number().min(0),
  fiberG: z.number().min(0),
});
export type DailyTargets = z.infer<typeof DailyTargets>;

// ----------------------------------------------------------------------------------------------------------
// Training
// ----------------------------------------------------------------------------------------------------------

/**
 * An exercise id (§4.8): `fx:<free-exercise-db id>`, `fx:cs-<slug>` (Castiron additions) or `custom:<uuid>`.
 * free-exercise-db ids are folder names such as `Barbell_Bench_Press_-_Medium_Grip` or `3_4_Sit-Up`.
 */
export const EXERCISE_ID_RE = new RegExp(
  `^(?:fx:[A-Za-z0-9][A-Za-z0-9_.,'()+-]{0,119}|custom:${UUID_SOURCE})$`,
);
export const ExerciseId = z
  .string()
  .regex(EXERCISE_ID_RE, 'Expected an exercise id such as fx:Deadlift');
export type ExerciseId = z.infer<typeof ExerciseId>;

/** The 17 muscles of free-exercise-db, in kebab-case (§4.8). */
export const MUSCLES = [
  'abdominals',
  'abductors',
  'adductors',
  'biceps',
  'calves',
  'chest',
  'forearms',
  'glutes',
  'hamstrings',
  'lats',
  'lower-back',
  'middle-back',
  'neck',
  'quadriceps',
  'shoulders',
  'traps',
  'triceps',
] as const;
export const Muscle = z.enum(MUSCLES);
export type Muscle = z.infer<typeof Muscle>;

export const EQUIPMENT = [
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith',
  'band',
  'bodyweight',
  'other',
] as const;
export const Equipment = z.enum(EQUIPMENT);
export type Equipment = z.infer<typeof Equipment>;

/**
 * How load is entered (§4.8): `barbell` (total including the bar; plate math applies), `dumbbell` (per hand),
 * `stack` (machine or cable stack), `plateLoaded` (plates on a machine, no bar), `bodyweight` (bodyweight ×
 * `bodyweightFraction` + added load; negative means assistance), `none` (no external load).
 */
export const LOAD_TYPES = [
  'barbell',
  'dumbbell',
  'stack',
  'plateLoaded',
  'bodyweight',
  'none',
] as const;
export const LoadType = z.enum(LOAD_TYPES);
export type LoadType = z.infer<typeof LoadType>;

export const TRACKING_MODES = ['weightReps', 'reps', 'time', 'distanceTime', 'weightTime'] as const;
export const TrackingMode = z.enum(TRACKING_MODES);
export type TrackingMode = z.infer<typeof TrackingMode>;

export const MOVEMENT_PATTERNS = [
  'squat',
  'hinge',
  'lunge',
  'horizontalPush',
  'verticalPush',
  'horizontalPull',
  'verticalPull',
  'isolationUpper',
  'isolationLower',
  'core',
  'carry',
  'conditioning',
  'mobility',
] as const;
export const MovementPattern = z.enum(MOVEMENT_PATTERNS);
export type MovementPattern = z.infer<typeof MovementPattern>;

export const REST_CLASSES = ['heavyCompound', 'compound', 'isolation', 'highRep'] as const;
export const RestClass = z.enum(REST_CLASSES);
export type RestClass = z.infer<typeof RestClass>;

/** Default rest per class in seconds (science.md §11): 3:00, 2:00, 1:30, 1:00. */
export const REST_DEFAULTS_SEC: Readonly<Record<RestClass, number>> = {
  heavyCompound: 180,
  compound: 120,
  isolation: 90,
  highRep: 60,
};

/** The lifts the Strength Score anchors on (science.md §9). */
export const ANCHORS = ['squat', 'bench', 'deadlift', 'ohp', 'pullup', 'row', 'curl'] as const;
export const Anchor = z.enum(ANCHORS);
export type Anchor = z.infer<typeof Anchor>;

/**
 * Fixed kit an exercise needs beyond its equipment: `rack` is a squat or power rack, stands or safety pins
 * (barbell lifts taken from a rack); `bench` is a flat or adjustable bench; `pullUpBar` is a bar to hang
 * from; `dipBars` are parallel bars.
 *
 * Stored as an enum array in `settings.gyms`, so adding a member is a breaking change for `settings` (older
 * clients can't validate a record that holds it): bump `v` and add an upcaster (§4.7). A new `APPARATUS`
 * member is also a catalog `format` bump (B2b).
 */
export const APPARATUS = ['rack', 'bench', 'pullUpBar', 'dipBars'] as const;
export const Apparatus = z.enum(APPARATUS);
export type Apparatus = z.infer<typeof Apparatus>;

/**
 * Equipment items a gym profile can tick: every `EQUIPMENT` member except `bodyweight`, in `EQUIPMENT` order
 * (bodyweight is always available, so a gym never lists it).
 *
 * Stored as an enum array in `settings.gyms`, so adding a member is a breaking change for `settings` (older
 * clients can't validate a record that holds it): bump `v` and add an upcaster (§4.7). Adding an `EQUIPMENT`
 * member already needs a `customExercises` bump.
 */
export const GYM_EQUIPMENT = [
  'barbell',
  'ezBar',
  'dumbbell',
  'kettlebell',
  'cable',
  'machine',
  'smith',
  'band',
  'other',
] as const;
export const GymEquipment = z.enum(GYM_EQUIPMENT);
export type GymEquipment = z.infer<typeof GymEquipment>;
