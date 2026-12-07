/**
 * The `strengthHistory` derived cache's computation (ARCHITECTURE §6, B7b deliverable 2): one Strength Score
 * point per week. Pure and non-React. It never re-implements the score: B6a's `toScoredSets` maps records to core
 * `ScoredSet`s and core `strengthScore` evaluates each week.
 */
import type { Anchor, Day, EquationSex, TableRecord } from '@castiron/core/schema';
import { toKg } from '@castiron/core/schema';
import { weightTrend, type WeighIn } from '@castiron/core/body';
import {
  strengthScore,
  type ScoredSet,
  type StrengthLevel,
} from '@castiron/core/training';
import type { CatalogExerciseRow, SettingsValue } from '@/db';
import { addDays, endOfWeek, startOfWeek, todayDay, type WeekStart } from '@/lib/dates';
import {
  toScoredSets,
  type ExerciseInfo,
  type ExercisePrefRecord,
  type WorkoutScoreInfo,
} from '@/features/training';

export const STRENGTH_GROUPS = ['legs', 'back', 'chest', 'shoulders', 'arms'] as const;
export type StrengthGroup = (typeof STRENGTH_GROUPS)[number];

/** Why a week has no score. */
export type StrengthGap = 'noWeighIn' | 'noSex' | 'unavailable';

export interface StrengthPoint {
  /** The last day the week counts (the day before the next week start; today for the current week). */
  readonly weekEnd: Day;
  /** The overall score (0–600), or `null` for a gap week. */
  readonly overall: number | null;
  /** Core `strengthLevel(overall)` at 5/5 groups, otherwise `null` (Building). */
  readonly level: StrengthLevel | null;
  readonly scored: number;
  readonly complete: boolean;
  readonly groups: Readonly<Record<StrengthGroup, number>> | null;
  readonly gap: StrengthGap | null;
}

export interface StrengthLatest {
  readonly weekEnd: Day;
  readonly overall: number | null;
  readonly level: StrengthLevel | null;
  readonly scored: number;
  readonly complete: boolean;
  readonly groups: Readonly<Record<StrengthGroup, number>> | null;
  readonly groupScored: Readonly<Record<StrengthGroup, boolean>> | null;
  readonly anchors: Readonly<Partial<Record<Anchor, number>>>;
  readonly bodyweightKg: number | null;
  readonly gap: StrengthGap | null;
}

export interface StrengthHistoryValue {
  readonly points: readonly StrengthPoint[];
  readonly latest: StrengthLatest | null;
  /** Sets that map to an anchor lift (any day), so the screen can tell "no lifts yet" from "no weigh-in yet". */
  readonly scoredSetCount: number;
  readonly hasWeighIn: boolean;
  readonly equationSex: EquationSex | null;
  readonly weekStart: WeekStart;
  readonly computedOn: Day;
}

export interface StrengthHistoryRows {
  readonly sets: readonly TableRecord<'sets'>[];
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly catalog: readonly CatalogExerciseRow[];
  readonly custom: readonly TableRecord<'customExercises'>[];
  readonly prefs: readonly TableRecord<'exercisePrefs'>[];
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
  readonly settings: Pick<SettingsValue, 'profile' | 'training'>;
  readonly today?: Day;
}

/** The decay window: a set is in a week when `weekEnd − 180 < day ≤ weekEnd` (core `strengthDecay`). */
export const WINDOW_DAYS = 180;

/** The trend weigh-ins as core wants them: live weight rows with a readable value. `excludeFromTrend` is core's. */
export function trendEntries(rows: readonly TableRecord<'bodyMetrics'>[]): WeighIn[] {
  const out: WeighIn[] = [];
  for (const row of rows) {
    if (row.deleted || row.kind !== 'weight') continue;
    const value: unknown = row.measure.value;
    const unit: unknown = row.measure.unit;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    if (unit !== 'kg' && unit !== 'lb') continue;
    out.push({
      day: row.day,
      weightKg: toKg({ value, unit }),
      excludeFromTrend: row.excludeFromTrend,
    });
  }
  return out;
}

/**
 * The trend weight on or before a day, or `null` before the first weigh-in. One filtered trend is the source of
 * both the per-set body weight (`toScoredSets`) and the weekly body weight, so they always agree.
 */
