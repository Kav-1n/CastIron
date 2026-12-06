/**
 * fast-check arbitraries for the synced data model: valid field sets and records for every table (§4.9), HLCs,
 * node ids and the like. B1's property tests use them, and so do the write path (B4a) and the sync engine (B4b).
 *
 * Test support only: exported as `@castiron/core/testing`, excluded from coverage, and never imported by
 * production code (an ESLint rule enforces this).
 */
import fc from 'fast-check';
import {
  addDays,
  APPARATUS,
  BASIS_UNITS,
  DISTANCE_UNITS,
  ENERGY_UNITS,
  EQUIPMENT,
  FOOD_SOURCES,
  GYM_EQUIPMENT,
  LENGTH_UNITS,
  LOAD_TYPES,
  MASS_UNITS,
  maxFieldHlc,
  MUSCLES,
  NUTRIENT_KEYS,
  REST_CLASSES,
  SERVING_UNITS,
  SINGLETON_TABLES,
  TABLE_NAMES,
  TABLES,
  TRACKING_MODES,
  unitsOf,
  VOLUME_UNITS,
  type FoodSource,
  type TableFields,
  type TableName,
  type TableRecord,
} from '../schema/index.ts';
import { BODY_METRIC_KIND_UNITS, BODY_METRIC_KINDS } from '../schema/tables/bodyMetrics.ts';
import { CHECK_IN_KINDS, TDEE_SOURCES } from '../schema/tables/checkIns.ts';
import { PAUSED_REASONS } from '../schema/tables/exercisePrefs.ts';
import { PROGRAM_TEMPLATES } from '../schema/tables/programs.ts';
import { PROGRESSION_RULES } from '../schema/tables/routines.ts';
import { EQUATION_SEXES, GYM_NAME_MAX, GYMS_MAX, LIFE_STAGES } from '../schema/tables/settings.ts';
import { SET_KINDS } from '../schema/tables/slots.ts';
import {
  GOALS,
  MACRO_PRESETS,
  STATIC_EXERCISE_MODES,
  TARGET_MODES,
} from '../schema/tables/targets.ts';
import { WORKOUT_STATUSES } from '../schema/tables/workouts.ts';
import { HLC_MAX_MS } from '../sync/hlc.ts';

type Json = Record<string, unknown>;

// ------------------------------------------------------------------------------------------------------------
// Scalars
// ------------------------------------------------------------------------------------------------------------

/** A lowercase UUIDv4. */
export const uuidArb: fc.Arbitrary<string> = fc.uuid({ version: 4 });

/** A device node id: 16 lowercase hex digits. */
export const nodeIdArb: fc.Arbitrary<string> = fc.stringMatching(/^[0-9a-f]{16}$/);

/** A calendar day between 1900 and 2099. */
export const dayArb: fc.Arbitrary<string> = fc
  .integer({ min: -36_500, max: 36_500 })
  .map((n) => addDays('2000-01-01', n));

/** Epoch milliseconds up to the year 2100. */
export const epochMsArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 4_102_444_800_000 });

/**
 * Any well-formed HLC with `ms` below {@link HLC_MAX_MS}, so `succ` and `tick` always have headroom (A1v #4.2):
 * even `(HLC_MAX_MS - 1, ffff)` can still advance once, into `HLC_MAX_MS`.
 */
export const hlcArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 0, max: HLC_MAX_MS - 1 }),
    fc.integer({ min: 0, max: 0xffff }),
    nodeIdArb,
  )
  .map(([ms, counter, nodeId]) => formatHlcParts(ms, counter, nodeId));

const NODE_POOL = ['0000000000000001', '00000000000000aa', 'ffffffffffffffff'] as const;

/** HLCs from a small pool (a few ms, counters and three node ids), so equal HLCs and near-ties are common. */
export const nearHlcArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 1_765_000_000_000, max: 1_765_000_000_003 }),
    fc.integer({ min: 0, max: 2 }),
    fc.constantFrom(...NODE_POOL),
  )
  .map(([ms, counter, nodeId]) => formatHlcParts(ms, counter, nodeId));

