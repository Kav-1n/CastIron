import { useMemo } from 'react';
import { CALC_VERSION, weeklyWeightRate } from '@castiron/core/body';
import type { BodyMetricKind, TableRecord } from '@castiron/core/schema';
import {
  getDerived,
  isReadOnlyRecord,
  useByDayRange,
  useDerived,
  type CastironDb,
  type DerivedCompute,
} from '@/db';
import { addDays, type Day } from '@/lib/dates';

export type BodyMetricRow = TableRecord<'bodyMetrics'>;

/**
 * Cache version of the weight-trend value. It is core's `CALC_VERSION`, so a change to the trend maths
 * (alpha, outlier rule, daily averaging) recomputes every stored trend.
 */
export const BODY_CALC_VERSION: number = CALC_VERSION;

/** The derived-cache key of the weight trend (ARCHITECTURE §6). */
export const WEIGHT_TREND_KEY = 'weightTrend';

const ALL_DAYS_FROM = '0000-01-01';
const ALL_DAYS_TO = '9999-12-31';

/** One day of the smoothed series. */
export interface TrendPoint {
  readonly day: Day;
  readonly weightKg: number;
  readonly trendKg: number;
}

/** What is cached: the ascending series, one point per day with an eligible weigh-in. */
export interface WeightTrendValue {
  readonly points: readonly TrendPoint[];
}

/** What {@link useWeightTrend} returns to other features (B7c check-in, B6a, Today). */
export interface WeightTrend {
  /** Ascending by day. Empty with no eligible weigh-ins. */
  readonly points: readonly TrendPoint[];
  /** The newest point, `undefined` with no weigh-ins. */
  readonly latest: TrendPoint | undefined;
  /** Signed kg per week between the point a week or more before `latest` and `latest`, or `null`. */
  readonly weeklyRateKg: number | null;
}

/** The compute step, loaded on first use so the smoothing maths stays out of the initial route. */
const lazyCompute: DerivedCompute<WeightTrendValue> = async (db) =>
  (await import('./trendCompute')).computeWeightTrend(db);

/** The trend from the derived cache: recomputed when `bodyMetrics` changed or the calc version moved. */
export function getWeightTrend(
  db?: CastironDb,
  calcVersion: number = BODY_CALC_VERSION,
): Promise<WeightTrendValue> {
  return getDerived(WEIGHT_TREND_KEY, ['bodyMetrics'], calcVersion, lazyCompute, db);
}

/**
 * Rate from the latest point that is at least seven days before `latest` (so a gap keeps the nearest older
 * point). With fewer than eight days of history, one weigh-in or none, there is no rate.
 */
export function weeklyRateKgOf(points: readonly TrendPoint[]): number | null {
  const latest = points.at(-1);
  if (!latest) return null;
  const cutoff = addDays(latest.day, -7);
  let from: TrendPoint | undefined;
  for (const point of points) {
    if (point.day <= cutoff) from = point;
    else break;
  }
  return from ? weeklyWeightRate(from, latest) : null;
}

export function toWeightTrend(points: readonly TrendPoint[]): WeightTrend {
  return { points, latest: points.at(-1), weeklyRateKg: weeklyRateKgOf(points) };
}

const EMPTY_TREND: WeightTrend = toWeightTrend([]);

export interface WeightTrendState {
  /** `undefined` while the first value is being read or computed. */
  readonly trend: WeightTrend | undefined;
  readonly status: 'loading' | 'computing' | 'stale' | 'fresh' | 'error';
}

/** The trend with its cache status, for screens that show a loading or an error state. */
export function useWeightTrendState(): WeightTrendState {
  const state = useDerived(WEIGHT_TREND_KEY, ['bodyMetrics'], BODY_CALC_VERSION, lazyCompute);
  const value = state.value;
  const trend = useMemo(() => (value ? toWeightTrend(value.points) : undefined), [value]);
  return { trend, status: state.status };
}

/**
 * The smoothed weight series, its newest point and the weekly rate (public contract for other features).
 * `undefined` only while loading; empty data gives an empty series, `latest === undefined` and a `null` rate.
 */
export function useWeightTrend(): WeightTrend | undefined {
  const { trend, status } = useWeightTrendState();
  if (trend === undefined && status === 'error') return EMPTY_TREND;
  return trend;
}

/** Every live body-metric row, oldest first. `undefined` while loading. */
export function useBodyMetrics(): BodyMetricRow[] | undefined {
  const rows = useByDayRange('bodyMetrics', ALL_DAYS_FROM, ALL_DAYS_TO);
  return useMemo(() => (rows ? [...rows].sort(compareRows) : undefined), [rows]);
}

export function compareRows(a: BodyMetricRow, b: BodyMetricRow): number {
  return a.day === b.day ? a.loggedAt - b.loggedAt : a.day < b.day ? -1 : 1;
}

export function rowsOfKind(rows: readonly BodyMetricRow[], kind: BodyMetricKind): BodyMetricRow[] {
  return rows.filter((row) => row.kind === kind);
}

/** A row from a newer app version: shown, never edited (ARCHITECTURE §5.2). */
export function isReadOnlyMetric(row: BodyMetricRow): boolean {
  return isReadOnlyRecord('bodyMetrics', row);
}
