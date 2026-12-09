/**
 * Test support for the Progress feature: a clean fake-indexeddb database per test, record builders and a canvas
 * stand-in. Test-only (the folder is excluded from coverage). Copied from the Body and Training helpers because a
 * feature never imports another feature's test folder.
 */
import type { CatalogExercise, MassUnit, TableRecord, VolumeUnit } from '@castiron/core/schema';
import { vi } from 'vitest';
import { addDays, todayDay, type Day } from '@/lib/dates';
import { DEFAULT_SECTION_IDS, SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import {
  clearDerived,
  closeDb,
  deleteDatabase,
  ensureMeta,
  getDb,
  put,
  setMeta,
  type CastironDb,
  type PutInput,
} from '@/db';

/** Closes the handle, deletes the database and opens an empty one with its meta rows. */
export async function freshDb(): Promise<CastironDb> {
  closeDb();
  await deleteDatabase();
  const db = getDb();
  await db.open();
  await ensureMeta(db);
  await clearDerived();
  return db;
}

let counter = 0;

/** A valid, unique UUIDv4. */
export function uuid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${counter.toString(16).padStart(12, '0')}`;
}

export function weighInFields(
  day: string,
  value: number,
  overrides: Partial<{ id: string; unit: MassUnit; excludeFromTrend: boolean }> = {},
) {
  return {
    id: overrides.id ?? uuid(),
    kind: 'weight' as const,
    day,
    loggedAt: Date.parse(`${day}T07:00:00Z`),
    measure: { value, unit: overrides.unit ?? 'kg' },
    note: '',
    excludeFromTrend: overrides.excludeFromTrend ?? false,
  };
}

export async function putWeighIn(
  day: string,
  value: number,
  overrides: Parameters<typeof weighInFields>[2] = {},
) {
  return put('bodyMetrics', weighInFields(day, value, overrides));
}

/** Writes the settings row with overrides. Everything else keeps its default. */
export async function putSettings(
  options: {
    readonly numbersLight?: boolean;
    readonly mass?: MassUnit;
    readonly volume?: VolumeUnit;
    readonly profile?: Partial<TableRecord<'settings'>['profile']>;
    readonly weekStart?: 0 | 1;
    readonly freshnessResets?: Record<string, number>;
  } = {},
) {
  const base = structuredClone(SETTINGS_DEFAULTS);
  await put('settings', {
    id: SINGLETON_IDS.settings,
    ...base,
    units: {
      ...base.units,
      ...(options.mass ? { mass: options.mass } : {}),
      ...(options.volume ? { volume: options.volume } : {}),
    },
    wellbeing: { ...base.wellbeing, numbersLight: options.numbersLight ?? false },
    profile: { ...base.profile, ...options.profile },
    training: {
      ...base.training,
      ...(options.weekStart !== undefined ? { weekStart: options.weekStart } : {}),
    },
    ...(options.freshnessResets ? { freshnessResets: options.freshnessResets } : {}),
  });
}

export function makeCatalogExercise(
  id: string,
  overrides: Partial<CatalogExercise> = {},
): CatalogExercise {
  return {
    id,
    name: id.replace(/^fx:/, '').replace(/_/g, ' '),
    aliases: [],
    equipment: 'barbell',
    needs: [],
    loadType: 'barbell',
    trackingMode: 'weightReps',
    movementPattern: 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps', 'shoulders'],
    unilateral: false,
    anchor: null,
    kx: null,
    restClass: 'heavyCompound',
    defaultIncrement: { kg: 2.5, lb: 5 },
    bodyweightFraction: 0,
    instructions: ['Perform with control.'],
    level: 'beginner',
    mechanic: 'compound',
    force: 'push',
    ...overrides,
  };
}

export const BENCH_ID = 'fx:Barbell_Bench_Press_-_Medium_Grip';
export const SQUAT_ID = 'fx:Barbell_Squat';
export const ROW_ID = 'fx:Barbell_Row';
export const PRESS_ID = 'fx:Overhead_Press';
export const PULLUP_ID = 'fx:Pullups';
export const CURL_ID = 'fx:Barbell_Curl';

export const SAMPLE_CATALOG: readonly CatalogExercise[] = [
  makeCatalogExercise(BENCH_ID, {
    name: 'Barbell Bench Press',
    anchor: 'bench',
    kx: 1,
    primaryMuscles: ['chest'],
    secondaryMuscles: ['shoulders', 'triceps'],
  }),
  makeCatalogExercise(SQUAT_ID, {
    name: 'Barbell Back Squat',
    anchor: 'squat',
    kx: 1,
    movementPattern: 'squat',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
  }),
  makeCatalogExercise(ROW_ID, {
    name: 'Barbell Row',
    anchor: 'row',
    kx: 1,
    movementPattern: 'horizontalPull',
    primaryMuscles: ['middle-back'],
    secondaryMuscles: ['biceps', 'lats'],
    force: 'pull',
  }),
  makeCatalogExercise(PRESS_ID, {
    name: 'Overhead Press',
    anchor: 'ohp',
    kx: 1,
    movementPattern: 'verticalPush',
    primaryMuscles: ['shoulders'],
    secondaryMuscles: ['triceps'],
  }),
  makeCatalogExercise(PULLUP_ID, {
    name: 'Pull-Up',
    anchor: 'pullup',
    kx: 1,
    equipment: 'bodyweight',
    loadType: 'bodyweight',
    movementPattern: 'verticalPull',
    primaryMuscles: ['lats'],
    secondaryMuscles: ['biceps', 'middle-back'],
    bodyweightFraction: 1,
    force: 'pull',
  }),
  makeCatalogExercise(CURL_ID, {
    name: 'Barbell Biceps Curl',
    anchor: 'curl',
    kx: 1,
    movementPattern: 'isolationUpper',
    primaryMuscles: ['biceps'],
    secondaryMuscles: ['forearms'],
    mechanic: 'isolation',
    force: 'pull',
  }),
];

export async function seedCatalog(
  items: readonly CatalogExercise[] = SAMPLE_CATALOG,
): Promise<void> {
  await getDb().catalogExercises.bulkPut([...items]);
  await markCatalogReady();
}

/** Writes `meta.catalog`, as a finished catalog load does, so `useCatalogStatus()` reports `ready`. */
export async function markCatalogReady(): Promise<void> {
  await setMeta(getDb(), 'catalog', {
    source: 'fixtures',
    release: 'test',
    hashes: {},
    loadedAt: Date.parse('2026-01-01T00:00:00Z'),
  });
}

export function workoutInput(
  day: string,
  overrides: Partial<PutInput<'workouts'>> = {},
): PutInput<'workouts'> {
  return {
    id: uuid(),
    day,
    startedAt: Date.parse(`${day}T10:00:00Z`),
    endedAt: Date.parse(`${day}T11:00:00Z`),
    status: 'completed',
    name: 'Session',
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: null,
    bodyweight: null,
    exercises: [],
    gymAdapt: null,
    ...overrides,
  };
}

const entryKeys = new Map<string, string>();

/** One stable UUID per (workout, exercise) entry, like a real session. */
function entryKey(workoutId: string, exerciseId: string): string {
  const id = `${workoutId}|${exerciseId}`;
  let key = entryKeys.get(id);
  if (key === undefined) {
    key = uuid();
    entryKeys.set(id, key);
  }
  return key;
}

export function setInput(
  workoutId: string,
  exerciseId: string,
  day: string,
  overrides: Partial<PutInput<'sets'>> = {},
): PutInput<'sets'> {
  return {
    id: uuid(),
    workoutId,
    exerciseKey: entryKey(workoutId, exerciseId),
    exerciseId,
    order: 1000,
    kind: 'working',
    weight: { value: 80, unit: 'kg' },
    reps: 8,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: Date.parse(`${day}T10:10:00Z`),
    pain: false,
    note: '',
    ...overrides,
  };
}

/** Writes a completed workout with `count` identical working sets of one exercise. Returns the workout id. */
export async function putSession(
  day: string,
  exerciseId: string,
  weightKg: number,
  reps: number,
  count = 3,
): Promise<string> {
  const workout = workoutInput(day);
  await put('workouts', workout);
  for (let i = 0; i < count; i += 1) {
    await put(
      'sets',
      setInput(workout.id, exerciseId, day, {
        order: 1000 * (i + 1),
        weight: { value: weightKg, unit: 'kg' },
        reps,
        completedAt: Date.parse(`${day}T10:${String(10 + i).padStart(2, '0')}:00Z`),
      }),
    );
  }
  return workout.id;
}

/**
 * jsdom has no canvas 2D context, and uPlot draws on a timer after mount. This stand-in accepts every drawing call,
 * so the chart code runs and the accessible table is what tests read.
 */
export function stubCanvas(): void {
  const context = new Proxy(
    {},
    {
      get: (_target, property) =>
        property === 'measureText' ? () => ({ width: 0 }) : () => undefined,
      set: () => true,
    },
  );
  Object.assign(globalThis, {
    Path2D: class {
      moveTo() {}
      lineTo() {}
      closePath() {}
      rect() {}
      arc() {}
      bezierCurveTo() {}
      addPath() {}
    },
  });
  HTMLCanvasElement.prototype.getContext = (() =>
    context) as unknown as HTMLCanvasElement['getContext'];
}

/** The `Day` `n` days before the real today (components read the real clock). */
export function ago(n: number): Day {
  return addDays(todayDay(), -n);
}

export function stubMatchMedia(matches = false): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

/** Seeds the catalog, a male profile, a weigh-in and one session in each of the five groups. */
export async function seedFullStrength(): Promise<void> {
  await seedCatalog();
  await putSettings({ profile: { equationSex: 'male' } });
  await putWeighIn(ago(30), 80);
  await putSession(ago(10), SQUAT_ID, 140, 5);
  await putSession(ago(9), ROW_ID, 90, 5);
  await putSession(ago(8), BENCH_ID, 100, 5);
  await putSession(ago(7), PRESS_ID, 60, 5);
  await putSession(ago(6), CURL_ID, 45, 8);
}

/** One diary entry on `day` with the given stored totals (a missing nutrient is unknown, never 0). */
export async function putDiaryEntry(day: string, totals: Record<string, number>) {
  return put('diaryEntries', {
    id: uuid(),
    foodKey: 'usda:171705',
    source: 'usda',
    name: 'Chicken breast, roasted',
    brand: null,
    qty: 200,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165, proteinG: 31 } },
    resolvedQty: 200,
    portions: [],
    totals,
    day,
    loggedAt: Date.parse(`${day}T12:00:00Z`),
    sectionId: DEFAULT_SECTION_IDS.lunch,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  });
}

/** Logs food on the `count` days ending `endAgo` days ago (oldest first), one entry per day. */
export async function putDiaryDays(
  count: number,
  totals: Record<string, number>,
  endAgo = 0,
): Promise<void> {
  for (let i = count - 1; i >= 0; i -= 1) {
    await putDiaryEntry(ago(i + endAgo), totals);
  }
}

/** One water log of `ml` millilitres on `day`. */
export async function putWater(day: string, ml: number) {
  return put('waterLogs', {
    id: uuid(),
    day,
    loggedAt: Date.parse(`${day}T10:00:00Z`),
    amount: { value: ml, unit: 'ml' as const },
  });
}

/** The user's complete (`true`) or incomplete (`false`) mark on a diary day. */
export async function putDayStatus(day: string, complete: boolean) {
  return put('dayStatus', { id: uuid(), day, complete, note: '' });
}