function formatHlcParts(ms: number, counter: number, nodeId: string): string {
  return `${String(ms).padStart(13, '0')}-${counter.toString(16).padStart(4, '0')}-${nodeId}`;
}

const nameArb = (min = 0): fc.Arbitrary<string> =>
  fc.oneof(
    fc.string({ minLength: Math.max(min, 0), maxLength: 24 }),
    fc.string({ unit: 'grapheme', minLength: Math.max(min, 1), maxLength: 8 }),
  );
const noteArb: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  fc.string({ maxLength: 60 }),
  fc.string({ unit: 'grapheme', maxLength: 12 }),
);

const nonNeg = (max = 100_000): fc.Arbitrary<number> =>
  fc.double({ min: 0, max, noNaN: true, noDefaultInfinity: true });
const positive = (max = 100_000): fc.Arbitrary<number> =>
  fc.double({ min: Number.MIN_VALUE, max, noNaN: true, noDefaultInfinity: true });
const intIn = (min: number, max: number): fc.Arbitrary<number> => fc.integer({ min, max });
const nullable = <T>(arb: fc.Arbitrary<T>): fc.Arbitrary<T | null> =>
  fc.option(arb, { nil: null, freq: 3 });

function measureArb<U extends string>(
  units: readonly U[],
  value: fc.Arbitrary<number>,
): fc.Arbitrary<{ value: number; unit: U }> {
  return fc.record({ value, unit: fc.constantFrom(...units) });
}

const timeOfDayArb = fc
  .tuple(intIn(0, 23), intIn(0, 59))
  .map(([h, m]) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
const yearMonthArb = fc
  .tuple(intIn(1900, 2999), intIn(1, 12))
  .map(([y, m]) => `${String(y)}-${String(m).padStart(2, '0')}`);
const gtinArb = fc.stringMatching(/^\d{14}$/);
const exerciseIdArb = fc.oneof(
  fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9_.,'()+-]{0,30}$/).map((s) => `fx:${s}`),
  uuidArb.map((id) => `custom:${id}`),
);

/** A nutrient key: mostly known ones, sometimes one from a "newer client". */
const nutrientKeyArb = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(...NUTRIENT_KEYS) },
  { weight: 1, arbitrary: fc.stringMatching(/^[a-z][A-Za-z0-9]{0,10}$/) },
);
const nutrientsArb = fc.dictionary(nutrientKeyArb, nonNeg(10_000), {
  maxKeys: 5,
  noNullPrototype: true,
});
const portionArb = fc.record({
  label: fc.string({ minLength: 1, maxLength: 20 }),
  amount: positive(1000),
});

// ------------------------------------------------------------------------------------------------------------
// Nutrition
// ------------------------------------------------------------------------------------------------------------

function foodKeyArb(source: FoodSource): fc.Arbitrary<string | null> {
  switch (source) {
    case 'usda':
      return intIn(1, 9_999_999_999).map((n) => `usda:${String(n)}`);
    case 'usdaBranded':
      return gtinArb.map((g) => `upc:${g}`);
    case 'off':
      return fc.stringMatching(/^\d{1,24}$/).map((c) => `off:${c}`);
    case 'custom':
    case 'recipe':
      return uuidArb.map((id) => `${source}:${id}`);
    case 'quick':
      return fc.constant(null);
  }
}

/** The fields of a valid NutritionSnapshot (§4.8). */
export const snapshotArb: fc.Arbitrary<Json> = fc
  .tuple(fc.constantFrom(...FOOD_SOURCES), fc.constantFrom(...SERVING_UNITS))
  .chain(([source, unit]) => {
    const quick = source === 'quick';
    return fc.record({
      foodKey: foodKeyArb(source),
      source: fc.constant(source),
      name: nameArb(),
      brand: nullable(nameArb()),
      qty: positive(5000),
      unit: fc.constant(unit),
      portionLabel:
        unit === 'portion' ? fc.string({ minLength: 1, maxLength: 20 }) : fc.constant(null),
      per: quick
        ? fc.constant(null)
        : fc.record({
            amount: positive(1000),
            unit: fc.constantFrom(...BASIS_UNITS),
            nutrients: nutrientsArb,
          }),
      resolvedQty: quick ? fc.constant(null) : positive(5000),
      portions: quick ? fc.constant([]) : fc.array(portionArb, { maxLength: 3 }),
      totals: nutrientsArb,
    });
  });

