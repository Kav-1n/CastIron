/**
 * `exerciseStats` derived cache (ARCHITECTURE §6, B6a deliverable 15).
 *
 * Computes per-exercise best e1RM, PRs (max load, load at reps, reps at load, e1RM, max set volume),
 * last completed timestamp, and last 3 completed sessions from `sets`, `workouts`, `customExercises`,
 * `catalogExercises`, and `bodyMetrics` (K25: each store read in its own parallel transaction).
 *
 * Rules:
 * - Only live, completed sets belonging to live, `completed` workouts count.
 * - Warm-ups, discarded/deleted/active workouts and orphan sets are ignored.
 * - Bodyweight sets whose workout has `bodyweight: null` resolve trend weight on `workout.day`
 *   from `bodyMetrics`; if no weigh-in exists at all, load-based stats are skipped while session
 *   history / `lastCompletedAt` still records.
 */
import {
  type Day,
  type ExerciseId,
  type MassUnit,
  type Measure,
  type TableRecord,
} from '@castiron/core/schema';
import {
  CALC_VERSION as TRAINING_CALC_VERSION,
  exerciseStats as computeCoreExerciseStats,
  type HistorySet,
} from '@castiron/core/training';
import { lbToKg } from '@castiron/core/units';
import {
  getCatalogExercise,
  getDb,
  getDerived,
  getRecord,
  getRecords,
  listAll,
  listAllPaged,
  listByIndex,
  listCatalogExercises,
  useDerived,
  type CastironDb,
  type DerivedState,
  type UseDerivedOptions,
} from '@/db';
import {
  buildTrendWeightLookup,
  catalogRowToExercise,
  customRecordIdFromExerciseId,
  customRowToExercise,
  exerciseToInfo,
  type ExerciseRecord,
} from './data';
import { resolveSetLoadKg } from './strength';

export const EXERCISE_STATS_KEY = 'exerciseStats';

export const EXERCISE_STATS_INPUTS = [
  'sets',
  'workouts',
  'customExercises',
  'catalogExercises',
  'bodyMetrics',
] as const;

/**
 * Bumped whenever core training `CALC_VERSION` or this mapping changes.
 */
export const calcVersion = TRAINING_CALC_VERSION * 1000 + 1;

export interface SessionSetSummary {
  readonly weight: Measure<MassUnit> | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly rpe: number | null;
  readonly durationSec: number | null;
  readonly distance: TableRecord<'sets'>['distance'];
  readonly kind: TableRecord<'sets'>['kind'];
}

export interface ExerciseSessionSummary {
  readonly workoutId: string;
  readonly workoutName: string;
  readonly day: Day;
  readonly startedAt: number;
  readonly sets: readonly SessionSetSummary[];
}

export interface ExerciseStatsRecord {
  readonly exerciseId: ExerciseId;
  readonly maxLoadKg: number | null;
  readonly maxE1rmKg: number | null;
  readonly maxSetVolumeKg: number | null;
  readonly lastCompletedAt: number | null;
  readonly repsAtLoad: readonly { readonly loadKg: number; readonly reps: number }[];
  readonly loadAtReps: readonly { readonly reps: number; readonly loadKg: number }[];
  /** Up to the 3 most recent completed sessions containing this exercise (newest first). */
  readonly recentSessions: readonly ExerciseSessionSummary[];
}

export type ExerciseStatsMap = Readonly<Record<string, ExerciseStatsRecord>>;

