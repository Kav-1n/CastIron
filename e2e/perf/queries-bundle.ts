import { join } from 'node:path';
import { build } from 'vite';

/**
 * Shared Vite IIFE bundler for Q4's heavy-profile query and interaction benchmarks
 * (`e2e/perf/queries.perf.ts` and `e2e/perf/interactions.perf.ts`).
 *
 * Uses a virtual entry resolved under `apps/web` (`mode: 'production'`) so `e2e/tsconfig.json`
 * never pulls Vite-typed `apps/web/src/**` modules directly, and nothing ships in the app bundle.
 */

const WEB_ROOT = join(process.cwd(), 'apps', 'web');
const VIRTUAL_ID = 'virtual:q4-queries-entry';
const RESOLVED_VIRTUAL_ID = `\0${VIRTUAL_ID}`;

export interface Q4QueryTiming {
  readonly query: string;
  readonly category: 'b4a-budget' | 'today-diary-budget' | 'reference';
  readonly budgeted: boolean;
  readonly rows: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly meanMs: number;
}

export interface Q4QueriesResult {
  readonly seed: {
    readonly counts: Readonly<Record<string, number>>;
    readonly from: string;
    readonly to: string;
    readonly sample: {
      readonly day: string;
      readonly workoutId: string;
      readonly exerciseId: string;
    };
  };
  readonly seedMs: number;
  readonly runs: number;
  readonly timings: readonly Q4QueryTiming[];
}

const VIRTUAL_ENTRY_SOURCE = `
import Dexie from 'dexie';
import { addDays } from '@castiron/core/schema';
import { getNutritionDaily } from '@/db/derived/nutritionDaily.ts';
import { openDb } from '@/db/open.ts';
import { listByDay, listByDayRange, listByIndex } from '@/db/read/records.ts';
import { getSettings, getTargets } from '@/db/read/settings.ts';
import { getDayTargets } from '@/db/targets.ts';
import { seedHeavyProfile } from '@/db/testing/seed.ts';

function percentile(samples, p) {
  if (samples.length === 0) return Number.NaN;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return Number((sorted[rank - 1] ?? Number.NaN).toFixed(2));
}

export async function seedHeavyOnly() {
  const db = await openDb();
  const start = performance.now();
  const seed = await seedHeavyProfile({ validate: false }, db);
  const seedMs = Number((performance.now() - start).toFixed(1));
  return { seed, seedMs };
}

export async function seedAndMeasureAll(runs = 50) {
  const db = await openDb();
  const seedStart = performance.now();
  const seed = await seedHeavyProfile({ validate: false }, db);
  const seedMs = Number((performance.now() - seedStart).toFixed(1));

  const { day, workoutId, exerciseId } = seed.sample;
  const weekFrom = addDays(seed.to, -6);
  const exerciseRange = {
    between: [
      [exerciseId, Dexie.minKey],
      [exerciseId, Dexie.maxKey],
    ],
  };

  // Warm the derived nutritionDaily cache once for steady-state Today/diary reads.
  await getNutritionDaily(weekFrom, seed.to);

  const specs = [
    {
      query: 'diaryOfDay',
      category: 'b4a-budget',
      budgeted: true,
      run: async () => (await listByDay('diaryEntries', day)).length,
    },
    {
      query: 'setsOfWorkout',
      category: 'b4a-budget',
      budgeted: true,
      run: async () => (await listByIndex('sets', 'workoutId', { equals: workoutId })).length,
    },
    {
      query: 'diaryLast7Days',
      category: 'b4a-budget',
      budgeted: true,
      run: async () => (await listByDayRange('diaryEntries', weekFrom, seed.to)).length,
    },
    {
      query: 'latestBodyMetric',
      category: 'b4a-budget',
      budgeted: true,
      run: async () =>
        (
          await listByIndex(
            'bodyMetrics',
            '[kind+loggedAt]',
            {
              between: [
                ['weight', Dexie.minKey],
                ['weight', Dexie.maxKey],
              ],
            },
            { reverse: true, limit: 1 },
          )
        ).length,
    },
    {
      query: 'setsOfExerciseByDate',
      category: 'b4a-budget',
      budgeted: true,
      run: async () =>
        (
          await listByIndex('sets', '[exerciseId+completedAt]', exerciseRange, {
            reverse: true,
            limit: 100,
          })
        ).length,
    },
    {
      query: 'todayWaterLogs',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => (await listByDay('waterLogs', day)).length,
    },
    {
      query: 'todayDayStatus',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => (await listByDay('dayStatus', day)).length,
    },
    {
      query: 'todayDayTargets',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => ((await getDayTargets(day)) ? 1 : 0),
    },
    {
      query: 'todayNutritionDailyCached',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => (await getNutritionDaily(weekFrom, seed.to)).length,
    },
    {
      query: 'todayActiveWorkouts',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => (await listByIndex('workouts', 'status', { equals: 'active' })).length,
    },
    {
      query: 'todaySettingsAndTargets',
      category: 'today-diary-budget',
      budgeted: true,
      run: async () => {
        const [s, t] = await Promise.all([getSettings(), getTargets()]);
        return (s ? 1 : 0) + (t ? 1 : 0);
      },
    },
    {
      query: 'setsOfExerciseAllTime',
      category: 'reference',
      budgeted: false,
      run: async () => (await listByIndex('sets', '[exerciseId+completedAt]', exerciseRange)).length,
    },
  ];

  const timings = [];
  for (const spec of specs) {
    const samples = [];
    let rows = 0;
    for (let i = 0; i < runs; i += 1) {
      const start = performance.now();
      rows = await spec.run();
      samples.push(performance.now() - start);
    }
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    timings.push({
      query: spec.query,
      category: spec.category,
      budgeted: spec.budgeted,
      rows,
      p50Ms: percentile(samples, 50),
      p95Ms: percentile(samples, 95),
      maxMs: Number(Math.max(...samples).toFixed(2)),
      meanMs: Number(mean.toFixed(2)),
    });
  }

  return { seed, seedMs, runs, timings };
}
`;

let cachedBundle: Promise<string> | null = null;

export function bundleQ4QueriesEntry(): Promise<string> {
  cachedBundle ??= (async () => {
    const result = await build({
      configFile: false,
      root: WEB_ROOT,
      publicDir: false,
      logLevel: 'error',
      mode: 'production',
      define: {
        'process.env.NODE_ENV': '"production"',
      },
      resolve: { alias: { '@': join(WEB_ROOT, 'src') } },
      plugins: [
        {
          name: 'q4-virtual-queries-entry',
          resolveId(id) {
            if (id === VIRTUAL_ID || id.endsWith(VIRTUAL_ID)) return RESOLVED_VIRTUAL_ID;
            return null;
          },
          load(id) {
            if (id === RESOLVED_VIRTUAL_ID) return VIRTUAL_ENTRY_SOURCE;
            return null;
          },
        },
      ],
      build: {
        write: false,
        minify: true,
        target: 'es2022',
        lib: {
          entry: VIRTUAL_ID,
          formats: ['iife'],
          name: 'castironQ4Queries',
          fileName: () => 'q4-queries.js',
        },
      },
    });
    const outputs = (Array.isArray(result) ? result : [result]) as unknown[];
    for (const output of outputs) {
      const files =
        (output as { output?: readonly { type: string; code?: string }[] }).output ?? [];
      const chunk = files.find((file) => file.type === 'chunk' && typeof file.code === 'string');
      if (chunk?.code !== undefined) return chunk.code;
    }
    throw new Error('vite build produced no chunk for virtual:q4-queries-entry');
  })();
  return cachedBundle;
}