const snapshotItemsArb = (maxLength: number): fc.Arbitrary<Json[]> =>
  fc
    .uniqueArray(uuidArb, { maxLength })
    .chain((ids) =>
      fc.tuple(...ids.map((id) => snapshotArb.map((snapshot) => ({ ...snapshot, id })))),
    )
    .map((items) => [...items]);

const diaryEntryArb: fc.Arbitrary<Json> = fc
  .tuple(
    snapshotArb,
    fc.record({
      day: dayArb,
      loggedAt: epochMsArb,
      sectionId: nullable(uuidArb),
      group: nullable(fc.record({ id: uuidArb, label: nameArb() })),
      note: noteArb,
      flags: fc.record({ checkLabel: fc.boolean(), estimated: fc.boolean() }),
    }),
  )
  .map(([snapshot, rest]) => ({ ...snapshot, ...rest }));

const customFoodArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  brand: nullable(nameArb()),
  barcode: nullable(gtinArb),
  per: fc.record({
    amount: fc.constant(100),
    unit: fc.constantFrom('g', 'ml'),
    nutrients: nutrientsArb,
  }),
  // A density on either basis, including the cap (5) and values just above 0.
  gPerMl: nullable(
    fc.oneof(fc.constantFrom(0.91, 1, 1.03, 5), fc.double({ min: 1e-6, max: 5, noNaN: true })),
  ),
  portions: fc.uniqueArray(portionArb, { maxLength: 4, selector: (p) => p.label }),
  category: nameArb(),
  notes: noteArb,
  archived: fc.boolean(),
});

const recipeArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  servings: positive(100),
  cookedWeightG: nullable(positive(10_000)),
  ingredients: snapshotItemsArb(3),
  notes: noteArb,
  archived: fc.boolean(),
});

const savedMealArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  items: snapshotItemsArb(3),
  sectionHint: nullable(uuidArb),
  archived: fc.boolean(),
});

const waterLogArb: fc.Arbitrary<Json> = fc.record({
  day: dayArb,
  loggedAt: epochMsArb,
  amount: measureArb(VOLUME_UNITS, positive(5000)),
});

const dayStatusArb: fc.Arbitrary<Json> = fc.record({
  day: dayArb,
  complete: nullable(fc.boolean()),
  note: noteArb,
});

// ------------------------------------------------------------------------------------------------------------
// Targets and body
// ------------------------------------------------------------------------------------------------------------

/** A kind with a measure in one of its units (the `g:metric` pairing). */
const bodyKindMeasureArb = fc
  .constantFrom(...BODY_METRIC_KINDS)
  .chain((kind) =>
    measureArb(BODY_METRIC_KIND_UNITS[kind], positive(kind === 'bodyFat' ? 100 : 500)).map(
      (measure) => ({ kind, measure }),
    ),
  );

const bodyMetricArb: fc.Arbitrary<Json> = fc
  .record({
    metric: bodyKindMeasureArb,
    day: dayArb,
    loggedAt: epochMsArb,
    note: noteArb,
    excludeFromTrend: fc.boolean(),
  })
  .map(({ metric, ...rest }) => ({ ...metric, ...rest }));

const dailyTargetsArb = fc.record({
  energyKcal: nonNeg(10_000),
  proteinG: nonNeg(500),
  fatG: nonNeg(500),
  carbsG: nonNeg(1000),
  fiberG: nonNeg(200),
});

const checkInArb: fc.Arbitrary<Json> = fc.record({
  effectiveFrom: dayArb,
  kind: fc.constantFrom(...CHECK_IN_KINDS),
  goal: fc.constantFrom(...GOALS),
  targets: dailyTargetsArb,
  tdee: nullable(
    fc.record({
      estimateKcal: nonNeg(10_000),
      sdKcal: nonNeg(2000),
      source: fc.constantFrom(...TDEE_SOURCES),
    }),
  ),
  inputs: fc.record({ ruleVersion: intIn(1, 10) }),
  note: noteArb,
});

