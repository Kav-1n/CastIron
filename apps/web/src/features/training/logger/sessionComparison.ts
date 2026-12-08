/**
 * Pure session-comparison logic for TR-15 (`FinishSummarySheet`, `docs/task-specs/CH-1.md`).
 *
 * Compares the finished workout's volume and duration against up to the last 5 completed,
 * non-deleted sessions of the same routine (same `routineId`, else same normalized custom name)
 * that started at or before this session.
 */
import type { Day, ExerciseId, MassUnit, TableRecord } from '@castiron/core/schema';
import { dateFromDay } from '@/lib/dates';
import { formatDuration, formatMass, formatNumber } from '@/lib/format';
import type { ExerciseRecord } from '../data';
import { computeSessionTotals } from '../sessionTotals';

export const SESSION_COMPARISON_MAX_PRIOR = 5;

const DEFAULT_WORKOUT_NAMES = new Set([
  'morning workout',
  'afternoon workout',
  'evening workout',
  'workout',
]);

export const SESSION_COMPARISON_COPY = {
  heading: 'Compared with earlier sessions',
  thisSession: 'This session',
  volumeLabel: 'Volume',
  durationLabel: 'Duration',
  deloadMarker: 'Deload',
  tableColumns: {
    session: 'Session',
    volume: 'Volume',
    duration: 'Duration',
    notes: 'Notes',
  },
  withDeload: (label: string): string => `${label} (Deload)`,
  referencePrevious: (nameLabel: string): string =>
    nameLabel ? `your previous ${nameLabel} session` : 'your previous session',
  referenceAverage: (priorCount: number, nameLabel: string, withVolumeCount?: number): string => {
    const base = nameLabel
      ? `the average of your last ${String(priorCount)} ${nameLabel} sessions`
      : `the average of your last ${String(priorCount)} sessions`;
    if (withVolumeCount !== undefined && withVolumeCount < priorCount) {
      return `${base} (${String(withVolumeCount)} with volume)`;
    }
    return base;
  },
  volumeMatching: (volText: string, ref: string): string => `Volume ${volText}, matching ${ref}.`,
  volumeDelta: (volText: string, absPct: string, dir: 'above' | 'below', ref: string): string =>
    `Volume ${volText}, ${absPct}% ${dir} ${ref}.`,
  volumeOnly: (volText: string): string => `Volume ${volText}.`,
  noVolume: 'No weighted volume in this session.',
  durationMatching: (durText: string, basis: 'previous' | 'average'): string =>
    `Duration ${durText}, matching ${basis}.`,
  durationDelta: (
    durText: string,
    absMin: string,
    dir: 'longer' | 'shorter',
    basis: 'previous' | 'average',
  ): string => `Duration ${durText}, ${absMin} min ${dir} than ${basis}.`,
  durationOnly: (durText: string): string => `Duration ${durText}.`,
  includesDeloads: (count: number): string =>
    count === 1 ? 'Includes 1 deload session.' : `Includes ${String(count)} deload sessions.`,
} as const;

/** Normalizes a workout name for matching: trim, collapse whitespace, case-fold. */
export function normalizeWorkoutName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** True when a workout name is blank or one of the app's default time-of-day names. */
export function isDefaultWorkoutName(name: string): boolean {
  const normalized = normalizeWorkoutName(name);
  return normalized.length === 0 || DEFAULT_WORKOUT_NAMES.has(normalized);
}

/**
 * True when `candidate` belongs to the same routine as `current`:
 * - both have a non-null `routineId` and they match, OR
 * - their normalized names match and the name is not one of the default names.
 */
export function isSameRoutineWorkout(
  current: Pick<TableRecord<'workouts'>, 'routineId' | 'name'>,
  candidate: Pick<TableRecord<'workouts'>, 'routineId' | 'name'>,
): boolean {
  if (
    current.routineId !== null &&
    candidate.routineId !== null &&
    current.routineId === candidate.routineId
  ) {
    return true;
  }
  if (isDefaultWorkoutName(current.name)) return false;
  return normalizeWorkoutName(current.name) === normalizeWorkoutName(candidate.name);
}

