/**
 * Pure data and text-truncation builder for the Workout Share Card (PRD TR-11, WB-1, WB-2).
 *
 * Privacy and Numbers-light invariants:
 * - Includes ONLY workout name, local date, duration, up to 8 exercise names with working-set count
 *   and best set in the user's units, total working sets, and PR count (labelled `"PRs"`, zero emoji).
 * - NEVER reads or emits workout/slot/set notes, body weight (including bodyweight-exercise system load),
 *   energy (kcal/kJ), or readiness.
 */
import {
  toKg,
  toMeters,
  type DistanceUnit,
  type ExerciseId,
  type MassUnit,
  type Measure,
  type TableRecord,
} from '@castiron/core/schema';
import { e1rm, workoutStats, type HistorySet } from '@castiron/core/training';
import { dateFromDay } from '@/lib/dates';
import {
  formatDistance,
  formatDuration,
  formatMass,
  formatMeasureMass,
  formatNumber,
  MINUS_SIGN,
} from '@/lib/format';
import { humanizeExerciseId, type ExerciseRecord } from '../data';
import { SHARE_CARD_COPY } from './copy';

export const SHARE_CARD_MAX_EXERCISES = 8;

export interface ShareCardExerciseRow {
  readonly name: string;
  readonly setCountText: string;
  readonly bestSetText: string;
}

export interface ShareCardData {
  readonly workoutName: string;
  readonly day: string;
  readonly dateText: string;
  readonly durationText: string;
  readonly workingSetCount: number;
  readonly workingSetsText: string;
  readonly prCount: number;
  readonly prsText: string;
  readonly exercises: readonly ShareCardExerciseRow[];
  readonly extraExerciseCount: number;
}

export interface BuildShareCardDataInput {
  readonly workout: Pick<
    TableRecord<'workouts'>,
    'name' | 'day' | 'startedAt' | 'endedAt' | 'exercises'
  >;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, Pick<ExerciseRecord, 'name' | 'loadType'>>;
  readonly prCount: number;
  readonly massUnit: MassUnit;
  readonly distanceUnit?: DistanceUnit;
  readonly locale?: string;
  readonly endedAtFallbackMs?: number;
}

function formatLoadInUserUnit(
  measure: Measure<MassUnit>,
  massUnit: MassUnit,
  locale?: string,
): string {
  if (measure.unit === massUnit) {
    return formatMeasureMass(measure, locale);
  }
  return formatMass(toKg(measure), massUnit, {
    precision: 'load',
    ...(locale ? { locale } : {}),
  });
}

function formatAbsLoadInUserUnit(
  measure: Measure<MassUnit>,
  massUnit: MassUnit,
  locale?: string,
): string {
  const positiveMeasure: Measure<MassUnit> = {
    value: Math.abs(measure.value),
    unit: measure.unit,
  };
  return formatLoadInUserUnit(positiveMeasure, massUnit, locale);
}

function formatReps(reps: number, locale?: string): string {
  return formatNumber(reps, { maximumFractionDigits: 0, ...(locale ? { locale } : {}) });
}

/**
 * Picks and formats the best completed working set for an exercise slot in the user's units.
 * For bodyweight exercises, NEVER computes or reveals user body weight — shows `"BW × reps"`,
 * `"BW +<added> × reps"`, or `"BW −<assist> × reps"` using only external `set.weight`.
 */
function formatBestWorkingSet(
  workingSets: readonly TableRecord<'sets'>[],
  loadType: ExerciseRecord['loadType'] | null,
  massUnit: MassUnit,
  distanceUnit: DistanceUnit,
  locale?: string,
): string {
  if (workingSets.length === 0) return '';

  if (loadType === 'bodyweight') {
    let best = workingSets[0];
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const s of workingSets) {
      const addedKg = s.weight !== null ? toKg(s.weight) : 0;
      const reps = s.reps ?? 0;
      // Rank primarily by external added load (kg), then by reps, then duration.
      const score = addedKg * 1000 + reps + (s.durationSec ?? 0) * 0.01;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (!best) return '';
    const repsStr = best.reps !== null ? formatReps(best.reps, locale) : null;
    if (best.weight !== null && best.weight.value !== 0) {
      const loadStr = formatAbsLoadInUserUnit(best.weight, massUnit, locale);
      const signed =
        best.weight.value > 0
          ? `${SHARE_CARD_COPY.bodyweightPrefix} +${loadStr}`
          : `${SHARE_CARD_COPY.bodyweightPrefix} ${MINUS_SIGN}${loadStr}`;
      return repsStr !== null ? `${signed} × ${repsStr}` : signed;
    }
    if (repsStr !== null) {
      return `${SHARE_CARD_COPY.bodyweightPrefix} × ${repsStr}`;
    }
    if (best.durationSec !== null) {
      return formatDuration(best.durationSec, 'countdown');
    }
    return SHARE_CARD_COPY.bodyweightPrefix;
  }

  let best = workingSets[0];
  let bestRank = Number.NEGATIVE_INFINITY;
  for (const s of workingSets) {
    const extKg = s.weight !== null ? toKg(s.weight) : null;
    const est =
      extKg !== null && extKg > 0
        ? e1rm({ loadKg: extKg, reps: s.reps, rir: s.rir, rpe: s.rpe, kind: s.kind })
        : null;
    let rank: number;
    if (est !== null && Number.isFinite(est) && est > 0) {
      rank = 1_000_000 + est;
    } else if (extKg !== null && extKg > 0 && s.reps !== null && s.reps > 0) {
      rank = 500_000 + extKg * s.reps;
    } else if (extKg !== null && extKg > 0) {
      rank = 100_000 + extKg;
    } else if (s.distance !== null) {
      rank = 50_000 + toMeters(s.distance);
    } else if (s.reps !== null) {
      rank = 10_000 + s.reps;
    } else if (s.durationSec !== null) {
      rank = s.durationSec;
    } else {
      rank = 0;
    }
    if (rank > bestRank) {
      bestRank = rank;
      best = s;
    }
  }
  if (!best) return '';

  if (best.weight !== null && best.weight.value > 0) {
    const loadStr = formatLoadInUserUnit(best.weight, massUnit, locale);
    if (best.reps !== null) {
      return `${loadStr} × ${formatReps(best.reps, locale)}`;
    }
    if (best.durationSec !== null) {
      return `${loadStr} × ${formatDuration(best.durationSec, 'countdown')}`;
    }
    return loadStr;
  }

  if (best.distance !== null) {
    const distStr = formatDistance(toMeters(best.distance), distanceUnit, locale);
    return best.durationSec !== null
      ? `${distStr} · ${formatDuration(best.durationSec, 'countdown')}`
      : distStr;
  }

  if (best.reps !== null) {
    return `${formatReps(best.reps, locale)} reps`;
  }

  if (best.durationSec !== null) {
    return formatDuration(best.durationSec, 'countdown');
  }

  return '';
}

