/**
 * `workoutSummaries` derived cache (ARCHITECTURE §6; Q3-3-14 and the K68 follow-up).
 *
 * One small summary per completed workout: working sets, volume and the number of exercises with a personal record.
 * History and the hub's Recent workouts read it instead of keeping a live `listAll('sets')` each, which re-read every
 * set (about 20,000 on the heavy profile) on every write to any table they observe.
 *
 * The numbers match the finish summary sheet:
 * - working sets: live, completed, non-warm-up sets (what the rows showed before);
 * - volume: `computeSessionTotals` (the CH-1 rule: `null` when no weighted working set exists);
 * - PRs: the length of `workoutPrs(current, previous)`, where previous is every other completed workout that started
 *   at or before this one. Every stat `workoutPrs` compares is a running maximum, so one chronological pass that keeps
 *   each exercise's bests gives the same answer as comparing each workout with its whole past.
 */
import type { Day, ExerciseId, TableRecord } from '@castiron/core/schema';
import {
  CALC_VERSION as TRAINING_CALC_VERSION,
  exerciseStats,
  type HistorySet,
} from '@castiron/core/training';
import { useEffect, useRef } from 'react';
import {
  getDb,
  getDerived,
  listAll,
  listByIndex,
  listCatalogExercises,
  useCatalogStatus,
  useDerived,
  type CastironDb,
  type DerivedState,
} from '@/db';
import {
  buildTrendWeightLookup,
  catalogRowToExercise,
  customRowToExercise,
  type ExerciseRecord,
} from '../data';
import { computeSessionTotals, toWorkoutHistorySets } from '../sessionTotals';

export const WORKOUT_SUMMARIES_KEY = 'workoutSummaries';

/** The tables a summary depends on (the same as `exerciseStats`). */
export const WORKOUT_SUMMARIES_INPUTS = [
  'sets',
  'workouts',
  'customExercises',
  'catalogExercises',
  'bodyMetrics',
] as const;

/** Bumped whenever core training `CALC_VERSION` or this mapping changes. */
export const WORKOUT_SUMMARIES_CALC_VERSION = TRAINING_CALC_VERSION * 1000 + 1;

export interface WorkoutSummary {
  /** Completed, non-warm-up sets. */
  readonly workingSets: number;
  /** Session volume in kg (`computeSessionTotals`), or `null` when no weighted working set exists. */
  readonly volumeKg: number | null;
  /** Exercises with a personal record in this workout (the finish sheet's PR count). */
  readonly prCount: number;
}

export type WorkoutSummaryMap = Readonly<Record<string, WorkoutSummary>>;

interface Bests {
  e1rm: number | null;
  volume: number | null;
  readonly loadAtReps: Map<number, number>;
}

type ExerciseBests = ReturnType<typeof exerciseStats>;

function emptyBests(): Bests {
  return { e1rm: null, volume: null, loadAtReps: new Map() };
}

function maxOrNull(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

function mergeInto(target: Bests, stats: ExerciseBests): void {
  target.e1rm = maxOrNull(target.e1rm, stats.maxE1rmKg);
  target.volume = maxOrNull(target.volume, stats.maxSetVolumeKg);
  for (const { reps, loadKg } of stats.loadAtReps) {
    target.loadAtReps.set(reps, Math.max(target.loadAtReps.get(reps) ?? 0, loadKg));
  }
}

/** `workoutPrs`' test for one exercise: does `current` beat `previous` on load at reps, e1RM or set volume? */
function isPr(current: ExerciseBests, previous: Bests | undefined): boolean {
  const improves = (now: number | null, before: number | null) =>
    now !== null && (before === null || now > before);
  const before = previous ?? emptyBests();
  if (
    current.loadAtReps.some(({ reps, loadKg }) =>
      improves(loadKg, before.loadAtReps.get(reps) ?? null),
    )
  ) {
    return true;
  }
  return (
    improves(current.maxE1rmKg, before.e1rm) || improves(current.maxSetVolumeKg, before.volume)
  );
}

/** Pure computation from already-read rows (used by the derived cache and the tests). */
export function computeWorkoutSummaries(rows: {
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercises: ReadonlyMap<string, ExerciseRecord>;
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
}): WorkoutSummaryMap {
  const { bodyweightKgOn } = buildTrendWeightLookup(rows.bodyMetrics);
  const exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord> = rows.exercises;
  const completed = rows.workouts
    .filter((w) => !w.deleted && w.status === 'completed')
    .sort((a, b) => a.startedAt - b.startedAt);
  const setsByWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const w of completed) setsByWorkout.set(w.id, []);
  for (const s of rows.sets) setsByWorkout.get(s.workoutId)?.push(s);

  const lookup = (day: Day) => bodyweightKgOn(day);
  const out: Record<string, WorkoutSummary> = {};
  const running = new Map<string, Bests>();

  // Workouts that started at the same moment count as each other's past (the finish sheet uses `startedAt <=`), so
  // each group is compared with the bests before it plus the other members, then merged in together.
  for (let start = 0; start < completed.length;) {
    let end = start + 1;
    while (end < completed.length && completed[end]?.startedAt === completed[start]?.startedAt)
      end += 1;
    const group = completed.slice(start, end).map((workout) => {
      const sets = setsByWorkout.get(workout.id) ?? [];
      const history: HistorySet[] = toWorkoutHistorySets(workout, sets, exercisesById, lookup);
      const perExercise = new Map<string, ExerciseBests>();
      for (const id of new Set(history.map((h) => h.exerciseId))) {
        perExercise.set(id, exerciseStats(history, id));
      }
      return { workout, sets, history, perExercise };
    });

    for (const item of group) {
      let prCount = 0;
      for (const [exerciseId, current] of item.perExercise) {
        let previous = running.get(exerciseId);
        if (group.length > 1) {
          const merged = emptyBests();
          if (previous !== undefined) {
            merged.e1rm = previous.e1rm;
            merged.volume = previous.volume;
            for (const [reps, load] of previous.loadAtReps) merged.loadAtReps.set(reps, load);
          }
          for (const other of group) {
            if (other === item) continue;
            const stats = other.perExercise.get(exerciseId);
            if (stats !== undefined) mergeInto(merged, stats);
          }
          previous = merged;
        }
        if (isPr(current, previous)) prCount += 1;
      }
      out[item.workout.id] = {
        workingSets: item.history.filter((h) => h.kind !== 'warmup').length,
        volumeKg: computeSessionTotals(item.workout, item.sets, {
          exercisesById,
          bodyweightKgOn: lookup,
        }).volumeKg,
        prCount,
      };
    }

    for (const item of group) {
      for (const [exerciseId, stats] of item.perExercise) {
        let bests = running.get(exerciseId);
        if (bests === undefined) {
          bests = emptyBests();
          running.set(exerciseId, bests);
        }
        mergeInto(bests, stats);
      }
    }
    start = end;
  }
  return out;
}