export interface ComparisonSessionPoint {
  readonly workoutId: string;
  readonly day: Day;
  readonly startedAt: number;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly isCurrent: boolean;
  readonly isDeload: boolean;
  readonly volumeKg: number | null;
  readonly durationSec: number | null;
}

export interface SessionComparisonModel {
  readonly sessions: readonly ComparisonSessionPoint[];
  readonly hasVolume: boolean;
  readonly hasDuration: boolean;
  readonly summary: string;
}

export interface BuildSessionComparisonInput {
  readonly workout: TableRecord<'workouts'>;
  readonly currentSets: readonly TableRecord<'sets'>[];
  readonly priorWorkouts: readonly TableRecord<'workouts'>[];
  readonly allSets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly bodyweightKgOn: (day: Day) => number | null;
  readonly fallbackEndedAt?: number;
  readonly massUnit: MassUnit;
  readonly locale?: string;
}

function formatShortDate(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(
    dateFromDay(day),
  );
}

function formatFullDate(day: Day, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(dateFromDay(day));
}

function referencePhrase(
  drawnPriorCount: number,
  workoutName: string,
  withVolumeCount?: number,
): string {
  const cleanName = workoutName.trim().replace(/\s+/g, ' ');
  const nameLabel = isDefaultWorkoutName(cleanName) ? '' : cleanName;
  if (drawnPriorCount === 1) {
    return SESSION_COMPARISON_COPY.referencePrevious(nameLabel);
  }
  return SESSION_COMPARISON_COPY.referenceAverage(drawnPriorCount, nameLabel, withVolumeCount);
}

/**
 * Builds the TR-15 session comparison model, or returns `null` when there are no earlier
 * matching sessions or when both volume and duration are unavailable across all sessions.
 */
