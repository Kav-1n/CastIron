/**
 * The `weeklyVolume` derived cache's computation (ARCHITECTURE §6, B7b deliverable 2): hard sets per muscle per
 * week (core `weeklyVolume`), the days with a workout, the first workout's time and the trailing 14 days of
 * `MuscleSet`s. Recovery is not cached: it is evaluated at read time (see `freshness.ts`).
 */
import type { Day, Muscle, TableRecord } from '@castiron/core/schema';
import { weeklyVolume, type MuscleSet } from '@castiron/core/training';
import type { CatalogExerciseRow, SettingsValue } from '@/db';
import { addDays, startOfWeek, todayDay, type WeekStart } from '@/lib/dates';

/** Weeks of the cached trailing sets: freshness needs a few days; 14 covers the slowest recovery with margin. */
export const RECENT_DAYS = 14;

export type MuscleTotals = Readonly<Partial<Record<Muscle, number>>>;

export interface WeeklyVolumeValue {
  /** Hard-set totals per muscle, keyed by the week's first day. Only weeks with a counted set are present. */
  readonly weeks: Readonly<Record<string, MuscleTotals>>;
  /** Live completed workouts per day, for the 12-week calendar. */
  readonly workoutDays: Readonly<Record<string, number>>;
  /** Start time of the earliest live completed workout, or `null` with none (the training age's start). */
  readonly firstWorkoutAtMs: number | null;
  /** Completed sets of the last 14 days, for the freshness estimate. */
  readonly recentSets: readonly MuscleSet[];
  readonly weekStart: WeekStart;
  readonly computedOn: Day;
}

export interface WeeklyVolumeRows {
  readonly sets: readonly TableRecord<'sets'>[];
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly catalog: readonly CatalogExerciseRow[];
  readonly custom: readonly TableRecord<'customExercises'>[];
  readonly settings: Pick<SettingsValue, 'training'>;
  readonly today?: Day;
}

interface MuscleShare {
  readonly primary: readonly Muscle[];
  readonly secondary: readonly Muscle[];
}

function muscleLookup(
  catalog: readonly CatalogExerciseRow[],
  custom: readonly TableRecord<'customExercises'>[],
): Map<string, MuscleShare> {
  const map = new Map<string, MuscleShare>();
  for (const row of catalog) {
    map.set(row.id, { primary: row.primaryMuscles, secondary: row.secondaryMuscles });
  }
  for (const row of custom) {
    if (row.deleted) continue;
    map.set(`custom:${row.id}`, {
      primary: row.muscles.primary,
      secondary: row.muscles.secondary,
    });
  }
  return map;
}

export function computeWeeklyVolume(rows: WeeklyVolumeRows): WeeklyVolumeValue {
  const today = rows.today ?? todayDay();
  const weekStart = rows.settings.training.weekStart;
  const shares = muscleLookup(rows.catalog, rows.custom);

  const live = new Map<string, TableRecord<'workouts'>>();
  const workoutDays: Record<string, number> = {};
  let firstWorkoutAtMs: number | null = null;
  for (const w of rows.workouts) {
    if (w.deleted || w.status !== 'completed') continue;
    live.set(w.id, w);
    workoutDays[w.day] = (workoutDays[w.day] ?? 0) + 1;
    if (firstWorkoutAtMs === null || w.startedAt < firstWorkoutAtMs) firstWorkoutAtMs = w.startedAt;
  }

  const byWeek = new Map<Day, MuscleSet[]>();
  const recentFrom = addDays(today, 1 - RECENT_DAYS);
  const recentSets: MuscleSet[] = [];
  for (const set of rows.sets) {
    if (set.deleted || set.completedAt === null) continue;
    const workout = live.get(set.workoutId);
    const share = shares.get(set.exerciseId);
    if (workout === undefined || share === undefined) continue;
    const muscleSet: MuscleSet = {
      kind: set.kind,
      rir: set.rir,
      rpe: set.rpe,
      day: workout.day,
      completedAt: set.completedAt,
      primary: share.primary,
      secondary: share.secondary,
    };
    const week = startOfWeek(workout.day, weekStart);
    const bucket = byWeek.get(week);
    if (bucket) bucket.push(muscleSet);
    else byWeek.set(week, [muscleSet]);
    if (workout.day >= recentFrom) recentSets.push(muscleSet);
  }

  const weeks: Record<string, MuscleTotals> = {};
  for (const [week, sets] of byWeek) {
    const totals = weeklyVolume(sets, week, Number.MAX_SAFE_INTEGER) ?? {};
    if (Object.keys(totals).length > 0) weeks[week] = totals;
  }
  return { weeks, workoutDays, firstWorkoutAtMs, recentSets, weekStart, computedOn: today };
}