const customMacrosArb = fc.record({
  proteinGPerKg: fc.double({ min: 0.8, max: 4, noNaN: true }),
  fatPct: fc.double({ min: 20, max: 80, noNaN: true }),
});

const targetsArb: fc.Arbitrary<Json> = fc.record({
  mode: fc.constantFrom(...TARGET_MODES),
  goal: fc.constantFrom(...GOALS),
  ratePctPerWeek: fc.double({ min: 0, max: 1, noNaN: true }),
  goalWeight: nullable(measureArb(MASS_UNITS, positive(400))),
  macros: fc.constantFrom(...MACRO_PRESETS).chain((preset) =>
    fc.record({
      preset: fc.constant(preset),
      custom: preset === 'custom' ? customMacrosArb : nullable(customMacrosArb),
      leanMassMode: fc.boolean(),
    }),
  ),
  staticExercise: fc.constantFrom(...STATIC_EXERCISE_MODES),
  manual: nullable(dailyTargetsArb),
  checkInWeekday: intIn(0, 6),
  trainingDayShift: fc.record({
    enabled: fc.boolean(),
    pct: fc.double({ min: 0, max: 50, noNaN: true }),
  }),
  waterMl: nullable(positive(10_000)),
  belowFloorAck: fc.boolean(),
});

const massArb = (value: fc.Arbitrary<number>) => measureArb(MASS_UNITS, value);

const gymNameArb: fc.Arbitrary<string> = fc.oneof(
  fc.string({ minLength: 1, maxLength: GYM_NAME_MAX }),
  fc
    .string({ unit: 'grapheme', minLength: 1, maxLength: 6 })
    .filter((value) => value.length >= 1 && value.length <= GYM_NAME_MAX),
);

const gymProfileArb = fc.record({
  id: uuidArb,
  name: gymNameArb,
  equipment: fc.shuffledSubarray([...GYM_EQUIPMENT]),
  apparatus: fc.shuffledSubarray([...APPARATUS]),
});

const gymsArb = fc
  .uniqueArray(gymProfileArb, { minLength: 1, maxLength: GYMS_MAX, selector: (g) => g.id })
  .chain((list) =>
    fc.constantFrom(...list.map((g) => g.id)).map((activeId) => ({ activeId, list })),
  );

