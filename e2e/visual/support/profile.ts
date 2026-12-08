import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LoggableFood } from '@castiron/core/nutrition';
import type { SeedRecordsInput } from '../../support/seed';
import {
  FIXTURE_OATS,
  FIXTURE_YOGURT,
  SECTION_IDS,
  atUtcHour,
  defaultTargets,
  makeCheckIn,
  makeCompletedWorkout,
  makeDiaryEntry,
  makeWaterLog,
  makeWeightMetric,
  returningSettings,
  shiftDay,
} from '../../support/records';
import {
  customFoodRecord,
  mealRecord,
  recipeRecord,
  snapshotItem,
} from '../../nutrition-library-records';

/**
 * The deterministic profiles the Q3 capture seeds (`docs/qa/Q3-capture.md` "Profiles").
 *
 * - `seeded`: twelve weeks of use ending on Sunday 2026-12-06 (the pinned clock): an Upper/Lower four-day program with
 *   48 completed workouts and progressive loads, a food diary every day (today: breakfast, lunch and a snack so far),
 *   water, near-daily weigh-ins trending from 86 to 82.5 kg, weekly waist measurements, weekly check-ins (the next one
 *   is due today), and a food library (a custom food, a recipe with a cooked weight, a saved meal).
 * - `long`: `seeded` plus long content: 25 diary entries today with long names, a long routine name, and an active
 *   12-exercise workout.
 * - `active`: `seeded` plus an active "Upper A" workout started 24 minutes ago with its first exercise done.
 * - `empty` seeds nothing (a first run).
 *
 * Every id is fixed (`id(n)`), so the URLs in the manifest are stable from run to run.
 */

/** The pinned "now": Sunday 2026-12-06, 18:30 UTC (the capture runs in UTC). */
export const CLOCK_ISO = '2026-12-06T18:30:00.000Z';
export const TODAY = '2026-12-06';
export const YESTERDAY = shiftDay(TODAY, -1);
const FIRST_DAY = shiftDay(TODAY, -12 * 7); // Sunday 2026-09-13

export type ProfileName = 'empty' | 'seeded' | 'long' | 'active';