/** Reads every input table in its own parallel transaction (K25) and computes the summaries. */
export async function readWorkoutSummaries(db: CastironDb = getDb()): Promise<WorkoutSummaryMap> {
  const [workouts, sets, catalog, custom, bodyMetrics] = await Promise.all([
    listAll('workouts', db),
    listAll('sets', db),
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
  return computeWorkoutSummaries({ workouts, sets, exercises, bodyMetrics });
}

/**
 * Recomputes the summaries now when their inputs changed (a fresh cache comes back as is), for a write made on the
 * screen that shows them: deleting a workout, or its Undo, changes the PR counts of the workouts around it (Q3F-3d
 * m-4). Failures are left to `useDerived`'s own logging; the rows keep their last value.
 */
export async function refreshWorkoutSummaries(): Promise<void> {
  try {
    await getDerived(
      WORKOUT_SUMMARIES_KEY,
      WORKOUT_SUMMARIES_INPUTS,
      WORKOUT_SUMMARIES_CALC_VERSION,
      (db) => readWorkoutSummaries(db),
    );
  } catch {
    // See above.
  }
}

/**
 * The cached summaries, stale-while-revalidate. It recomputes at most once per mount (`revalidateOnWrite: false`,
 * K68), so a write elsewhere (a synced set, a weigh-in) never makes History or the hub re-read every set. The one
 * exception: when a workout on screen has no summary yet (one synced in during the visit), it recomputes once for
 * that set of workouts. An edit to an older workout during the visit shows on the next visit.
 *
 * It also recomputes once when the exercise catalog's release changes during the visit. On a first visit the hub
 * can compute before the catalog has loaded; a bodyweight exercise it doesn't know yet counts only its added load, so
 * without this the hub kept a lower volume than History for the same workout.
 */
export function useWorkoutSummaries(shownIds: readonly string[]): DerivedState<WorkoutSummaryMap> {
  const state = useDerived(
    WORKOUT_SUMMARIES_KEY,
    WORKOUT_SUMMARIES_INPUTS,
    WORKOUT_SUMMARIES_CALC_VERSION,
    (db) => readWorkoutSummaries(db),
    { revalidateOnWrite: false },
  );
  const value = state.value;
  const missing =
    value === undefined ? '' : shownIds.filter((id) => !Object.hasOwn(value, id)).join(',');
  const tried = useRef<string | null>(null);
  const { release } = useCatalogStatus();
  const seenRelease = useRef(release);
  useEffect(() => {
    if (seenRelease.current === release) return;
    seenRelease.current = release;
    // A fresh value comes back from the cache; a stale one (catalog versions changed) is computed once.
    getDerived(
      WORKOUT_SUMMARIES_KEY,
      WORKOUT_SUMMARIES_INPUTS,
      WORKOUT_SUMMARIES_CALC_VERSION,
      (db) => readWorkoutSummaries(db),
    ).catch(() => {
      // The rows keep their last value; `useDerived` logs compute failures of its own.
    });
  }, [release]);
  useEffect(() => {
    if (missing === '' || tried.current === missing) return;
    tried.current = missing;
    getDerived(
      WORKOUT_SUMMARIES_KEY,
      WORKOUT_SUMMARIES_INPUTS,
      WORKOUT_SUMMARIES_CALC_VERSION,
      (db) => readWorkoutSummaries(db),
    ).catch(() => {
      // The rows keep showing their duration; `useDerived` logs compute failures of its own.
    });
  }, [missing]);
  return state;
}
