import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { toWeightTrend, type BodyMetricRow, type TrendPoint } from './data';
import { stubCanvas, weighInFields } from './test/helpers';
import { COPY } from './text';
import { WeightTrendCard, buildWeightChart, rangeStart } from './WeightTrendCard';

const TODAY = '2026-12-06';

function row(day: string, kg: number, excluded = false): BodyMetricRow {
  return {
    ...weighInFields(day, kg, { excludeFromTrend: excluded }),
    v: 1,
    createdAt: 1,
    updatedAt: 1,
    deletedAt: null,
    deviceId: 'device',
    hlc: '0000000000000-0000-device',
  } as unknown as BodyMetricRow;
}

function point(day: string, weightKg: number, trendKg: number): TrendPoint {
  return { day, weightKg, trendKg };
}

describe('buildWeightChart', () => {
  const points = [point('2026-11-20', 80.2, 80.2), point('2026-12-01', 79.4, 80)];
  const weighIns = [row('2026-11-20', 80.2), row('2026-11-25', 85, true), row('2026-12-01', 79.4)];

  it('puts Trend first and solid, then Weight and Excluded as points only', () => {
    const chart = buildWeightChart({
      trend: toWeightTrend(points),
      weighIns,
      range: '30d',
      today: TODAY,
      unit: 'kg',
    });
    expect(chart.series.map((s) => s.label)).toEqual(['Trend', 'Weight', 'Excluded']);
    expect(chart.series.map((s) => s.pointsOnly ?? false)).toEqual([false, true, true]);
    expect(chart.labels).toHaveLength(3);
    expect(chart.series[0]?.values).toEqual([80.2, null, 80]);
    expect(chart.series[1]?.values).toEqual([80.2, null, 79.4]);
    expect(chart.series[2]?.values).toEqual([null, 85, null]);
    expect(chart.excludedCount).toBe(1);
  });

  it('adds no Excluded series when nothing is excluded', () => {
    const chart = buildWeightChart({
      trend: toWeightTrend(points),
      weighIns: [row('2026-11-20', 80.2), row('2026-12-01', 79.4)],
      range: '30d',
      today: TODAY,
      unit: 'kg',
    });
    expect(chart.series.map((s) => s.label)).toEqual(['Trend', 'Weight']);
    expect(chart.excludedCount).toBe(0);
  });

  it('converts to pounds and limits the days to the chosen range', () => {
    const old = [point('2026-08-01', 90, 90), ...points];
    const chart = buildWeightChart({
      trend: toWeightTrend(old),
      weighIns: [row('2026-08-01', 90), ...weighIns],
      range: '30d',
      today: TODAY,
      unit: 'lb',
    });
    expect(chart.labels).toHaveLength(3);
    expect(chart.series[1]?.values[0]).toBeCloseTo(176.8, 1);
    const all = buildWeightChart({
      trend: toWeightTrend(old),
      weighIns: [row('2026-08-01', 90), ...weighIns],
      range: 'all',
      today: TODAY,
      unit: 'kg',
    });
    expect(all.labels).toHaveLength(4);
  });

  it('counts back from today for each range', () => {
    expect(rangeStart('30d', TODAY)).toBe('2026-11-06');
    expect(rangeStart('1y', TODAY)).toBe('2025-12-06');
    expect(rangeStart('all', TODAY)).toBeNull();
  });
});

describe('WeightTrendCard', () => {
  beforeEach(() => {
    stubCanvas();
  });

  it('says every weigh-in is excluded instead of "No weigh-ins yet"', async () => {
    render(
      <WeightTrendCard
        trend={toWeightTrend([])}
        weighIns={[row('2026-12-01', 85, true)]}
        unit="kg"
        today={TODAY}
      />,
    );
    expect((await screen.findAllByText(COPY.allExcluded)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No weigh-ins yet/)).toBeNull();
  });

  it('lists Trend, Weight and Excluded as columns of the chart data table', async () => {
    const user = userEvent.setup();
    render(
      <WeightTrendCard
        trend={toWeightTrend([point('2026-12-01', 79.4, 79.4)])}
        weighIns={[row('2026-12-01', 79.4), row('2026-12-02', 85, true)]}
        unit="kg"
        today={TODAY}
      />,
    );
    await user.click(await screen.findByRole('button', { name: 'Show data table' }));
    const table = await screen.findByLabelText('Weight trend data table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent.replace(/\s*\(.*\)$/, '').trim());
    expect(headers.slice(-3)).toEqual(['Trend', 'Weight', 'Excluded']);
  });
});
