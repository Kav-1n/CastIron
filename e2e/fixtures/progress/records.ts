import { DEFAULT_SECTION_IDS, SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';

/**
 * Record builders for the Progress E2E specs (B7b). Everything is relative to the real current day because the app
 * reads the real clock. Records carry no envelope: `seedRecords` stamps them.
 */

/** Real catalog ids (`apps/web/public/data/exercises.*.json`) that carry a strength anchor. */
export const EX = {
  squat: 'fx:Barbell_Squat',
  bench: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  row: 'fx:Bent_Over_Barbell_Row',
  ohp: 'fx:Barbell_Shoulder_Press',
  curl: 'fx:Barbell_Curl',
  pullup: 'fx:Pullups',
} as const;

/** Display names the real catalog gives those ids. */
export const NAME = {
  squat: 'Barbell Back Squat',
  bench: 'Barbell Bench Press',
  row: 'Bent Over Barbell Row',
  ohp: 'Barbell Shoulder Press',
  curl: 'Barbell Biceps Curl',
} as const;

/** `YYYY-MM-DD` of the local day `offset` days from today (negative is the past). */
export function day(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function localMillis(dayText: string, hour: number, minute = 0): number {
  const [y, m, d] = dayText.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, hour, minute).getTime();
}

let counter = 0;

/** A valid, unique UUIDv4 (unique within one spec file's run). */
export function uuid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${(0xb7b000 + counter).toString(16).padStart(12, '0')}`;
}

export interface SettingsOptions {
  readonly numbersLight?: boolean;
  readonly sex?: 'male' | 'female' | null;
  readonly mass?: 'kg' | 'lb';
  readonly volume?: 'ml' | 'floz';
  readonly weekStart?: 0 | 1;
  readonly freshnessResets?: Record<string, number>;
  /** Extra profile fields (height, birth month, activity) for the Adaptive Expenditure card. */
  readonly profile?: {
    readonly birthYearMonth?: string;
    readonly heightCm?: number;
    readonly activityPal?: number;
  };
}

/** A complete adult profile: Adaptive Expenditure needs sex, birth month, height and activity level. */
export const FULL_PROFILE = {
  birthYearMonth: '1990-01',
  heightCm: 180,
  activityPal: 1.5,
} as const;

export function settingsRow(options: SettingsOptions = {}) {
  const base = structuredClone(SETTINGS_DEFAULTS);
  return {
    id: SINGLETON_IDS.settings,
    ...base,
    units: {
      ...base.units,
      ...(options.mass ? { mass: options.mass } : {}),
      ...(options.volume ? { volume: options.volume } : {}),
    },
    wellbeing: { ...base.wellbeing, numbersLight: options.numbersLight ?? false },
    profile: {
      ...base.profile,
      ...(options.sex === undefined ? {} : { equationSex: options.sex }),
      ...options.profile,
    },
    training: {
      ...base.training,
      ...(options.weekStart === undefined ? {} : { weekStart: options.weekStart }),
    },
    ...(options.freshnessResets ? { freshnessResets: options.freshnessResets } : {}),
  };
}

/** A weigh-in `offset` days from today at 07:00 local. */
export function weighIn(offset: number, kg: number) {
  const dayText = day(offset);
  return {
    id: uuid(),
    kind: 'weight' as const,
    day: dayText,
    loggedAt: localMillis(dayText, 7),
    measure: { value: kg, unit: 'kg' as const },
    note: '',
    excludeFromTrend: false,
  };
}

/** One weigh-in per day for the last `count` days, drifting by `kgPerDay`. */
export function weighInSeries(count: number, startKg: number, kgPerDay: number) {
  return Array.from({ length: count }, (_, i) =>
    weighIn(-(count - 1 - i), Math.round((startKg + kgPerDay * i) * 10) / 10),
  );
}

export interface SessionSpec {
  /** Days before today. */
  readonly ago: number;
  readonly exerciseId: string;
  readonly weightKg: number;
  readonly reps: number;
  readonly sets?: number;
  readonly name?: string;
}

export interface SeededSession {
  readonly workouts: ReturnType<typeof workoutRow>[];
  readonly sets: ReturnType<typeof setRow>[];
}

function workoutRow(
  id: string,
  dayText: string,
  slotKey: string,
  exerciseId: string,
  name: string,
) {
  return {
    id,
    day: dayText,
    startedAt: localMillis(dayText, 10),
    endedAt: localMillis(dayText, 11),
    status: 'completed' as const,
    name,
    routineId: null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: null,
    bodyweight: null,
    exercises: [
      {
        key: slotKey,
        exerciseId,
        supersetGroup: null,
        restSec: 90,
        notes: '',
        target: { sets: [], suggestion: null },
      },
    ],
    gymAdapt: null,
  };
}

function setRow(
  workoutId: string,
  slotKey: string,
  exerciseId: string,
  dayText: string,
  index: number,
  weightKg: number,
  reps: number,
) {
  return {
    id: uuid(),
    workoutId,
    exerciseKey: slotKey,
    exerciseId,
    order: 1000 * (index + 1),
    kind: 'working' as const,
    weight: { value: weightKg, unit: 'kg' as const },
    reps,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    // Never in the future: a set logged "today" before 10:10 would otherwise be completed ahead of the clock.
    completedAt: Math.min(
      localMillis(dayText, 10, 10 + index),
      Date.now() - 3_600_000 + index * 1_000,
    ),
    pain: false,
    note: '',
  };
}

/** Completed single-exercise workouts with their working sets. Returns the rows to seed and the workout ids. */
export function sessions(specs: readonly SessionSpec[]): SeededSession & { ids: string[] } {
  const workouts: ReturnType<typeof workoutRow>[] = [];
  const sets: ReturnType<typeof setRow>[] = [];
  const ids: string[] = [];
  for (const spec of specs) {
    const dayText = day(-spec.ago);
    const id = uuid();
    const slotKey = uuid();
    ids.push(id);
    workouts.push(workoutRow(id, dayText, slotKey, spec.exerciseId, spec.name ?? 'Session'));
    const count = spec.sets ?? 3;
    for (let i = 0; i < count; i += 1) {
      sets.push(setRow(id, slotKey, spec.exerciseId, dayText, i, spec.weightKg, spec.reps));
    }
  }
  return { workouts, sets, ids };
}

/** Four groups scored: squat (legs), row (back), bench (chest), press (shoulders). Arms is missing. */
export const FOUR_GROUPS: readonly SessionSpec[] = [
  { ago: 10, exerciseId: EX.squat, weightKg: 140, reps: 5, name: 'Legs' },
  { ago: 9, exerciseId: EX.row, weightKg: 90, reps: 5, name: 'Back' },
  { ago: 8, exerciseId: EX.bench, weightKg: 100, reps: 5, name: 'Chest' },
  { ago: 7, exerciseId: EX.ohp, weightKg: 60, reps: 5, name: 'Shoulders' },
];

/** The fifth group (arms) completes the score. */
export const ARMS_SESSION: SessionSpec = {
  ago: 6,
  exerciseId: EX.curl,
  weightKg: 45,
  reps: 8,
  name: 'Arms',
};

/** Bench sessions that grow week by week (older to newer), so the exercise page has a trend and a PR. */
export const BENCH_PROGRESSION: readonly SessionSpec[] = [
  { ago: 35, exerciseId: EX.bench, weightKg: 80, reps: 8, name: 'Bench A' },
  { ago: 28, exerciseId: EX.bench, weightKg: 85, reps: 8, name: 'Bench B' },
  { ago: 21, exerciseId: EX.bench, weightKg: 90, reps: 6, name: 'Bench C' },
  { ago: 14, exerciseId: EX.bench, weightKg: 95, reps: 5, name: 'Bench D' },
  { ago: 7, exerciseId: EX.bench, weightKg: 100, reps: 5, name: 'Bench E' },
];

/** One diary entry on the day `offset` days from today with explicit stored totals. */
export function diaryEntry(offset: number, totals: Record<string, number>) {
  const dayText = day(offset);
  return {
    id: uuid(),
    foodKey: 'usda:171705',
    source: 'usda' as const,
    name: 'Chicken breast, roasted',
    brand: null,
    qty: 200,
    unit: 'g' as const,
    portionLabel: null,
    per: { amount: 100, unit: 'g' as const, nutrients: { energyKcal: 165, proteinG: 31 } },
    resolvedQty: 200,
    portions: [],
    totals,
    day: dayText,
    loggedAt: localMillis(dayText, 12),
    sectionId: DEFAULT_SECTION_IDS.lunch,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  };
}

/** One water log of `ml` millilitres on the day `offset` days from today. */
export function waterLog(offset: number, ml: number) {
  const dayText = day(offset);
  return {
    id: uuid(),
    day: dayText,
    loggedAt: localMillis(dayText, 10),
    amount: { value: ml, unit: 'ml' as const },
  };
}

/** One entry per day on the `count` days ending `endAgo` days ago. */
export function diaryDays(count: number, totals: Record<string, number>, endAgo = 0) {
  return Array.from({ length: count }, (_, i) => diaryEntry(-(count - 1 - i + endAgo), totals));
}

/** Resolves once the app has stored the exercise catalog (the strength score and exercise page need it). */
export const CATALOG_POLL_SCRIPT = (): Promise<boolean> =>
  new Promise<boolean>((resolve) => {
    const req = indexedDB.open('castiron');
    req.onerror = () => {
      resolve(false);
    };
    req.onsuccess = () => {
      const db = req.result;
      try {
        if (!db.objectStoreNames.contains('meta')) {
          db.close();
          resolve(false);
          return;
        }
        const getReq = db.transaction('meta', 'readonly').objectStore('meta').get('catalog');
        getReq.onsuccess = () => {
          const row = getReq.result as { value?: unknown } | undefined;
          db.close();
          resolve(row?.value != null);
        };
        getReq.onerror = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    };
  });
