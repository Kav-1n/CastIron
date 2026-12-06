/**
 * The browser entry of the Playwright query-budget check (`e2e/db-perf.spec.ts`, ARCHITECTURE §16). The spec bundles
 * this file on demand and serves it from the app's origin, so nothing here ships in the app bundle.
 *
 * It seeds the heavy profile (`seed.ts`) into this context's database and times the five budget queries through the
 * same read helpers features use. Test-only. Never imported by production code.
 */
import Dexie from 'dexie';
import { addDays } from '@castiron/core/schema';
import { openDb } from '../open.ts';
import { listByDay, listByDayRange, listByIndex } from '../read/records.ts';
import { seedHeavyProfile, type SeedOptions, type SeedResult } from './seed.ts';

/** The §16 budget queries. */
export const BUDGET_QUERIES = [
  'diaryOfDay',
  'setsOfWorkout',
  'diaryLast7Days',
  'latestBodyMetric',
  'setsOfExerciseByDate',
] as const;

export type BudgetQuery = (typeof BUDGET_QUERIES)[number];

/**
 * Measured and reported, but outside the 50 ms budget: a whole exercise history in one read. No screen does that
 * (the Previous column reads the last session, history pages read a page, all-time stats come from `exerciseStats`),
 * so it is tracked only to see how a full scan scales.
 */
export const REFERENCE_QUERIES = ['setsOfExerciseAllTime'] as const;

export type ReferenceQuery = (typeof REFERENCE_QUERIES)[number];

/** Sets per page of an exercise history (the `setsOfExerciseByDate` budget query). */
export const EXERCISE_HISTORY_PAGE = 100;

export interface QueryTiming {
  readonly query: BudgetQuery | ReferenceQuery;
  /** Whether the query is held to the 50 ms p95 budget. */
  readonly budgeted: boolean;
  /** Rows the query returned (to show it did real work). */
  readonly rows: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
}

export interface MeasureResult {
  readonly seed: SeedResult;
  readonly seedMs: number;
  readonly runs: number;
  readonly timings: readonly QueryTiming[];
}

export interface MeasureOptions extends SeedOptions {
  /** Timed runs per query. Default 40. */
  readonly runs?: number;
}

/** The nearest-rank percentile `p` (0–100) of `samples`. */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return Number.NaN;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[rank - 1] ?? Number.NaN;
}

function budgetQueries(
  seed: SeedResult,
): Record<BudgetQuery | ReferenceQuery, () => Promise<readonly unknown[]>> {
  const { day, workoutId, exerciseId } = seed.sample;
  const exerciseRange = {
    between: [
      [exerciseId, Dexie.minKey],
      [exerciseId, Dexie.maxKey],
    ],
  } as const;
  return {
    diaryOfDay: () => listByDay('diaryEntries', day),
    setsOfWorkout: () => listByIndex('sets', 'workoutId', { equals: workoutId }),
    diaryLast7Days: () => listByDayRange('diaryEntries', addDays(seed.to, -6), seed.to),
    latestBodyMetric: () =>
      listByIndex(
        'bodyMetrics',
        '[kind+loggedAt]',
        {
          between: [
            ['weight', Dexie.minKey],
            ['weight', Dexie.maxKey],
          ],
        },
        { reverse: true, limit: 1 },
      ),
    // The newest page of one exercise's history, in completedAt order (newest first).
    setsOfExerciseByDate: () =>
      listByIndex('sets', '[exerciseId+completedAt]', exerciseRange, {
        reverse: true,
        limit: EXERCISE_HISTORY_PAGE,
      }),
    setsOfExerciseAllTime: () => listByIndex('sets', '[exerciseId+completedAt]', exerciseRange),
  };
}

let lastQueries: Record<BudgetQuery | ReferenceQuery, () => Promise<readonly unknown[]>> | null =
  null;

async function measure(
  queries: Record<BudgetQuery | ReferenceQuery, () => Promise<readonly unknown[]>>,
  runs: number,
): Promise<QueryTiming[]> {
  const timings: QueryTiming[] = [];
  for (const query of [...BUDGET_QUERIES, ...REFERENCE_QUERIES]) {
    const run = queries[query];
    const samples: number[] = [];
    let rows = 0;
    for (let i = 0; i < runs; i += 1) {
      const start = performance.now();
      const result = await run();
      samples.push(performance.now() - start);
      rows = result.length;
    }
    timings.push({
      query,
      budgeted: (BUDGET_QUERIES as readonly string[]).includes(query),
      rows,
      p50Ms: percentile(samples, 50),
      p95Ms: percentile(samples, 95),
      maxMs: Math.max(...samples),
    });
  }
  return timings;
}

/** Seeds the heavy profile into this context's (empty) database, then times each budget query `runs` times. */
export async function seedAndMeasure(options: MeasureOptions = {}): Promise<MeasureResult> {
  const { runs = 40, ...seedOptions } = options;
  const db = await openDb();
  const seedStart = performance.now();
  const seed = await seedHeavyProfile(seedOptions, db);
  const seedMs = performance.now() - seedStart;
  const queries = budgetQueries(seed);
  lastQueries = queries;
  return { seed, seedMs, runs, timings: await measure(queries, runs) };
}

/**
 * Times the queries again on the profile the last {@link seedAndMeasure} seeded. The spec uses it when a round ran
 * over budget, because other test workers share the CPU: contention only ever adds time.
 */
export async function measureAgain(runs = 40): Promise<QueryTiming[]> {
  if (lastQueries === null) throw new Error('seedAndMeasure has not run');
  return measure(lastQueries, runs);
}
