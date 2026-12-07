import { useMemo, useState } from 'react';
import { kgToLb } from '@castiron/core/units';
import { addDays, dateFromDay, todayDay, type Day } from '@/lib/dates';
import { ChartContainer } from '@/ui';
import type { WeightTrend } from './data';
import { deviceLocale } from './locale';
import { trendSummary, type MassUnit } from './text';

export const RANGES = ['30d', '90d', '1y', 'all'] as const;
export type Range = (typeof RANGES)[number];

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

export interface WeightTrendCardProps {
  readonly trend: WeightTrend;
  readonly unit: MassUnit;
  /** Defaults to the real today; tests pin it. */
  readonly today?: Day;
}

/**
 * Raw weigh-ins as dots plus the smoothed trend line, with a plain-English summary and a 30D, 90D, 1Y and All
 * range. The chart's own data table toggle gives the accessible numbers; the full table is below on the page.
 */
export function WeightTrendCard({ trend, unit, today = todayDay() }: WeightTrendCardProps) {
  const locale = deviceLocale();
  const [range, setRange] = useState<Range>('30d');

  const view = useMemo(() => {
    const from = rangeStart(range, today);
    const points = from === null ? trend.points : trend.points.filter((p) => p.day >= from);
    const convert = (kg: number) => (unit === 'lb' ? kgToLb(kg) : kg);
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
    return {
      labels: points.map((p) => fmt.format(dateFromDay(p.day))),
      xValues: points.map((p) => Math.floor(dateFromDay(p.day).getTime() / 1000)),
      weights: points.map((p) => Math.round(convert(p.weightKg) * 10) / 10),
      trends: points.map((p) => Math.round(convert(p.trendKg) * 10) / 10),
    };
  }, [trend.points, range, today, unit, locale]);

  const summary = trendSummary(trend.latest, trend.weeklyRateKg, unit, locale);
  const hasAny = trend.points.length > 0;

  return (
    <ChartContainer<Range>
      title="Weight trend"
      summary={hasAny ? summary : 'No weigh-ins yet. Log one and the trend line will appear here.'}
      labels={view.labels}
      xValues={view.xValues}
      series={[
        { id: 'weight', label: 'Weight', unit, values: view.weights, pointsOnly: true },
        { id: 'trend', label: 'Trend', unit, values: view.trends },
      ]}
      rangeOptions={RANGE_OPTIONS}
      range={range}
      onRangeChange={setRange}
      emptyMessage={hasAny ? 'No weigh-ins in this range.' : 'Nothing to plot yet.'}
    />
  );
}