const settingsArb: fc.Arbitrary<Json> = fc.record({
  profile: fc.record({
    equationSex: nullable(fc.constantFrom(...EQUATION_SEXES)),
    birthYearMonth: nullable(yearMonthArb),
    heightCm: nullable(fc.double({ min: 50, max: 275, noNaN: true })),
    activityPal: nullable(fc.double({ min: 1, max: 2.5, noNaN: true })),
    lifeStage: fc.constantFrom(...LIFE_STAGES),
  }),
  units: fc.record({
    mass: fc.constantFrom(...MASS_UNITS),
    length: fc.constantFrom(...LENGTH_UNITS),
    volume: fc.constantFrom(...VOLUME_UNITS),
    energy: fc.constantFrom(...ENERGY_UNITS),
  }),
  diary: fc.record({
    mode: fc.constantFrom('sections', 'timeline'),
    sections: fc.uniqueArray(fc.record({ id: uuidArb, name: nameArb(1), startsAt: timeOfDayArb }), {
      minLength: 1,
      maxLength: 4,
      selector: (s) => s.id,
    }),
    showRemaining: fc.boolean(),
    microsShown: fc.uniqueArray(fc.constantFrom(...NUTRIENT_KEYS), { maxLength: 5 }),
    waterPresets: fc.array(measureArb(VOLUME_UNITS, positive(2000)), { maxLength: 3 }),
  }),
  training: fc.record({
    effort: fc.constantFrom('rir', 'rpe', 'off'),
    autoStartRest: fc.boolean(),
    wakeLock: fc.boolean(),
    haptics: fc.boolean(),
    sound: fc.boolean(),
    weekStart: fc.constantFrom(0, 1),
    readinessPrompt: fc.boolean(),
  }),
  restDefaults: fc.record({
    heavyCompound: intIn(0, 3600),
    compound: intIn(0, 3600),
    isolation: intIn(0, 3600),
    highRep: intIn(0, 3600),
  }),
  equipment: fc.record({
    bars: fc.uniqueArray(
      fc.record({ id: uuidArb, name: nameArb(1), weight: massArb(nonNeg(50)) }),
      { maxLength: 3, selector: (b) => b.id },
    ),
    plates: fc.array(fc.record({ weight: massArb(positive(50)), pairs: intIn(0, 50) }), {
      maxLength: 4,
    }),
    collars: nullable(massArb(nonNeg(5))),
    dumbbells: fc.array(massArb(positive(100)), { maxLength: 4 }),
  }),
  wellbeing: fc.record({ numbersLight: fc.boolean() }),
  privacy: fc.record({ offLookups: fc.constantFrom('ask', 'allow', 'deny') }),
  onboardingCompletedAt: nullable(epochMsArb),
  recoveryKitCheckedAt: nullable(epochMsArb),
  // Mostly real muscles, sometimes a slug from a newer client's muscle list.
  freshnessResets: fc.dictionary(
    fc.oneof(fc.constantFrom(...MUSCLES), fc.stringMatching(/^[a-z][a-z-]{0,31}$/)),
    epochMsArb,
    { maxKeys: 4, noNullPrototype: true },
  ),
  gyms: gymsArb,
});

// ------------------------------------------------------------------------------------------------------------
// Training
// ------------------------------------------------------------------------------------------------------------

const loadArb = massArb(fc.double({ min: -200, max: 1000, noNaN: true }));
const supersetArb = nullable(fc.constantFrom('A', 'B', 'C'));
const slotRestArb = nullable(intIn(0, 3600));
const repRangeArb = fc
  .tuple(intIn(0, 1000), intIn(0, 1000))
  .map(([a, b]) => ({ min: Math.min(a, b), max: Math.max(a, b) }));
const plannedSetArb = fc.record({
  kind: fc.constantFrom(...SET_KINDS),
  reps: nullable(repRangeArb),
  load: nullable(loadArb),
  rir: nullable(fc.double({ min: 0, max: 10, noNaN: true })),
  durationSec: nullable(fc.double({ min: 0, max: 86_400, noNaN: true })),
  distance: nullable(measureArb(DISTANCE_UNITS, positive(100_000))),
});

/** Progression-engine reason codes: today's, and an unknown one a newer client might send. */
const reasonArb = fc.oneof(
  fc.constantFrom('reset', 'targetRpe', 'repeat', 'increaseLoad', 'capped', 'increaseReps'),
  fc.stringMatching(/^[a-z][A-Za-z0-9]{0,31}$/),
);

const workoutExerciseArb = fc.record({
  key: uuidArb,
  exerciseId: exerciseIdArb,
  supersetGroup: supersetArb,
  restSec: slotRestArb,
  notes: noteArb,
  target: fc.record({
    sets: fc.array(plannedSetArb, { maxLength: 3 }),
    suggestion: nullable(
      fc.record({ load: nullable(loadArb), reps: nullable(intIn(0, 1000)), reason: reasonArb }),
    ),
  }),
});

/** A workout's `g:source`: a program day index exactly when there is a program. */
const workoutSourceArb = fc.record({
  routineId: nullable(uuidArb),
  program: nullable(fc.record({ id: uuidArb, dayIndex: intIn(0, 100_000) })),
});

const gymAdaptArb = fc
  .tuple(uuidArb, fc.uniqueArray(uuidArb, { maxLength: 6 }), fc.nat())
  .map(([gymId, keys, cut]) => {
    const split = keys.length === 0 ? 0 : cut % (keys.length + 1);
    return { gymId, swappedKeys: keys.slice(0, split), leftOutKeys: keys.slice(split) };
  });

