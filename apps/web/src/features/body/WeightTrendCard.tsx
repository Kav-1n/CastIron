import { useMemo } from 'react';
import { kgToLb } from '@castiron/core/units';
import { addDays, dateFromDay, todayDay, type Day } from '@/lib/dates';
import { ChartContainer, type ChartSeries } from '@/ui/ChartContainer';
import type { BodyMetricRow, WeightTrend } from './data';
import { massToKg } from './entry';
import { deviceLocale } from './locale';
import { DEFAULT_RANGE, RANGES, type Range } from './search';
import { COPY, trendSummary, type MassUnit } from './text';

export { RANGES, type Range };

export const RANGE_OPTIONS = [
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: '1y', label: '1Y' },
  { value: 'all', label: 'All' },
] as const satisfies readonly { readonly value: Range; readonly label: string }[];

const RANGE_DAYS: Readonly<Record<Exclude<Range, 'all'>, number>> = {
  '30d': 30,
  '90d': 90,
  '1y': 365,
};

/** The first day a range shows, counted back from `today`, or `null` for all history. */
export function rangeStart(range: Range, today: Day): Day | null {
  return range === 'all' ? null : addDays(today, -RANGE_DAYS[range]);
}

export interface WeightChartData {
  readonly labels: string[];
  readonly series: ChartSeries[];
  /** Weigh-ins the user left out of the trend (all of them, whatever the range). */
  readonly excludedCount: number;
}

/** A weigh-in the user excluded, as `{ day, kg }`, or `null` for a row this version cannot read. */
function excludedWeighIn(row: BodyMetricRow): { day: Day; kg: number } | null {
  if (row.kind !== 'weight' || !row.excludeFromTrend) return null;
  const value: unknown = row.measure.value;
  const unit: unknown = row.measure.unit;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  if (unit !== 'kg' && unit !== 'lb') return null;
  return { day: row.day, kg: massToKg(value, unit) };
}

/**
 * The chart's data: one column per day that has a trend point or an excluded weigh-in in the range. Series order
 * matters: Trend is first so it takes the solid `--chart-1` line, then the raw weights and the excluded weigh-ins
 * as points only (the second and third styles differ in marker shape, so colour is never the only cue).
 */
export function buildWeightChart(input: {
  readonly trend: WeightTrend;
  readonly weighIns: readonly BodyMetricRow[];
  readonly range: Range;
  readonly today: Day;
  readonly unit: MassUnit;
  readonly locale?: string | undefined;
}): WeightChartData {
  const { trend, weighIns, range, today, unit, locale } = input;
  const from = rangeStart(range, today);
  const inRange = (day: Day) => from === null || day >= from;
  const convert = (kg: number) => Math.round((unit === 'lb' ? kgToLb(kg) : kg) * 10) / 10;

  const excluded = weighIns.map(excludedWeighIn).filter((e): e is { day: Day; kg: number } => !!e);
  const excludedByDay = new Map<Day, number>();
  for (const e of excluded) if (inRange(e.day)) excludedByDay.set(e.day, e.kg);
  const pointByDay = new Map(trend.points.filter((p) => inRange(p.day)).map((p) => [p.day, p]));

  const days = [...new Set<Day>([...pointByDay.keys(), ...excludedByDay.keys()])].sort();
  const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });

  const trendValues = days.map((day) => {
    const point = pointByDay.get(day);
    return point ? convert(point.trendKg) : null;
  });
  const weightValues = days.map((day) => {
    const point = pointByDay.get(day);
    return point ? convert(point.weightKg) : null;
  });
  const excludedValues = days.map((day) => {
    const kg = excludedByDay.get(day);
    return kg === undefined ? null : convert(kg);
  });

  const series: ChartSeries[] = [
    { id: 'trend', label: 'Trend', unit, values: trendValues },
    { id: 'weight', label: 'Weight', unit, values: weightValues, pointsOnly: true },
  ];
  if (excluded.length > 0) {
    series.push({
      id: 'excluded',
      label: 'Excluded',
      unit,
      values: excludedValues,
      pointsOnly: true,
    });
  }
  return {
    labels: days.map((day) => fmt.format(dateFromDay(day))),
    series,
    excludedCount: excluded.length,
  };
}

export interface WeightTrendCardProps {
  readonly trend: WeightTrend;
  /** Every weigh-in (oldest first), so the chart can mark the ones left out of the trend. */
  readonly weighIns: readonly BodyMetricRow[];
  readonly unit: MassUnit;
  readonly range?: Range;
  readonly onRangeChange?: (range: Range) => void;
  /** Defaults to the real today; tests pin it. */
  readonly today?: Day;
}

/**
 * The smoothed trend line (solid) with raw weigh-ins as points and excluded ones marked, a plain-English summary
 * and a 30D, 90D, 1Y and All range. The chart's own data table toggle gives the accessible numbers; the full
 * table is below on the page.
 */
export function WeightTrendCard({
  trend,
  weighIns,
  unit,
  range = DEFAULT_RANGE,
  onRangeChange,
  today = todayDay(),
}: WeightTrendCardProps) {
  const locale = deviceLocale();
  const chart = useMemo(
    () => buildWeightChart({ trend, weighIns, range, today, unit, locale }),
    [trend, weighIns, range, today, unit, locale],
  );

  const hasTrend = trend.points.length > 0;
  const summary = hasTrend
    ? trendSummary(trend.latest, trend.weeklyRateKg, unit, locale)
    : weighIns.length > 0
      ? COPY.allExcluded
      : 'No weigh-ins yet. Log one and the trend line will appear here.';

  return (
    <ChartContainer<Range>
      title="Weight trend"
      summary={summary}
      labels={chart.labels}
      series={chart.series}
      rangeOptions={RANGE_OPTIONS}
      range={range}
      {...(onRangeChange ? { onRangeChange } : {})}
      emptyMessage={
        hasTrend || weighIns.length > 0 ? 'No weigh-ins in this range.' : 'Nothing to plot yet.'
      }
    />
  );
}
