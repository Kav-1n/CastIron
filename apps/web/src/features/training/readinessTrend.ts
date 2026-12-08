/**
 * Readiness trend reader and derived cache for PR-8 (`docs/task-specs/CH-1.md`).
 *
 * Training owns workouts and their volume computation (`sessionTotals.ts`), so Progress reads
 * readiness + session volume through this module rather than computing loads itself.
 *
 * Rules:
 * - Selects up to the last 14 completed, non-deleted workouts with a readiness rating (1–5),
 *   ordered by `startedAt` descending, then returned oldest first.
 * - Reads only what those ≤ 14 workouts need in separate single-store transactions (K25):
 *   workouts via the `status` index, sets per `workoutId`, weight `bodyMetrics`, and only the
 *   referenced catalog/custom exercises.
 * - Volume and duration come from the shared `computeSessionTotals` helper, matching
 *   `FinishSummarySheet` and TR-15 exactly.
 */
import type { Day, ExerciseId, TableRecord } from '@castiron/core/schema';
import { CALC_VERSION as TRAINING_CALC_VERSION } from '@castiron/core/training';
import {
  getCatalogExercises,
  getDb,
  getDerived,
  getRecords,
  listByIndex,
  useDerived,
  type CastironDb,
  type DerivedState,
} from '@/db';
import {
  buildTrendWeightLookup,
  catalogRowToExercise,
  customRecordIdFromExerciseId,
  customRowToExercise,
  type ExerciseRecord,
} from './data';
import type { ReadinessScore } from './progression/copy';
import { computeSessionTotals } from './sessionTotals';

export const READINESS_TREND_KEY = 'readinessTrend';
export const READINESS_TREND_LIMIT = 14;

export const READINESS_TREND_INPUTS = [
  'workouts',
  'sets',
  'bodyMetrics',
  'customExercises',
  'catalogExercises',
] as const;

export const calcVersion = TRAINING_CALC_VERSION * 1000 + 1;

export interface ReadinessTrendEntry {
  readonly workoutId: string;
  readonly day: Day;
  readonly startedAt: number;
  readonly name: string;
  readonly readiness: ReadinessScore;
  readonly volumeKg: number | null;
  readonly durationSec: number | null;
}

function isValidReadiness(value: number | null | undefined): value is ReadinessScore {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5;
}

/**
 * Pure computation of the last 14 completed, non-deleted workouts with a readiness value,
 * oldest first, with volume and duration from `computeSessionTotals`.
 */
export function computeReadinessTrend(rows: {
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
  readonly limit?: number;
}): ReadinessTrendEntry[] {
  const limit = rows.limit ?? READINESS_TREND_LIMIT;

  const selected = rows.workouts
    .filter((w) => !w.deleted && w.status === 'completed' && isValidReadiness(w.readiness))
    .sort((a, b) => b.startedAt - a.startedAt || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0))
    .slice(0, limit)
    .reverse();

  if (selected.length === 0) return [];

  const { bodyweightKgOn } = buildTrendWeightLookup(rows.bodyMetrics);
  const selectedIds = new Set(selected.map((w) => w.id));
  const setsByWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const s of rows.sets) {
    if (!selectedIds.has(s.workoutId)) continue;
    const list = setsByWorkout.get(s.workoutId);
    if (list === undefined) setsByWorkout.set(s.workoutId, [s]);
    else list.push(s);
  }

  return selected.map((workout) => {
    const totals = computeSessionTotals(workout, setsByWorkout.get(workout.id) ?? [], {
      exercisesById: rows.exercisesById,
      bodyweightKgOn,
    });
    return {
      workoutId: workout.id,
      day: workout.day,
      startedAt: workout.startedAt,
      name: workout.name,
      readiness: workout.readiness as ReadinessScore,
      volumeKg: totals.volumeKg,
      durationSec: totals.durationSec,
    };
  });
}

/**
 * Reads only what the last 14 completed workouts with readiness need (K25: separate single-store
 * reads in parallel) and computes the trend entries.
 */
export async function readReadinessTrend(db: CastironDb = getDb()): Promise<ReadinessTrendEntry[]> {
  const completed = await listByIndex('workouts', 'status', { equals: 'completed' }, {}, db);
  const selected = completed
    .filter((w) => !w.deleted && w.status === 'completed' && isValidReadiness(w.readiness))
    .sort((a, b) => b.startedAt - a.startedAt || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0))
    .slice(0, READINESS_TREND_LIMIT)
    .reverse();

  if (selected.length === 0) return [];

  // Read sets for only those <= 14 workouts plus weight metrics in parallel single-store reads.
  const [setsPerWorkout, bodyMetrics] = await Promise.all([
    Promise.all(selected.map((w) => listByIndex('sets', 'workoutId', { equals: w.id }, {}, db))),
    listByIndex(
      'bodyMetrics',
      '[kind+loggedAt]',
      {
        between: [
          ['weight', 0],
          ['weight', Number.MAX_SAFE_INTEGER],
        ],
      },
      {},
      db,
    ),
  ]);

  const flatSets = setsPerWorkout.flat();
  const catalogIds = new Set<string>();
  const customRecordIds = new Set<string>();
  for (const s of flatSets) {
    if (s.deleted || s.completedAt === null) continue;
    const customId = customRecordIdFromExerciseId(s.exerciseId);
    if (customId !== null) customRecordIds.add(customId);
    else catalogIds.add(s.exerciseId);
  }

  const [catalogRows, customRows] = await Promise.all([
    catalogIds.size > 0 ? getCatalogExercises([...catalogIds], db) : Promise.resolve([]),
    customRecordIds.size > 0
      ? getRecords('customExercises', [...customRecordIds], db)
      : Promise.resolve([]),
  ]);

  const exercisesById = new Map<ExerciseId, ExerciseRecord>();
  for (const row of catalogRows) {
    if (row) exercisesById.set(row.id, catalogRowToExercise(row));
  }
  for (const row of customRows) {
    if (row) {
      const ex = customRowToExercise(row);
      exercisesById.set(ex.id, ex);
    }
  }

  return computeReadinessTrend({
    workouts: selected,
    sets: flatSets,
    exercisesById,
    bodyMetrics,
  });
}

/** Reads the cached readiness trend outside React. */
export async function getReadinessTrend(
  db: CastironDb = getDb(),
): Promise<readonly ReadinessTrendEntry[]> {
  return getDerived(
    READINESS_TREND_KEY,
    READINESS_TREND_INPUTS,
    calcVersion,
    (d) => readReadinessTrend(d),
    db,
  );
}

/** Stale-while-revalidate React hook returning the last 14 readiness sessions (oldest first). */
export function useReadinessTrend(): DerivedState<readonly ReadinessTrendEntry[]> {
  return useDerived(READINESS_TREND_KEY, READINESS_TREND_INPUTS, calcVersion, (db) =>
    readReadinessTrend(db),
  );
}