const workoutArb: fc.Arbitrary<Json> = fc.constantFrom(...WORKOUT_STATUSES).chain((status) =>
  fc
    .record({
      day: dayArb,
      startedAt: epochMsArb,
      endedAt:
        status === 'active'
          ? fc.constant(null)
          : status === 'completed'
            ? epochMsArb
            : nullable(epochMsArb),
      status: fc.constant(status),
      name: nameArb(),
      source: workoutSourceArb,
      isDeload: fc.boolean(),
      notes: noteArb,
      readiness: nullable(intIn(1, 5)),
      bodyweight: nullable(massArb(positive(400))),
      exercises: fc.uniqueArray(workoutExerciseArb, { maxLength: 3, selector: (e) => e.key }),
      gymAdapt: nullable(gymAdaptArb),
    })
    .map(({ source, ...rest }) => ({
      ...rest,
      routineId: source.routineId,
      programId: source.program?.id ?? null,
      programDayIndex: source.program?.dayIndex ?? null,
    })),
);

const workoutSetArb: fc.Arbitrary<Json> = fc.record({
  workoutId: uuidArb,
  exerciseKey: uuidArb,
  exerciseId: exerciseIdArb,
  order: fc.double({ min: -1e6, max: 1e6, noNaN: true }),
  kind: fc.constantFrom(...SET_KINDS),
  weight: nullable(loadArb),
  reps: nullable(intIn(0, 1000)),
  rir: nullable(fc.double({ min: 0, max: 10, noNaN: true })),
  rpe: nullable(fc.double({ min: 1, max: 10, noNaN: true })),
  durationSec: nullable(fc.double({ min: 0, max: 86_400, noNaN: true })),
  distance: nullable(measureArb(DISTANCE_UNITS, nonNeg(100_000))),
  side: nullable(fc.constantFrom('left', 'right')),
  completedAt: nullable(epochMsArb),
  pain: fc.boolean(),
  note: noteArb,
});

const routineExerciseArb = fc.record({
  key: uuidArb,
  exerciseId: exerciseIdArb,
  supersetGroup: supersetArb,
  restSec: slotRestArb,
  notes: noteArb,
  sets: fc.array(plannedSetArb, { maxLength: 3 }),
  progression: fc.record({
    rule: fc.constantFrom(...PROGRESSION_RULES),
    increment: nullable(massArb(positive(20))),
  }),
});

const routineArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  folder: nameArb(),
  notes: noteArb,
  archived: fc.boolean(),
  exercises: fc.uniqueArray(routineExerciseArb, { maxLength: 3, selector: (e) => e.key }),
});

const programArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  templateId: nullable(fc.constantFrom(...PROGRAM_TEMPLATES)),
  routineIds: fc.array(uuidArb, { maxLength: 4 }),
  schedule: fc.oneof(
    fc.constant({ type: 'rotation' }),
    fc.record({
      type: fc.constant('weekdays'),
      days: fc.uniqueArray(intIn(0, 6), { minLength: 1, maxLength: 7 }),
    }),
  ),
  startDay: dayArb,
  deloadEveryWeeks: nullable(intIn(1, 52)),
  active: fc.boolean(),
  endedDay: nullable(dayArb),
  schemeState: fc.dictionary(fc.stringMatching(/^[a-z]{1,6}$/), fc.jsonValue({ maxDepth: 1 }), {
    maxKeys: 3,
    noNullPrototype: true,
  }),
});

const customExerciseArb: fc.Arbitrary<Json> = fc.record({
  name: nameArb(1),
  aliases: fc.array(nameArb(1), { maxLength: 3 }),
  equipment: fc.constantFrom(...EQUIPMENT),
  loadType: fc.constantFrom(...LOAD_TYPES),
  trackingMode: fc.constantFrom(...TRACKING_MODES),
  muscles: fc
    .tuple(fc.shuffledSubarray([...MUSCLES], { maxLength: 6 }), fc.nat())
    .map(([picked, cut]) => {
      const split = picked.length === 0 ? 0 : cut % (picked.length + 1);
      return { primary: picked.slice(0, split), secondary: picked.slice(split) };
    }),
  unilateral: fc.boolean(),
  increment: nullable(massArb(positive(20))),
  bodyweightFraction: fc.double({ min: 0, max: 1, noNaN: true }),
  restClass: fc.constantFrom(...REST_CLASSES),
  archived: fc.boolean(),
});