/** A fixed v4-shaped UUID: `00000000-0000-4000-8000-<n as 12 hex digits>`. */
export function id(n: number): string {
  return `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
}

/** Ids the area files link to. */
export const IDS = {
  program: id(0x100),
  routines: [id(0x101), id(0x102), id(0x103), id(0x104)] as const,
  longRoutine: id(0x105),
  activeWorkout: id(0x200),
  lastWorkout: id(0x300), // the most recent completed workout (Friday 2026-12-04, Lower B)
  customFood: id(0x400),
  recipe: id(0x401),
  meal: id(0x402),
} as const;

export const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
export const SQUAT = 'fx:Barbell_Squat';

// --- foods ------------------------------------------------------------------------------------------------------

interface CatalogFood {
  readonly key: string;
  readonly name: string;
  readonly basis: 'g' | 'ml';
  readonly nutrients: Record<string, number>;
}

let catalog: Map<string, CatalogFood> | null = null;

function catalogFoods(): Map<string, CatalogFood> {
  if (catalog !== null) return catalog;
  const dir = join(process.cwd(), 'apps', 'web', 'public', 'data');
  const file = readdirSync(dir).find((name) => name.startsWith('foods-generic.'));
  if (file === undefined)
    throw new Error('apps/web/public/data has no foods-generic file; run npm run data:ensure');
  const parsed = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { foods: CatalogFood[] };
  catalog = new Map(parsed.foods.map((food) => [food.key, food]));
  return catalog;
}

/** A catalog food from the fixture data set, as the diary logs it (per 100 g, no portions). */
function food(key: string): LoggableFood {
  const entry = catalogFoods().get(key);
  if (entry === undefined) throw new Error(`fixture catalog has no ${key}`);
  return {
    foodKey: entry.key,
    source: 'usda',
    name: entry.name,
    brand: null,
    per: { amount: 100, unit: entry.basis, nutrients: entry.nutrients },
    portions: [],
    // Liquids in the fixture set are per 100 ml; a density lets the diary log them in grams like the rest.
    gPerMl: entry.basis === 'ml' ? 1.03 : null,
  };
}

const F = {
  oats: () => FIXTURE_OATS,
  yogurt: () => FIXTURE_YOGURT,
  banana: () => food('usda:1105314'),
  rice: () => food('usda:168878'),
  chicken: () => food('usda:171477'),
  broccoli: () => food('usda:169967'),
  egg: () => food('usda:171287'),
  oil: () => food('usda:171413'),
  apple: () => food('usda:171688'),
  almonds: () => food('usda:170567'),
  whey: () => food('usda:173177'),
  cod: () => food('usda:171956'),
  potato: () => food('usda:170093'),
  sirloin: () => food('usda:168634'),
  avocado: () => food('usda:171705'),
  quinoa: () => food('usda:168917'),
  milk: () => food('usda:2705384'),
  bread: () => food('usda:325871'),
  pasta: () => food('usda:169737'),
  peanutButter: () => food('usda:174265'),
};

type Portion = readonly [() => LoggableFood, number];
const BREAKFASTS: readonly (readonly Portion[])[] = [
  [
    [F.oats, 80],
    [F.milk, 250],
    [F.banana, 120],
  ],
  [
    [F.egg, 150],
    [F.bread, 70],
    [F.avocado, 60],
  ],
  [
    [F.yogurt, 250],
    [F.almonds, 25],
    [F.apple, 150],
  ],
];
const LUNCHES: readonly (readonly Portion[])[] = [
  [
    [F.chicken, 180],
    [F.rice, 220],
    [F.broccoli, 150],
  ],
  [
    [F.cod, 200],
    [F.potato, 300],
    [F.oil, 10],
  ],
  [
    [F.sirloin, 170],
    [F.quinoa, 200],
    [F.broccoli, 120],
  ],
];
const DINNERS: readonly (readonly Portion[])[] = [
  [
    [F.pasta, 250],
    [F.sirloin, 120],
    [F.oil, 10],
  ],
  [
    [F.chicken, 200],
    [F.potato, 250],
  ],
  [
    [F.cod, 220],
    [F.rice, 200],
    [F.avocado, 50],
  ],
];
const SNACKS: readonly (readonly Portion[])[] = [
  [
    [F.whey, 35],
    [F.banana, 110],
  ],
  [
    [F.peanutButter, 30],
    [F.bread, 40],
  ],
  [[F.yogurt, 200]],
];

// --- training ---------------------------------------------------------------------------------------------------

interface Slot {
  readonly exerciseId: string;
  readonly reps: number;
  readonly sets: number;
  /** Load in week 0 and the gain per week (kg). */
  readonly start: number;
  readonly perWeek: number;
  readonly restSec: number;
}

const ROUTINE_PLAN: readonly { readonly name: string; readonly slots: readonly Slot[] }[] = [
  {
    name: 'Upper A',
    slots: [
      { exerciseId: BENCH, reps: 5, sets: 3, start: 72.5, perWeek: 1.25, restSec: 180 },
      {
        exerciseId: 'fx:Bent_Over_Barbell_Row',
        reps: 8,
        sets: 3,
        start: 60,
        perWeek: 1.25,
        restSec: 120,
      },
      {
        exerciseId: 'fx:Dumbbell_Shoulder_Press',
        reps: 10,
        sets: 3,
        start: 20,
        perWeek: 0.5,
        restSec: 90,
      },
      {
        exerciseId: 'fx:Wide-Grip_Lat_Pulldown',
        reps: 10,
        sets: 3,
        start: 55,
        perWeek: 1,
        restSec: 90,
      },
      {
        exerciseId: 'fx:Triceps_Pushdown_-_Rope_Attachment',
        reps: 12,
        sets: 2,
        start: 25,
        perWeek: 0.5,
        restSec: 60,
      },
    ],
  },
  {
    name: 'Lower A',
    slots: [
      { exerciseId: SQUAT, reps: 5, sets: 3, start: 95, perWeek: 2.5, restSec: 180 },
      { exerciseId: 'fx:Romanian_Deadlift', reps: 8, sets: 3, start: 80, perWeek: 2, restSec: 120 },
      { exerciseId: 'fx:Leg_Press', reps: 10, sets: 3, start: 140, perWeek: 5, restSec: 120 },
      { exerciseId: 'fx:Lying_Leg_Curls', reps: 12, sets: 3, start: 35, perWeek: 1, restSec: 60 },
      {
        exerciseId: 'fx:Standing_Barbell_Calf_Raise',
        reps: 12,
        sets: 3,
        start: 60,
        perWeek: 1.25,
        restSec: 60,
      },
    ],
  },
  {
    name: 'Upper B',
    slots: [
      {
        exerciseId: 'fx:Barbell_Shoulder_Press',
        reps: 6,
        sets: 3,
        start: 45,
        perWeek: 0.75,
        restSec: 150,
      },
      { exerciseId: 'fx:Pullups', reps: 8, sets: 3, start: 0, perWeek: 0.5, restSec: 120 },
      {
        exerciseId: 'fx:Incline_Dumbbell_Press',
        reps: 10,
        sets: 3,
        start: 24,
        perWeek: 0.5,
        restSec: 90,
      },
      {
        exerciseId: 'fx:Seated_Cable_Rows',
        reps: 10,
        sets: 3,
        start: 55,
        perWeek: 1.25,
        restSec: 90,
      },
      {
        exerciseId: 'fx:Dumbbell_Bicep_Curl',
        reps: 12,
        sets: 2,
        start: 12,
        perWeek: 0.25,
        restSec: 60,
      },
    ],
  },
  {
    name: 'Lower B',
    slots: [
      {
        exerciseId: 'fx:Barbell_Deadlift',
        reps: 5,
        sets: 2,
        start: 125,
        perWeek: 2.5,
        restSec: 180,
      },
      {
        exerciseId: 'fx:Front_Barbell_Squat',
        reps: 6,
        sets: 3,
        start: 70,
        perWeek: 1.25,
        restSec: 150,
      },
      { exerciseId: 'fx:Dumbbell_Lunges', reps: 10, sets: 3, start: 18, perWeek: 0.5, restSec: 90 },
      { exerciseId: 'fx:Seated_Leg_Curl', reps: 12, sets: 3, start: 40, perWeek: 1, restSec: 60 },
      { exerciseId: 'fx:Seated_Calf_Raise', reps: 15, sets: 3, start: 40, perWeek: 1, restSec: 60 },
    ],
  },
];

const LONG_SLOTS: readonly Slot[] = [
  ...(ROUTINE_PLAN[0]?.slots ?? []),
  ...(ROUTINE_PLAN[2]?.slots ?? []),
  { exerciseId: 'fx:Face_Pull', reps: 15, sets: 3, start: 20, perWeek: 0.5, restSec: 60 },
  { exerciseId: 'fx:Side_Lateral_Raise', reps: 15, sets: 3, start: 8, perWeek: 0.25, restSec: 60 },
];

/** Rounds to the nearest 1.25 kg (a plate pair of 0.625 kg). */
function plate(kg: number): number {
  return Math.round(kg / 1.25) * 1.25;
}

function routineRecord(routineId: string, name: string, slots: readonly Slot[], base: number) {
  return {
    id: routineId,
    name,
    folder: '',
    notes: '',
    archived: false,
    exercises: slots.map((slot, index) => ({
      key: id(base + index),
      exerciseId: slot.exerciseId,
      supersetGroup: null,
      restSec: slot.restSec,
      notes: '',
      sets: Array.from({ length: slot.sets }, () => ({
        kind: 'working',
        reps: { min: slot.reps, max: slot.reps + 2 },
        load: slot.start > 0 ? { value: plate(slot.start + slot.perWeek * 12), unit: 'kg' } : null,
        rir: 2,
        durationSec: null,
        distance: null,
      })),
      progression: { rule: 'double', increment: null },
    })),
  };
}

interface WorkoutRecords {
  readonly workout: Record<string, unknown>;
  readonly sets: Record<string, unknown>[];
}

/**
 * One workout of several exercises, built from Q1's one-exercise `makeCompletedWorkout` (one call per exercise, then
 * merged under one workout id). `done` limits how many exercises have logged sets (an active workout).
 */
function workoutRecords(options: {
  readonly workoutId: string;
  readonly day: string;
  readonly name: string;
  readonly routineId: string | null;
  readonly programDayIndex: number | null;
  readonly slots: readonly Slot[];
  readonly week: number;
  readonly startedAt: number;
  readonly status: 'completed' | 'active';
  readonly done?: number;
  readonly readiness: number | null;
  readonly bodyweightKg: number;
  readonly setIdBase: number;
}): WorkoutRecords {
  const exercises: unknown[] = [];
  const sets: Record<string, unknown>[] = [];
  let setIndex = 0;
  options.slots.forEach((slot, index) => {
    const part = makeCompletedWorkout({
      workoutId: options.workoutId,
      day: options.day,
      name: options.name,
      routineId: options.routineId,
      startedAt: options.startedAt + index * 12 * 60_000,
      exerciseId: slot.exerciseId,
      weightKg: plate(slot.start + slot.perWeek * options.week),
      reps: slot.reps,
      setCount: slot.sets,
      rir: 2,
    });
    const exercise = (part.workout['exercises'] as Record<string, unknown>[])[0];
    if (exercise === undefined) throw new Error('makeCompletedWorkout returned no exercise');
    const key = id(options.setIdBase + 0x800 + index);
    exercises.push({ ...exercise, key, restSec: slot.restSec });
    if (options.done !== undefined && index >= options.done) return;
    for (const set of part.sets) {
      sets.push({ ...set, id: id(options.setIdBase + setIndex), exerciseKey: key });
      setIndex += 1;
    }
  });
  const minutes = options.slots.length * 12 + 4;
  return {
    workout: {
      ...makeCompletedWorkout({
        workoutId: options.workoutId,
        day: options.day,
        name: options.name,
        exerciseId: BENCH,
        weightKg: 0,
        reps: 1,
      }).workout,
      routineId: options.routineId,
      programId: options.programDayIndex === null ? null : IDS.program,
      programDayIndex: options.programDayIndex,
      startedAt: options.startedAt,
      status: options.status,
      endedAt: options.status === 'completed' ? options.startedAt + minutes * 60_000 : null,
      readiness: options.readiness,
      bodyweight: { value: options.bodyweightKg, unit: 'kg' },
      exercises,
    },
    sets,
  };
}

/** Body weight on `day`: a straight line from 86 to 82.5 kg with a repeatable ±0.4 kg wobble. */
function weightOn(dayIndex: number): number {
  const trend = 86 - (3.5 * dayIndex) / 84;
  const wobble = Math.sin(dayIndex * 1.7) * 0.3 + Math.sin(dayIndex * 0.45) * 0.15;
  return Math.round((trend + wobble) * 10) / 10;
}

// --- profiles ---------------------------------------------------------------------------------------------------

export interface ProfileOptions {
  /** Overrides merged into the settings record (for example `{ wellbeing: { numbersLight: true } }`). */
  readonly settings?: Record<string, unknown>;
}

function settingsRecord(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return returningSettings({
    onboardingCompletedAt: atUtcHour(FIRST_DAY, 9),
    profile: {
      equationSex: 'male',
      birthYearMonth: '1992-01',
      heightCm: 178,
      activityPal: 1.55,
      lifeStage: 'none',
    },
    ...overrides,
  });
}

/** Settings alone (a returning user with an empty history), for captures that only need onboarding done. */
export function settingsOnly(options: ProfileOptions = {}): SeedRecordsInput {
  return {
    settings: [settingsRecord(options.settings)],
    targets: [defaultTargets({ checkInWeekday: 0 })],
  };
}

export function buildProfile(
  name: Exclude<ProfileName, 'empty'>,
  options: ProfileOptions = {},
): SeedRecordsInput {
  const diaryEntries: Record<string, unknown>[] = [];
  const waterLogs: Record<string, unknown>[] = [];
  const bodyMetrics: Record<string, unknown>[] = [];
  const checkIns: Record<string, unknown>[] = [];
  const workouts: Record<string, unknown>[] = [];
  const sets: Record<string, unknown>[] = [];
  let next = 0x10000;
  const nextId = () => id(next++);

  for (let dayIndex = 0; dayIndex <= 84; dayIndex += 1) {
    const day = shiftDay(FIRST_DAY, dayIndex);
    const isToday = day === TODAY;
    const meals: [string, readonly Portion[] | undefined, number][] = [
      [SECTION_IDS.breakfast, BREAKFASTS[dayIndex % 3], 7],
      [SECTION_IDS.lunch, LUNCHES[(dayIndex + 1) % 3], 12],
      [SECTION_IDS.snacks, SNACKS[dayIndex % 3], 15],
    ];
    if (!isToday) meals.splice(2, 0, [SECTION_IDS.dinner, DINNERS[(dayIndex + 2) % 3], 19]);
    for (const [sectionId, portions, hour] of meals) {
      (portions ?? []).forEach(([make, grams], index) => {
        diaryEntries.push(
          makeDiaryEntry(make(), {
            id: nextId(),
            day,
            grams,
            sectionId,
            loggedAt: atUtcHour(day, hour, index * 3),
          }),
        );
      });
    }
    const water = isToday ? [500, 500] : [500, 750, 500, 500];
    water.forEach((ml, index) => {
      waterLogs.push(
        makeWaterLog(day, ml, { id: nextId(), loggedAt: atUtcHour(day, 8 + index * 3) }),
      );
    });
    // Weigh-ins on six days of seven (none on Wednesdays), plus today.
    if (dayIndex % 7 !== 3 || isToday) {
      bodyMetrics.push(
        makeWeightMetric(day, weightOn(dayIndex), {
          id: nextId(),
          loggedAt: atUtcHour(day, 7, 15),
        }),
      );
    }
    if (dayIndex % 7 === 0) {
      bodyMetrics.push({
        id: nextId(),
        kind: 'waist',
        day,
        loggedAt: atUtcHour(day, 7, 20),
        measure: { value: Math.round((92 - dayIndex * 0.05) * 10) / 10, unit: 'cm' },
        note: '',
        excludeFromTrend: false,
      });
      // The first check-in is the initial target; then weekly adaptive ones through last Sunday.
      if (!isToday) {
        checkIns.push(
          makeCheckIn(day, 2450 - Math.min(dayIndex, 56) * 2, {
            id: nextId(),
            kind: dayIndex === 0 ? 'initial' : 'adaptive',
            goal: 'lose',
            proteinG: 165,
            fatG: 75,
          }),
        );
      }
    }
    // Program days: Monday Upper A, Tuesday Lower A, Thursday Upper B, Friday Lower B.
    const programDay = [-1, 0, 1, -1, 2, 3, -1][dayIndex % 7] ?? -1;
    const plan = ROUTINE_PLAN[programDay];
    if (programDay >= 0 && plan !== undefined && !isToday) {
      const workoutId = day === shiftDay(TODAY, -2) ? IDS.lastWorkout : nextId();
      const records = workoutRecords({
        workoutId,
        day,
        name: plan.name,
        routineId: IDS.routines[programDay] ?? null,
        programDayIndex: programDay,
        slots: plan.slots,
        week: Math.floor(dayIndex / 7),
        startedAt: atUtcHour(day, 17, 30),
        status: 'completed',
        readiness: 3 + (dayIndex % 3 === 0 ? 1 : 0),
        bodyweightKg: weightOn(dayIndex),
        setIdBase: 0x100000 + dayIndex * 0x1000,
      });
      workouts.push(records.workout);
      sets.push(...records.sets);
    }
  }

  const routines = ROUTINE_PLAN.map((plan, index) =>
    routineRecord(IDS.routines[index] ?? id(0x1ff), plan.name, plan.slots, 0x500 + index * 0x10),
  );

  if (name === 'long') {
    routines.push(
      routineRecord(
        IDS.longRoutine,
        'Upper body volume block with supersets and accessory finishers (deload-ready)',
        LONG_SLOTS,
        0x600,
      ),
    );
    LONG_FOOD_NAMES.forEach((foodName, index) => {
      const base = [F.oats, F.chicken, F.rice, F.yogurt, F.almonds][index % 5] ?? F.oats;
      const sectionId = [
        SECTION_IDS.breakfast,
        SECTION_IDS.lunch,
        SECTION_IDS.dinner,
        SECTION_IDS.snacks,
      ][index % 4] as string;
      diaryEntries.push(
        makeDiaryEntry(
          { ...base(), name: foodName },
          {
            id: id(0x700 + index),
            day: TODAY,
            grams: 40 + index * 7,
            sectionId,
            loggedAt: atUtcHour(TODAY, 6, index),
          },
        ),
      );
    });
  }

  if (name === 'active' || name === 'long') {
    const slots = name === 'long' ? LONG_SLOTS : (ROUTINE_PLAN[0]?.slots ?? []);
    const records = workoutRecords({
      workoutId: IDS.activeWorkout,
      day: TODAY,
      name:
        name === 'long'
          ? 'Upper body volume block with supersets and accessory finishers (deload-ready)'
          : 'Upper A',
      routineId: name === 'long' ? IDS.longRoutine : IDS.routines[0],
      programDayIndex: name === 'long' ? null : 0,
      slots,
      week: 12,
      startedAt: Date.parse(CLOCK_ISO) - 24 * 60_000,
      status: 'active',
      done: name === 'long' ? 3 : 1,
      readiness: 4,
      bodyweightKg: weightOn(84),
      setIdBase: 0x900000,
    });
    // An active workout's sets are completed only for the exercises already done; their times sit inside the
    // 24 minutes since the start.
    workouts.push(records.workout);
    sets.push(
      ...records.sets.map((set, index) => ({
        ...set,
        completedAt: Date.parse(CLOCK_ISO) - 24 * 60_000 + (index + 1) * 3 * 60_000,
      })),
    );
  }

  const oatsBar = customFoodRecord({
    name: 'Homemade oat and peanut energy bar',
    energyKcal: 430,
    proteinG: 14,
  });
  const recipe = recipeRecord({
    name: 'Chicken, rice and broccoli meal prep',
    servings: 4,
    cookedWeightG: 1400,
    ingredients: [
      snapshotItem(F.chicken(), 600),
      snapshotItem(F.rice(), 700),
      snapshotItem(F.broccoli(), 400),
    ],
  });
  const meal = mealRecord({
    name: 'Usual breakfast',
    items: [snapshotItem(F.oats(), 80), snapshotItem(F.milk(), 250), snapshotItem(F.banana(), 120)],
    sectionHint: SECTION_IDS.breakfast,
  });

  return {
    settings: [settingsRecord(options.settings)],
    targets: [
      defaultTargets({ goal: 'lose', checkInWeekday: 0, goalWeight: { value: 80, unit: 'kg' } }),
    ],
    checkIns,
    diaryEntries,
    waterLogs,
    bodyMetrics,
    workouts,
    sets,
    routines,
    programs: [
      {
        id: IDS.program,
        name: 'Upper/Lower 4-day',
        templateId: null,
        routineIds: [...IDS.routines],
        schedule: { type: 'rotation' },
        startDay: FIRST_DAY,
        deloadEveryWeeks: null,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
    customFoods: [{ ...oatsBar, id: IDS.customFood }],
    recipes: [{ ...recipe, id: IDS.recipe }],
    savedMeals: [{ ...meal, id: IDS.meal }],
  };
}

const LONG_FOOD_NAMES: readonly string[] = [
  'Overnight oats with chia seeds, Greek yogurt, blueberries and a drizzle of honey',
  'Grilled chicken thigh with lemon, garlic and rosemary marinade (skin removed)',
  'Wholegrain basmati rice cooked in low-sodium chicken stock with peas',
  'Skyr-style strained yogurt, vanilla, sweetened with stevia, 0% fat',
  'Roasted almonds, cashews and hazelnuts, lightly salted trail mix',
  'Steel-cut oatmeal porridge made with semi-skimmed milk and cinnamon',
  'Pan-seared Atlantic salmon fillet with dill and crème fraîche sauce',
  'Sweet potato and black bean burrito bowl with pico de gallo',
  'Strawberry and banana protein smoothie with whey isolate and oat milk',
  'Sourdough toast with smashed avocado, chilli flakes and a poached egg',
  'Mediterranean quinoa salad with feta, cucumber, olives and cherry tomatoes',
  'Beef and broccoli stir-fry with ginger, soy and sesame (restaurant portion)',
  'Cottage cheese, low fat, with pineapple chunks in natural juice',
  'Dark chocolate 85% cocoa, single-origin Ecuador, two squares',
  'Spaghetti bolognese with lean minced beef and parmesan shavings',
  'Roasted Mediterranean vegetables: courgette, aubergine, peppers, red onion',
  'Turkey and Swiss cheese club sandwich on toasted multigrain bread',
  'Hummus with carrot, celery and cucumber sticks (snack pot)',
  'Lentil and vegetable soup, homemade, with crusty wholemeal roll',
  'Chicken tikka masala with pilau rice and a garlic and coriander naan',
  'Peanut butter, smooth, no added sugar or palm oil, on rice cakes',
  'Apple, Honeycrisp, large, eaten with skin, plus a handful of walnuts',
  'Frozen Greek yogurt bar with mixed berries and granola crumble',
  'Baked cod loin with herb crust, new potatoes and green beans',
  'Casein protein pudding, chocolate flavour, made with unsweetened almond milk',
];