export function strictTrendLookup(entries: readonly WeighIn[]): (day: Day) => number | null {
  const series = weightTrend(entries);
  return (day) => {
    let lo = 0;
    let hi = series.length - 1;
    let found = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((series[mid]?.day ?? '') <= day) {
        found = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    return found < 0 ? null : (series[found]?.trendKg ?? null);
  };
}

/** `ExerciseInfo` for every catalog and custom exercise (custom ones never carry an anchor). */
export function buildExerciseInfo(
  catalog: readonly CatalogExerciseRow[],
  custom: readonly TableRecord<'customExercises'>[],
): Map<string, ExerciseInfo> {
  const map = new Map<string, ExerciseInfo>();
  for (const row of catalog) {
    map.set(row.id, {
      anchor: row.anchor,
      kx: row.kx,
      bodyweightFraction: row.bodyweightFraction,
      equipment: row.equipment,
      loadType: row.loadType,
      unilateral: row.unilateral,
    });
  }
  for (const row of custom) {
    if (row.deleted) continue;
    map.set(`custom:${row.id}`, {
      anchor: null,
      kx: null,
      bodyweightFraction: row.bodyweightFraction,
      equipment: row.equipment,
      loadType: row.loadType,
      unilateral: row.unilateral,
    });
  }
  return map;
}

export function buildWorkoutInfo(
  workouts: readonly TableRecord<'workouts'>[],
): Map<string, WorkoutScoreInfo> {
  const map = new Map<string, WorkoutScoreInfo>();
  for (const w of workouts) {
    map.set(w.id, { day: w.day, status: w.status, bodyweight: w.bodyweight, deleted: w.deleted });
  }
  return map;
}

function emptyGroups(): Record<StrengthGroup, number> {
  return { legs: 0, back: 0, chest: 0, shoulders: 0, arms: 0 };
}

/** The whole history: one point per week from the first scored lift to today, in one sliding-window pass. */
export function computeStrengthHistory(rows: StrengthHistoryRows): StrengthHistoryValue {
  const today = rows.today ?? todayDay();
  const weekStart = rows.settings.training.weekStart;
  const sex = rows.settings.profile.equationSex ?? null;
  const entries = trendEntries(rows.bodyMetrics);
  const bodyweightKgOn = strictTrendLookup(entries);
  const prefs = new Map<string, ExercisePrefRecord>();
  for (const pref of rows.prefs) if (!pref.deleted) prefs.set(pref.exerciseId, pref);

  const scored: ScoredSet[] = toScoredSets(rows.sets, {
    exercises: buildExerciseInfo(rows.catalog, rows.custom),
    prefs,
    bodyweightKgOn,
    workouts: buildWorkoutInfo(rows.workouts),
  });
  scored.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));

  const base = {
    scoredSetCount: scored.length,
    hasWeighIn: entries.some((e) => e.excludeFromTrend !== true),
    equationSex: sex,
    weekStart,
    computedOn: today,
  };
  const first = scored[0];
  if (first === undefined || first.day > today) {
    return { points: [], latest: null, ...base };
  }

  const points: StrengthPoint[] = [];
  let latest: StrengthLatest | null = null;
  let lo = 0;
  let hi = 0;
  for (let w = startOfWeek(first.day, weekStart); w <= today; w = addDays(w, 7)) {
    const lastDay = endOfWeek(w, weekStart);
    const weekEnd = lastDay > today ? today : lastDay;
    // Sets with `day ≤ weekEnd` enter the window; sets 180 or more days old leave it.
    while (hi < scored.length && (scored[hi]?.day ?? '') <= weekEnd) hi += 1;
    const oldest = addDays(weekEnd, 1 - WINDOW_DAYS);
    while (lo < hi && (scored[lo]?.day ?? '') < oldest) lo += 1;

    const bodyweightKg = bodyweightKgOn(weekEnd);
    let gap: StrengthGap | null = null;
    let result: ReturnType<typeof strengthScore> = null;
    if (sex === null || sex === 'neither') gap = 'noSex';
    else if (bodyweightKg === null) gap = 'noWeighIn';
    else {
      result = strengthScore({
        sets: scored.slice(lo, hi),
        today: weekEnd,
        bodyweightKg,
        equationSex: sex,
      });
      if (result === null) gap = 'unavailable';
    }
    points.push({
      weekEnd,
      overall: result?.overall ?? null,
      level: result?.level ?? null,
      scored: result?.coverage.scored ?? 0,
      complete: result?.complete ?? false,
      groups: result ? { ...result.groups } : null,
      gap,
    });
    if (weekEnd === today || addDays(w, 7) > today) {
      latest = {
        weekEnd,
        overall: result?.overall ?? null,
        level: result?.level ?? null,
        scored: result?.coverage.scored ?? 0,
        complete: result?.complete ?? false,
        groups: result ? { ...emptyGroups(), ...result.groups } : null,
        groupScored: result ? { ...result.scored } : null,
        anchors: result ? { ...result.anchors } : {},
        bodyweightKg,
        gap,
      };
    }
  }
  return { points, latest, ...base };
}
