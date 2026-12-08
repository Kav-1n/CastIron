/** Pure view helpers for the volume and freshness screens. */
import { MUSCLES, type Muscle } from '@castiron/core/schema';
import { addDays, dateFromDay, startOfWeek, type Day, type WeekStart } from '@/lib/dates';
import { COPY, MUSCLE_NAMES } from '../copy';
import {
  TARGET_BAND,
  bucketHeat,
  freshnessBucket,
  inTargetBand,
  volumeBucket,
  type VolumeBucket,
} from './buckets';
import type { WeeklyVolumeValue } from './weeklyVolumeCompute';

export interface MuscleRow {
  readonly muscle: Muscle;
  readonly name: string;
  /** Hard sets (a secondary muscle counts 0.5). */
  readonly sets: number;
  readonly bucket: VolumeBucket;
  /** `below`, `in` or `above` the marked 6–20 band; `none` with no sets. */
  readonly band: 'none' | 'below' | 'in' | 'above';
}

export function bandOf(sets: number): MuscleRow['band'] {
  if (!(sets > 0)) return 'none';
  if (sets < TARGET_BAND.from) return 'below';
  return inTargetBand(sets) ? 'in' : 'above';
}

/** The 17 muscles for one week (the week's first day), in `MUSCLES` order. */
export function weekRows(value: Pick<WeeklyVolumeValue, 'weeks'>, week: Day): MuscleRow[] {
  const totals = Object.hasOwn(value.weeks, week) ? (value.weeks[week] ?? {}) : {};
  return MUSCLES.map((muscle) => {
    const sets = totals[muscle] ?? 0;
    return {
      muscle,
      name: MUSCLE_NAMES[muscle],
      sets,
      bucket: volumeBucket(sets),
      band: bandOf(sets),
    };
  });
}

export function totalSets(rows: readonly MuscleRow[]): number {
  return rows.reduce((sum, row) => sum + row.sets, 0);
}

export function musclesInBand(rows: readonly MuscleRow[]): number {
  return rows.filter((row) => row.band === 'in').length;
}

export function formatSets(sets: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(sets);
}

export function volumeSummary(rows: readonly MuscleRow[], locale?: string): string {
  const total = totalSets(rows);
  if (!(total > 0)) return COPY.volume.summaryNone;
  return COPY.volume.summary(formatSets(total, locale), musclesInBand(rows));
}

export function heatMap(rows: readonly MuscleRow[]): Partial<Record<Muscle, number>> {
  const heat: Partial<Record<Muscle, number>> = {};
  for (const row of rows) heat[row.muscle] = bucketHeat(row.bucket);
  return heat;
}

/** Freshness as map heat: the more tired a muscle, the darker (see `freshnessBucket`). */
export function freshnessHeat(
  fresh: Readonly<Record<Muscle, number>>,
): Partial<Record<Muscle, number>> {
  const heat: Partial<Record<Muscle, number>> = {};
  for (const muscle of MUSCLES) heat[muscle] = bucketHeat(freshnessBucket(fresh[muscle]));
  return heat;
}

/** The earliest week with data (its first day), or `null` with none. */
export function earliestWeek(value: Pick<WeeklyVolumeValue, 'weeks'>): Day | null {
  let earliest: Day | null = null;
  for (const week of Object.keys(value.weeks)) {
    if (earliest === null || week < earliest) earliest = week;
  }
  return earliest;
}

/** `week` clamped between the earliest week with data (or the current week) and the current week. */
export function clampWeek(week: Day, earliest: Day | null, today: Day, weekStart: WeekStart): Day {
  const current = startOfWeek(today, weekStart);
  if (week > current) return current;
  if (earliest !== null && week < earliest) return earliest;
  return week;
}

export function weekRangeLabel(week: Day, weekStart: WeekStart, locale?: string): string {
  const end = addDays(startOfWeek(week, weekStart), 6);
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const toDate = (day: Day) => dateFromDay(day);
  return `${fmt.format(toDate(week))} – ${fmt.format(toDate(end))}`;
}
