import { randomUUID } from 'node:crypto';
import { buildSnapshot, type LoggableFood } from '@castiron/core/nutrition';
import {
  DEFAULT_GYM_ID,
  DEFAULT_SECTION_IDS,
  SETTINGS_DEFAULTS,
  SINGLETON_IDS,
  TABLE_NAMES,
  type Hlc,
  type TableName,
} from '@castiron/core/schema';
import { initialClock, stamp, type StampInput } from '@castiron/core/sync';
import type { Page } from '@playwright/test';
import { seedExport, seedRecords, type SeedRecordsInput, type SeedReport } from './seed';

/**
 * Deterministic record builders on top of `@castiron/core` schemas for Q1 journeys.
 * Records are always imported through `seedRecords` / `seedExport` (which call `importData()`, keeping envelopes
 * valid and queuing into the outbox when signed in), never written directly to IndexedDB.
 */

export const SECTION_IDS = DEFAULT_SECTION_IDS;

export const FIXTURE_OATS: LoggableFood = {
  foodKey: 'usda:173904',
  source: 'usda',
  name: 'Cereals, oats, regular and quick, not fortified, dry',
  brand: null,
  per: {
    amount: 100,
    unit: 'g',
    nutrients: { energyKcal: 379, proteinG: 13.15, carbsG: 67.7, fatG: 6.52, fiberG: 10.1 },
  },
  portions: [],
  gPerMl: null,
};

export const FIXTURE_YOGURT: LoggableFood = {
  foodKey: 'usda:2259794',
  source: 'usda',
  name: 'Yogurt, Greek, plain, whole milk',
  brand: null,
  per: {
    amount: 100,
    unit: 'g',
    nutrients: { energyKcal: 93.678, proteinG: 8.779, carbsG: 4.754, fatG: 4.394 },
  },
  portions: [],
  gPerMl: null,
};

export const PINNED_DEFAULT_ISO = '2026-12-06T10:00:00.000Z';

export function utcDay(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(date.getUTCFullYear())}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function localDay(date: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shiftDay(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return utcDay(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days, 12)));
}

export function atUtcHour(day: string, hour = 12, minute = 0): number {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, hour, minute, 0, 0);
}

export function atLocalHour(day: string, hour = 12, minute = 0): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, hour, minute, 0, 0).getTime();
}

/** Pins browser clock to `isoTime` in UTC and returns the parsed `baseDate` and `YYYY-MM-DD` `today`. */
export async function installClock(
  page: Page,
  isoTime = PINNED_DEFAULT_ISO,
): Promise<{ readonly baseDate: Date; readonly today: string }> {
  const baseDate = new Date(isoTime);
  await page.clock.install({ time: baseDate });
  return { baseDate, today: utcDay(baseDate) };
}

/** Reads the browser's current `YYYY-MM-DD` UTC day (for live-server / SW specs that keep real time). */
export async function browserUtcDay(page: Page): Promise<string> {
  return page.evaluate(() => new Date().toISOString().slice(0, 10));
}

export function returningSettings(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const defaults = structuredClone(SETTINGS_DEFAULTS) as Record<string, unknown>;
  return {
    ...defaults,
    id: SINGLETON_IDS.settings,
    onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    ...overrides,
  };
}

export function defaultTargets(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: SINGLETON_IDS.targets,
    mode: 'adaptive',
    goal: 'maintain',
    ratePctPerWeek: 0.5,
    goalWeight: null,
    macros: { preset: 'balanced', custom: null, leanMassMode: false },
    staticExercise: 'palIncludesExercise',
    manual: null,
    checkInWeekday: new Date().getUTCDay(),
    trainingDayShift: { enabled: false, pct: 10 },
    waterMl: 2500,
    belowFloorAck: false,
    ...overrides,
  };
}

export function makeDiaryEntry(
  item: LoggableFood,
  options: {
    readonly id?: string;
    readonly day: string;
    readonly grams: number;
    readonly sectionId?: string | null;
    readonly loggedAt?: number;
  },
): Record<string, unknown> {
  const snapshot = buildSnapshot(item, { qty: options.grams, unit: 'g', portionLabel: null });
  if (snapshot === null) throw new Error(`Cannot build snapshot for ${item.name}`);
  return {
    id: options.id ?? randomUUID(),
    ...snapshot,
    day: options.day,
    loggedAt: options.loggedAt ?? atLocalHour(options.day, 8, 30),
    sectionId: options.sectionId === undefined ? SECTION_IDS.breakfast : options.sectionId,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  };
}

export function makeWaterLog(
  day: string,
  ml: number,
  options: { readonly id?: string; readonly loggedAt?: number } = {},
): Record<string, unknown> {
  return {
    id: options.id ?? randomUUID(),
    day,
    loggedAt: options.loggedAt ?? atLocalHour(day, 10, 0),
    amount: { value: ml, unit: 'ml' },
  };
}

export function makeWeightMetric(
  day: string,
  kg: number,
  options: {
    readonly id?: string;
    readonly loggedAt?: number;
    readonly excludeFromTrend?: boolean;
  } = {},
): Record<string, unknown> {
  return {
    id: options.id ?? randomUUID(),
    kind: 'weight',
    day,
    loggedAt: options.loggedAt ?? atLocalHour(day, 7, 30),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: options.excludeFromTrend ?? false,
  };
}