/**
 * Truncates `text` with `"…"` so `measure(result) <= maxWidth`.
 * Always deterministic and safe on empty/very narrow widths.
 */
export function truncateTextByWidth(
  text: string,
  maxWidth: number,
  measure: (candidate: string) => number,
): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length === 0 || maxWidth <= 0) return '';
  if (measure(clean) <= maxWidth) return clean;

  const ellipsis = '…';
  if (measure(ellipsis) > maxWidth) return ellipsis;

  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${clean.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measure(candidate) <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo === 0 ? ellipsis : `${clean.slice(0, lo).trimEnd()}${ellipsis}`;
}

export function buildShareCardData(input: BuildShareCardDataInput): ShareCardData {
  const {
    workout,
    sets,
    exercisesById,
    prCount,
    massUnit,
    distanceUnit = 'km',
    locale,
    endedAtFallbackMs,
  } = input;

  const completedWorking: TableRecord<'sets'>[] = [];
  const workingBySlotKey = new Map<string, TableRecord<'sets'>[]>();

  for (const s of sets) {
    if (s.deleted || s.completedAt === null || s.kind === 'warmup') continue;
    completedWorking.push(s);
    const list = workingBySlotKey.get(s.exerciseKey);
    if (list === undefined) workingBySlotKey.set(s.exerciseKey, [s]);
    else list.push(s);
  }

  // Use core `workoutStats` for duration and working-set count (external load only; no BW).
  const historySets: HistorySet[] = completedWorking.map((s) => ({
    exerciseId: s.exerciseId,
    loadKg: s.weight !== null ? toKg(s.weight) : null,
    reps: s.reps,
    rir: s.rir,
    rpe: s.rpe,
    kind: s.kind,
    completedAt: s.completedAt ?? workout.startedAt,
  }));

  const endedAt = workout.endedAt ?? endedAtFallbackMs ?? workout.startedAt;
  const stats = workoutStats({
    startedAt: workout.startedAt,
    endedAt: Math.max(workout.startedAt, endedAt),
    sets: historySets,
  });

  const durationSec = stats?.durationSec ?? 0;
  const workingSetCount = stats?.workingSetCount ?? completedWorking.length;
  const safePrCount = Math.max(0, Math.floor(prCount));

  const dateText = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dateFromDay(workout.day));

  const allExerciseRows: ShareCardExerciseRow[] = [];
  for (const slot of workout.exercises) {
    const slotWorking = workingBySlotKey.get(slot.key);
    if (!slotWorking || slotWorking.length === 0) continue;
    const ex = exercisesById.get(slot.exerciseId);
    const name = ex?.name ?? humanizeExerciseId(slot.exerciseId);
    const bestSetText = formatBestWorkingSet(
      slotWorking,
      ex?.loadType ?? null,
      massUnit,
      distanceUnit,
      locale,
    );
    allExerciseRows.push({
      name,
      setCountText: SHARE_CARD_COPY.setCount(slotWorking.length),
      bestSetText,
    });
  }

  const shown = allExerciseRows.slice(0, SHARE_CARD_MAX_EXERCISES);
  const extraExerciseCount = Math.max(0, allExerciseRows.length - SHARE_CARD_MAX_EXERCISES);

  return {
    workoutName: workout.name.trim() || 'Workout',
    day: workout.day,
    dateText,
    durationText: formatDuration(durationSec, 'summary'),
    workingSetCount,
    workingSetsText: formatNumber(workingSetCount, {
      maximumFractionDigits: 0,
      ...(locale ? { locale } : {}),
    }),
    prCount: safePrCount,
    prsText: formatNumber(safePrCount, {
      maximumFractionDigits: 0,
      ...(locale ? { locale } : {}),
    }),
    exercises: shown,
    extraExerciseCount,
  };
}