/** Pure computation of all exercise stats from already-read rows (used by derived cache and tests). */
export function computeAllExerciseStats(rows: {
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercises: ReadonlyMap<string, ExerciseRecord>;
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
}): ExerciseStatsMap {
  const completedWorkouts = new Map<string, TableRecord<'workouts'>>();
  for (const w of rows.workouts) {
    if (!w.deleted && w.status === 'completed') {
      completedWorkouts.set(w.id, w);
    }
  }

  const { bodyweightKgOn } = buildTrendWeightLookup(rows.bodyMetrics);

  // Group valid completed sets by exerciseId.
  const historyByExercise = new Map<string, HistorySet[]>();
  const sessionsByExercise = new Map<string, Map<string, TableRecord<'sets'>[]>>();

  for (const set of rows.sets) {
    if (set.deleted || set.completedAt === null) continue;
    const workout = completedWorkouts.get(set.workoutId);
    if (workout === undefined) continue;

    // Exclude warm-ups from stats and recent working-set summaries.
    if (set.kind === 'warmup') continue;

    const ex = rows.exercises.get(set.exerciseId);
    const bwKg =
      workout.bodyweight !== null
        ? workout.bodyweight.unit === 'kg'
          ? workout.bodyweight.value
          : lbToKg(workout.bodyweight.value)
        : bodyweightKgOn(workout.day);

    let loadKg: number | null = null;
    if (ex !== undefined) {
      loadKg = resolveSetLoadKg(set, exerciseToInfo(ex), bwKg, {
        doublePerHandDumbbell: false,
      });
    } else if (set.weight !== null) {
      const raw = set.weight.unit === 'kg' ? set.weight.value : lbToKg(set.weight.value);
      loadKg = Number.isFinite(raw) && raw > 0 ? raw : null;
    }

    const list = historyByExercise.get(set.exerciseId);
    const hSet: HistorySet = {
      exerciseId: set.exerciseId,
      loadKg,
      reps: set.reps,
      rir: set.rir,
      rpe: set.rpe,
      kind: set.kind,
      completedAt: set.completedAt,
    };
    if (list === undefined) historyByExercise.set(set.exerciseId, [hSet]);
    else list.push(hSet);

    let workoutMap = sessionsByExercise.get(set.exerciseId);
    if (workoutMap === undefined) {
      workoutMap = new Map();
      sessionsByExercise.set(set.exerciseId, workoutMap);
    }
    const wSets = workoutMap.get(workout.id);
    if (wSets === undefined) workoutMap.set(workout.id, [set]);
    else wSets.push(set);
  }

  const out: Record<string, ExerciseStatsRecord> = {};
  for (const [exerciseId, hSets] of historyByExercise) {
    const core = computeCoreExerciseStats(hSets, exerciseId);
    const workoutMap = sessionsByExercise.get(exerciseId);
    const recentSessions: ExerciseSessionSummary[] = [];

    if (workoutMap !== undefined) {
      const sorted = [...workoutMap.entries()]
        .map(([workoutId, sets]) => ({
          workout: completedWorkouts.get(workoutId) as TableRecord<'workouts'>,
          sets: [...sets].sort((a, b) => a.order - b.order),
        }))
        .sort((a, b) => b.workout.startedAt - a.workout.startedAt)
        .slice(0, 3);

      for (const item of sorted) {
        recentSessions.push({
          workoutId: item.workout.id,
          workoutName: item.workout.name,
          day: item.workout.day,
          startedAt: item.workout.startedAt,
          sets: item.sets.map((s) => ({
            weight: s.weight,
            reps: s.reps,
            rir: s.rir,
            rpe: s.rpe,
            durationSec: s.durationSec,
            distance: s.distance,
            kind: s.kind,
          })),
        });
      }
    }

    out[exerciseId] = {
      exerciseId,
      maxLoadKg: core.maxLoadKg,
      maxE1rmKg: core.maxE1rmKg,
      maxSetVolumeKg: core.maxSetVolumeKg,
      lastCompletedAt: core.lastCompletedAt,
      repsAtLoad: core.repsAtLoad,
      loadAtReps: core.loadAtReps,
      recentSessions,
    };
  }

  return out;
}

/**
 * Reads every input table in its own parallel transaction (K25) and computes `exerciseStats`. `sets` is read in short
 * pages, so a ticked set's save on the logger never waits behind the whole table (PERF-K96b); `getDerived` stores a
 * value read across a write as stale.
 */