export function makeCheckIn(
  effectiveFrom: string,
  kcal: number,
  options: {
    readonly id?: string;
    readonly kind?: 'initial' | 'adaptive' | 'static' | 'manual' | 'goalChange';
    readonly goal?: 'lose' | 'maintain' | 'gain' | 'track';
    readonly proteinG?: number;
    readonly fatG?: number;
    readonly carbsG?: number;
  } = {},
): Record<string, unknown> {
  const proteinG = options.proteinG ?? 150;
  const fatG = options.fatG ?? 70;
  const carbsG = options.carbsG ?? Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  return {
    id: options.id ?? randomUUID(),
    effectiveFrom,
    kind: options.kind ?? 'initial',
    goal: options.goal ?? 'maintain',
    targets: {
      energyKcal: kcal,
      proteinG,
      fatG,
      carbsG,
      fiberG: Math.round((kcal / 1000) * 14),
    },
    tdee: null,
    inputs: { ruleVersion: 1 },
    note: '',
  };
}

export interface CompletedWorkoutInput {
  readonly workoutId?: string;
  readonly day: string;
  readonly name: string;
  readonly routineId?: string | null;
  readonly startedAt?: number;
  readonly endedAt?: number;
  readonly exerciseId: string;
  readonly weightKg: number;
  readonly reps: number;
  readonly setCount?: number;
  readonly rir?: number | null;
  readonly readiness?: number | null;
  readonly bodyweightKg?: number | null;
}

/** Builds a completed workout + completed working sets ready for `seedRecords`. */
export function makeCompletedWorkout(input: CompletedWorkoutInput): {
  workout: Record<string, unknown>;
  sets: Record<string, unknown>[];
} {
  const workoutId = input.workoutId ?? randomUUID();
  const exerciseKey = randomUUID();
  const startedAt = input.startedAt ?? atLocalHour(input.day, 17, 0);
  const endedAt = input.endedAt ?? startedAt + 45 * 60_000;
  const setCount = input.setCount ?? 3;

  const plannedSets = Array.from({ length: setCount }, () => ({
    kind: 'working',
    reps: { min: input.reps, max: input.reps },
    load: { value: input.weightKg, unit: 'kg' },
    rir: input.rir ?? null,
    durationSec: null,
    distance: null,
  }));

  const workout: Record<string, unknown> = {
    id: workoutId,
    day: input.day,
    startedAt,
    status: 'completed',
    endedAt,
    name: input.name,
    routineId: input.routineId ?? null,
    programId: null,
    programDayIndex: null,
    isDeload: false,
    notes: '',
    readiness: input.readiness ?? null,
    bodyweight: input.bodyweightKg != null ? { value: input.bodyweightKg, unit: 'kg' } : null,
    exercises: [
      {
        key: exerciseKey,
        exerciseId: input.exerciseId,
        supersetGroup: null,
        restSec: 120,
        notes: '',
        target: { sets: plannedSets, suggestion: null },
      },
    ],
    gymAdapt: null,
  };

  const sets = Array.from({ length: setCount }, (_, idx) => ({
    id: randomUUID(),
    workoutId,
    exerciseKey,
    exerciseId: input.exerciseId,
    order: (idx + 1) * 1000,
    kind: 'working',
    weight: { value: input.weightKg, unit: 'kg' },
    reps: input.reps,
    rir: input.rir ?? null,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: startedAt + (idx + 1) * 5 * 60_000,
    pain: false,
    note: '',
  }));

  return { workout, sets };
}

export { DEFAULT_GYM_ID };

/** Stamps unstamped records into a valid Castiron v1 JSON export object (`format: 'castiron-export'`). */
export function buildCastironExportFile(
  tables: SeedRecordsInput,
  options: { readonly nodeId?: string; readonly nowMs?: number } = {},
): Record<string, unknown> {
  const nodeId = options.nodeId ?? '01e2e5eed0000001';
  const now = options.nowMs ?? Date.UTC(2026, 11, 6, 12, 0, 0);
  let clock: Hlc = initialClock(nodeId);
  const stampedTables: Record<string, unknown[]> = {};

  const knownTables = new Set<string>(TABLE_NAMES);
  for (const [table, rows] of Object.entries(tables)) {
    if (!knownTables.has(table)) {
      throw new Error(`Unknown table in buildCastironExportFile: ${table}`);
    }
    const tableName = table as TableName;
    stampedTables[tableName] = rows.map((row) => {
      const res = stamp(tableName, null, row as StampInput, clock, nodeId, now);
      clock = res.clock;
      return res.record;
    });
  }

  return {
    format: 'castiron-export',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    app: { version: '0.1.0' },
    tables: stampedTables,
  };
}

/** Seeds unstamped records via B4a's `seedRecords` (`importData`) before the first app navigation. */
export async function seedJourney(page: Page, records: SeedRecordsInput): Promise<SeedReport> {
  return seedRecords(page, records);
}

/** Seeds a complete stamped JSON export file via `seedExport` (`importData`). */
export async function seedJourneyExport(page: Page, exportFile: unknown): Promise<SeedReport> {
  return seedExport(page, exportFile);
}