const exercisePrefArb: fc.Arbitrary<Json> = fc
  .record({
    exerciseId: exerciseIdArb,
    restSec: slotRestArb,
    increment: nullable(massArb(positive(20))),
    // A running progression has no pause reason; a paused one may have one.
    pause: fc.oneof(
      fc.constant({ progressionPaused: false, pausedReason: null }),
      fc.record({
        progressionPaused: fc.constant(true),
        pausedReason: nullable(fc.constantFrom(...PAUSED_REASONS)),
      }),
    ),
    barId: nullable(uuidArb),
    notes: noteArb,
  })
  .map(({ pause, ...rest }) => ({ ...rest, ...pause }));

// ------------------------------------------------------------------------------------------------------------
// Tables and records
// ------------------------------------------------------------------------------------------------------------

const FIELD_ARBITRARIES: Readonly<Record<TableName, fc.Arbitrary<Json>>> = {
  diaryEntries: diaryEntryArb,
  customFoods: customFoodArb,
  recipes: recipeArb,
  savedMeals: savedMealArb,
  waterLogs: waterLogArb,
  dayStatus: dayStatusArb,
  bodyMetrics: bodyMetricArb,
  checkIns: checkInArb,
  targets: targetsArb,
  settings: settingsArb,
  workouts: workoutArb,
  sets: workoutSetArb,
  routines: routineArb,
  programs: programArb,
  customExercises: customExerciseArb,
  exercisePrefs: exercisePrefArb,
};

/** Any synced table name. */
export const tableNameArb: fc.Arbitrary<TableName> = fc.constantFrom(...TABLE_NAMES);

/** Valid table fields (no envelope) for `table`. */
export function fieldsArb<T extends TableName>(table: T): fc.Arbitrary<TableFields<T>> {
  return FIELD_ARBITRARIES[table] as fc.Arbitrary<TableFields<T>>;
}

/**
 * Fields a newer client might have added: 0–2 keys prefixed `x_` (so they never collide with a known field,
 * group or envelope name) holding arbitrary JSON. Keys come often from a pool of three (`x_a`, `x_b`, `x_c`), so
 * two records of one id often share an unknown field.
 */
export const unknownFieldsArb: fc.Arbitrary<Json> = fc.dictionary(
  fc.oneof(
    fc.constantFrom('x_a', 'x_b', 'x_c'),
    fc.stringMatching(/^[a-z]{1,6}$/).map((s) => `x_${s}`),
  ),
  fc.jsonValue({ maxDepth: 2 }),
  { maxKeys: 2, noNullPrototype: true },
);

/** HLCs more than 24 h past any `epochMsArb` value: future-dated clocks from a device with a wrong date (§4.3). */
export const farFutureHlcArb: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 5_000_000_000_000, max: 5_000_000_000_002 }),
    fc.integer({ min: 0, max: 2 }),
    fc.constantFrom(...NODE_POOL),
  )
  .map(([ms, counter, nodeId]) => formatHlcParts(ms, counter, nodeId));

/** Unknown units a record may hold an HLC for without a value: a field a newer client removed (§4.6). */
const STRAY_UNITS = ['x_a', 'x_b', 'x_gone'] as const;

/** Options for {@link recordArb}. */
export interface RecordArbOptions {
  /** The record id (default: a random UUID, or the fixed id of a singleton). */
  readonly id?: fc.Arbitrary<string>;
  /** HLCs for the merge units (default: {@link nearHlcArb}, so ties are common). */
  readonly hlc?: fc.Arbitrary<string>;
  /** Whether to add fields from a "newer client" (default: true). */
  readonly unknownFields?: boolean;
  /** Fixes `deleted` (default: random). */
  readonly deleted?: boolean;
  /** Overrides the table fields, for example to share a logical key. */
  readonly fields?: fc.Arbitrary<Json>;
  /**
   * Lets present units other than `deleted` lack an HLC (default: false), as in a record that predates an
   * additive field or was never stamped field by field.
   */
  readonly partialFieldHlc?: boolean;
  /** Adds HLCs for 0–2 unknown units with no value ({@link STRAY_UNITS}; default: false). */
  readonly strayUnits?: boolean;
  /**
   * Sets `v` (default: the table's version). A larger `v` makes a record from a newer client, which may also
   * stamp a write group this client doesn't know (`g:x_new`).
   */
  readonly v?: number;
}