export async function readAllExerciseStats(db: CastironDb = getDb()): Promise<ExerciseStatsMap> {
  const [workouts, sets, catalog, custom, bodyMetrics] = await Promise.all([
    listAll('workouts', db),
    listAllPaged('sets', db),
    listCatalogExercises(db),
    listAll('customExercises', db),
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

  const exercises = new Map<string, ExerciseRecord>();
  for (const row of catalog) exercises.set(row.id, catalogRowToExercise(row));
  for (const row of custom) {
    const ex = customRowToExercise(row);
    exercises.set(ex.id, ex);
  }

  return computeAllExerciseStats({ workouts, sets, exercises, bodyMetrics });
}

/**
 * The stats of one exercise, read through the `[exerciseId+completedAt]` index (an unfinished set has no key) instead
 * of the whole `sets` table. Equal to `readAllExerciseStats()[exerciseId] ?? null` for the same data: the computation
 * groups by exercise, and the sets are put in the same id order as `listAll` (PERF-K96b round 2). It reads only this
 * exercise's catalog or custom row and the workouts of its sets, so the recompute that a catalog swap starts (the
 * logger's inspector) reads neither the whole catalog nor the whole `workouts` table (PERF-K96d).
 */
export async function readExerciseStats(
  exerciseId: string,
  db: CastironDb = getDb(),
): Promise<ExerciseStatsRecord | null> {
  const customId = customRecordIdFromExerciseId(exerciseId);
  const [sets, exercise, bodyMetrics] = await Promise.all([
    listByIndex(
      'sets',
      '[exerciseId+completedAt]',
      {
        between: [
          [exerciseId, 0],
          [exerciseId, Number.MAX_SAFE_INTEGER],
        ],
      },
      {},
      db,
    ),
    // Only this exercise's row: a catalog swap re-runs this compute, and it must not read the whole catalog or the
    // whole history (PERF-K96d).
    customId === null
      ? getCatalogExercise(exerciseId, db).then((row) =>
          row === undefined ? undefined : catalogRowToExercise(row),
        )
      : getRecord('customExercises', customId, db).then((row) =>
          row === undefined ? undefined : customRowToExercise(row),
        ),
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
  sets.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  // The workouts of these sets only, by id, instead of the whole `workouts` table.
  const workoutIds = [...new Set(sets.map((s) => s.workoutId))];
  const workouts = (await getRecords('workouts', workoutIds, db)).filter(
    (w): w is TableRecord<'workouts'> => w !== undefined,
  );

  const exercises = new Map<string, ExerciseRecord>();
  if (exercise !== undefined) exercises.set(exercise.id, exercise);

  const all = computeAllExerciseStats({ workouts, sets, exercises, bodyMetrics });
  return Object.hasOwn(all, exerciseId) ? (all[exerciseId] ?? null) : null;
}

/** The derived-cache key of {@link readExerciseStats}. */
export function exerciseStatsKey(exerciseId: string): string {
  return `${EXERCISE_STATS_KEY}:${exerciseId}`;
}

/**
 * Reads cached `exerciseStats` outside React.
 * When `exerciseId` is passed, returns that exercise's stats (or `null` when none);
 * when omitted, returns the full `ExerciseStatsMap`.
 */
export async function getExerciseStats(
  exerciseId: string,
  db?: CastironDb,
): Promise<ExerciseStatsRecord | null>;
export async function getExerciseStats(
  exerciseId?: undefined,
  db?: CastironDb,
): Promise<ExerciseStatsMap>;
export async function getExerciseStats(
  exerciseId?: string,
  db: CastironDb = getDb(),
): Promise<ExerciseStatsRecord | null | ExerciseStatsMap> {
  const all = await getDerived(
    EXERCISE_STATS_KEY,
    EXERCISE_STATS_INPUTS,
    calcVersion,
    (d) => readAllExerciseStats(d),
    db,
  );
  if (exerciseId === undefined) return all;
  return Object.hasOwn(all, exerciseId) ? (all[exerciseId] ?? null) : null;
}

/**
 * Stale-while-revalidate React hook for `exerciseStats`.
 * When `exerciseId` is passed, returns that exercise's stats from {@link readExerciseStats}, cached under its own
 * key, so a screen that shows one exercise (the logger's inspector) never reads the whole `sets` table (PERF-K96b);
 * when omitted, returns the full `ExerciseStatsMap`.
 */
export function useExerciseStats(
  exerciseId: string,
  options?: UseDerivedOptions,
): DerivedState<ExerciseStatsRecord | null>;
export function useExerciseStats(): DerivedState<ExerciseStatsMap>;
export function useExerciseStats(
  exerciseId?: string,
  options: UseDerivedOptions = {},
): DerivedState<ExerciseStatsRecord | null> | DerivedState<ExerciseStatsMap> {
  const one = exerciseId !== undefined;
  const state = useDerived<ExerciseStatsRecord | null | ExerciseStatsMap>(
    one ? exerciseStatsKey(exerciseId) : EXERCISE_STATS_KEY,
    EXERCISE_STATS_INPUTS,
    calcVersion,
    (db) => (one ? readExerciseStats(exerciseId, db) : readAllExerciseStats(db)),
    options,
  );
  return state as DerivedState<ExerciseStatsRecord | null> | DerivedState<ExerciseStatsMap>;
}