export function buildSessionComparison(
  input: BuildSessionComparisonInput,
): SessionComparisonModel | null {
  const {
    workout,
    currentSets,
    priorWorkouts,
    allSets,
    exercisesById,
    bodyweightKgOn,
    fallbackEndedAt,
    massUnit,
    locale,
  } = input;

  const matchingPrior = priorWorkouts
    .filter(
      (candidate) =>
        !candidate.deleted &&
        candidate.status === 'completed' &&
        candidate.id !== workout.id &&
        candidate.startedAt <= workout.startedAt &&
        isSameRoutineWorkout(workout, candidate),
    )
    .sort((a, b) => b.startedAt - a.startedAt || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0))
    .slice(0, SESSION_COMPARISON_MAX_PRIOR)
    .reverse();

  if (matchingPrior.length === 0) return null;

  const priorIdSet = new Set(matchingPrior.map((w) => w.id));
  const setsByWorkout = new Map<string, TableRecord<'sets'>[]>();
  for (const s of allSets) {
    if (!priorIdSet.has(s.workoutId)) continue;
    const list = setsByWorkout.get(s.workoutId);
    if (list === undefined) setsByWorkout.set(s.workoutId, [s]);
    else list.push(s);
  }

  const priorPoints: ComparisonSessionPoint[] = matchingPrior.map((w) => {
    const totals = computeSessionTotals(w, setsByWorkout.get(w.id) ?? [], {
      exercisesById,
      bodyweightKgOn,
    });
    const fullDate = formatFullDate(w.day, locale);
    return {
      workoutId: w.id,
      day: w.day,
      startedAt: w.startedAt,
      shortLabel: formatShortDate(w.day, locale),
      fullLabel: w.isDeload ? SESSION_COMPARISON_COPY.withDeload(fullDate) : fullDate,
      isCurrent: false,
      isDeload: w.isDeload,
      volumeKg: totals.volumeKg,
      durationSec: totals.durationSec,
    };
  });

  const currentTotals = computeSessionTotals(workout, currentSets, {
    exercisesById,
    bodyweightKgOn,
    ...(fallbackEndedAt !== undefined ? { fallbackEndedAt } : {}),
  });

  const currentPoint: ComparisonSessionPoint = {
    workoutId: workout.id,
    day: workout.day,
    startedAt: workout.startedAt,
    shortLabel: SESSION_COMPARISON_COPY.thisSession,
    fullLabel: workout.isDeload
      ? SESSION_COMPARISON_COPY.withDeload(SESSION_COMPARISON_COPY.thisSession)
      : SESSION_COMPARISON_COPY.thisSession,
    isCurrent: true,
    isDeload: workout.isDeload,
    volumeKg: currentTotals.volumeKg,
    durationSec: currentTotals.durationSec,
  };

  const sessions: readonly ComparisonSessionPoint[] = [...priorPoints, currentPoint];
  const hasVolume = sessions.some((s) => s.volumeKg !== null);
  const hasDuration = sessions.some((s) => s.durationSec !== null);
  if (!hasVolume && !hasDuration) return null;

  const sentences: string[] = [];
  const fmtMassOpts = { precision: 'load' as const, ...(locale ? { locale } : {}) };

  if (hasVolume && currentPoint.volumeKg !== null) {
    const volText = formatMass(currentPoint.volumeKg, massUnit, fmtMassOpts);
    const priorVols = priorPoints
      .map((p) => p.volumeKg)
      .filter((v): v is number => v !== null && v > 0);
    if (priorVols.length > 0) {
      const avg = priorVols.reduce((sum, v) => sum + v, 0) / priorVols.length;
      const pct = Math.round(((currentPoint.volumeKg - avg) / avg) * 100);
      // Count the sessions drawn on the chart (`priorPoints.length`), noting when fewer had volume.
      const ref = referencePhrase(priorPoints.length, workout.name, priorVols.length);
      if (pct === 0) {
        sentences.push(SESSION_COMPARISON_COPY.volumeMatching(volText, ref));
      } else {
        const absPct = formatNumber(Math.abs(pct), {
          maximumFractionDigits: 0,
          ...(locale ? { locale } : {}),
        });
        sentences.push(
          SESSION_COMPARISON_COPY.volumeDelta(volText, absPct, pct > 0 ? 'above' : 'below', ref),
        );
      }
    } else {
      sentences.push(SESSION_COMPARISON_COPY.volumeOnly(volText));
    }
  } else if (hasVolume) {
    sentences.push(SESSION_COMPARISON_COPY.noVolume);
  }

  if (hasDuration && currentPoint.durationSec !== null) {
    const durText = formatDuration(currentPoint.durationSec, 'summary');
    const priorDurs = priorPoints.map((p) => p.durationSec).filter((v): v is number => v !== null);
    if (priorDurs.length > 0) {
      const avg = priorDurs.reduce((sum, v) => sum + v, 0) / priorDurs.length;
      const diffMin = Math.round((currentPoint.durationSec - avg) / 60);
      const basis: 'previous' | 'average' = priorPoints.length === 1 ? 'previous' : 'average';
      if (diffMin === 0) {
        sentences.push(SESSION_COMPARISON_COPY.durationMatching(durText, basis));
      } else {
        const absMin = formatNumber(Math.abs(diffMin), {
          maximumFractionDigits: 0,
          ...(locale ? { locale } : {}),
        });
        sentences.push(
          SESSION_COMPARISON_COPY.durationDelta(
            durText,
            absMin,
            diffMin > 0 ? 'longer' : 'shorter',
            basis,
          ),
        );
      }
    } else {
      sentences.push(SESSION_COMPARISON_COPY.durationOnly(durText));
    }
  }

  const priorDeloadCount = priorPoints.filter((p) => p.isDeload).length;
  if (priorDeloadCount > 0) {
    sentences.push(SESSION_COMPARISON_COPY.includesDeloads(priorDeloadCount));
  }

  return {
    sessions,
    hasVolume,
    hasDuration,
    summary: sentences.join(' '),
  };
}