/**
 * Valid records of `table`: valid fields, possibly unknown fields, and a consistent envelope in which `deleted`
 * always has an HLC and `hlc` is the largest of them. By default every merge unit present has an HLC.
 */
export function recordArb<T extends TableName>(
  table: T,
  options: RecordArbOptions = {},
): fc.Arbitrary<TableRecord<T>> {
  const singletonId = (SINGLETON_TABLES as Partial<Record<TableName, string>>)[table];
  const idArb = options.id ?? (singletonId === undefined ? uuidArb : fc.constant(singletonId));
  const hlc = options.hlc ?? nearHlcArb;
  const extra = options.unknownFields === false ? fc.constant({}) : unknownFieldsArb;
  const v = options.v ?? TABLES[table].version;
  const strayPool: readonly string[] =
    v > TABLES[table].version ? [...STRAY_UNITS, 'g:x_new'] : STRAY_UNITS;
  return fc
    .record({
      id: idArb,
      fields: options.fields ?? FIELD_ARBITRARIES[table],
      extra,
      deleted: options.deleted === undefined ? fc.boolean() : fc.constant(options.deleted),
      updatedAt: epochMsArb,
      stray:
        options.strayUnits === true || v > TABLES[table].version
          ? fc.subarray([...strayPool], { maxLength: 2 })
          : fc.constant<string[]>([]),
    })
    .chain(({ id, fields, extra: unknown, deleted, updatedAt, stray }) => {
      const body: Json = { ...fields, ...unknown, deleted };
      const units = [...unitsOf(table, body).keys()];
      for (const unit of stray) if (!units.includes(unit)) units.push(unit);
      const keep =
        options.partialFieldHlc === true
          ? fc.tuple(
              ...units.map((unit) => (unit === 'deleted' ? fc.constant(true) : fc.boolean())),
            )
          : fc.constant(units.map(() => true));
      return fc.tuple(fc.tuple(...units.map(() => hlc)), keep).map(([hlcs, kept]) => {
        const fieldHlc: Record<string, string> = {};
        units.forEach((unit, i) => {
          const value = hlcs[i];
          if (value !== undefined && kept[i] === true) fieldHlc[unit] = value;
        });
        return {
          ...body,
          id,
          v,
          fieldHlc,
          hlc: maxFieldHlc(fieldHlc) ?? '0000000000000-0000-0000000000000000',
          updatedAt,
        } as unknown as TableRecord<T>;
      });
    });
}

/** A tuple of `N` values of `E` (an array when `N` isn't a literal). */
export type Tuple<E, N extends number, Acc extends E[] = []> = number extends N
  ? E[]
  : Acc['length'] extends N
    ? Acc
    : Tuple<E, N, [...Acc, E]>;

/** `count` records of `table` sharing one id: concurrent versions of the same record. */
export function sameIdRecordsArb<T extends TableName, N extends number>(
  table: T,
  count: N,
  options: Omit<RecordArbOptions, 'id'> = {},
): fc.Arbitrary<Tuple<TableRecord<T>, N>> {
  const singletonId = (SINGLETON_TABLES as Partial<Record<TableName, string>>)[table];
  return (singletonId === undefined ? uuidArb : fc.constant(singletonId)).chain(
    (id) =>
      fc.tuple(
        ...Array.from({ length: count }, () =>
          recordArb(table, { ...options, id: fc.constant(id) }),
        ),
      ) as unknown as fc.Arbitrary<Tuple<TableRecord<T>, N>>,
  );
}
