import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contributions, useWeightTrend } from './index';
import TodayWeightCard, { trendSparklineSummary, trendWindow30d } from './TodayWeightCard';
import { freshDb, putSettings, putWeighIn } from './test/helpers';
import { renderInRouter } from './test/render';
import { renderHook } from '@testing-library/react';

describe('Today card body.weightTrend', () => {
  beforeEach(async () => {
    await freshDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('invites the first weigh-in when there is no data, and links to the sheet', async () => {
    renderInRouter(<TodayWeightCard />);
    expect(
      await screen.findByText(/Log a weigh-in and Castiron will draw your trend/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'Log weigh-in' })).toHaveAttribute(
      'href',
      '/body?sheet=weight',
    );
  });

  it('shows text only (no flat sparkline) when there is a single weigh-in', async () => {
    await putWeighIn('2026-11-27', 81.4);
    renderInRouter(<TodayWeightCard />);
    expect(await screen.findByTestId('today-trend')).toHaveTextContent('Trend 81.4 kg');
    expect(screen.getByText(/Log another weigh-in to plot your 30-day trend/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('button', { name: /data table/i })).toBeNull();
  });

  it('shows the neutral trend sentence, 30-day sparkline summary, and disclosed data table', async () => {
    const user = userEvent.setup();
    await putWeighIn('2026-11-01', 82.0);
    await putWeighIn('2026-11-20', 81.7);
    await putWeighIn('2026-11-27', 81.4);
    renderInRouter(<TodayWeightCard />);
    const sentence = await screen.findByTestId('today-trend');
    expect(sentence.textContent).toMatch(/^Trend 81\.\d kg, (down|up) \d\.\d kg in 7 days$/);
    expect(sentence.textContent).not.toMatch(/goal|on track|behind|great|bad/i);

    const spark = screen.getByRole('img', {
      name: /^Trend 81\.\d kg, down \d\.\d kg in 30 days$/,
    });
    expect(spark).toBeInTheDocument();
    // Visible summary paragraph is aria-hidden so screen readers only announce the img name once.
    const visibleSummary = screen.getByText(/^Trend 81\.\d kg, down \d\.\d kg in 30 days$/);
    expect(visibleSummary).toHaveAttribute('aria-hidden', 'true');
    // Points are spaced by date (19-day gap then 7-day gap), not evenly (50/50).
    const xs = (spark.querySelector('polyline')?.getAttribute('points') ?? '')
      .trim()
      .split(/\s+/)
      .map((pair) => Number(pair.split(',')[0]));
    expect(xs).toHaveLength(3);
    const [x0 = 0, x1 = 0, x2 = 0] = xs;
    expect(x1 - x0).toBeGreaterThan((x2 - x1) * 2);

    expect(screen.queryByRole('table')).toBeNull();

    const toggle = screen.getByRole('button', { name: 'Data table' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const table = screen.getByRole('table', { name: /weight trend data table/i });
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getAllByRole('rowheader')).toHaveLength(3);

    await user.click(screen.getByRole('button', { name: 'Data table' }));
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('renders nothing in Numbers-light', async () => {
    await putSettings({ numbersLight: true });
    await putWeighIn('2026-11-20', 81.7);
    await putWeighIn('2026-11-27', 81.4);
    const { container } = renderInRouter(<TodayWeightCard />);
    await waitFor(() => {
      expect(screen.queryByText('Weight trend')).toBeNull();
    });
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.textContent).not.toMatch(/\d/);
  });

  it('builds a neutral 30-day summary across units and filters older points out of the window', () => {
    const points = [
      { day: '2026-10-01', weightKg: 84.0, trendKg: 84.0 },
      { day: '2026-11-01', weightKg: 82.0, trendKg: 82.0 },
      { day: '2026-11-27', weightKg: 81.4, trendKg: 81.4 },
    ];
    const windowPoints = trendWindow30d(points);
    expect(windowPoints.map((p) => p.day)).toEqual(['2026-11-01', '2026-11-27']);
    expect(trendSparklineSummary(windowPoints, 'kg', 'en-US')).toBe(
      'Trend 81.4 kg, down 0.6 kg in 30 days',
    );
    expect(trendSparklineSummary(windowPoints, 'lb', 'en-US')).toMatch(
      /^Trend 179\.\d lb, down 1\.\d lb in 30 days$/,
    );
    expect(
      trendSparklineSummary(
        [
          { day: '2026-11-01', weightKg: 81.4, trendKg: 81.4 },
          { day: '2026-11-27', weightKg: 81.4, trendKg: 81.4 },
        ],
        'kg',
        'en-US',
      ),
    ).toBe('Trend 81.4 kg, no change in 30 days');
  });
});

describe('useWeightTrend', () => {
  beforeEach(async () => {
    await freshDb();
  });

  it('returns exactly points, latest and weeklyRateKg, empty without data', async () => {
    const { result } = renderHook(() => useWeightTrend());
    await waitFor(() => {
      expect(result.current).toBeDefined();
    });
    expect(Object.keys(result.current ?? {}).sort()).toEqual(['latest', 'points', 'weeklyRateKg']);
    expect(result.current?.points).toEqual([]);
    expect(result.current?.latest).toBeUndefined();
    expect(result.current?.weeklyRateKg).toBeNull();
  });

  it('gives the newest point and a weekly rate once there are eight days of data', async () => {
    await putWeighIn('2026-11-20', 82);
    await putWeighIn('2026-11-27', 81);
    const { result } = renderHook(() => useWeightTrend());
    await waitFor(() => {
      expect(result.current?.latest?.day).toBe('2026-11-27');
    });
    expect(result.current?.weeklyRateKg).toBeLessThan(0);
  });
});

describe('contributions', () => {
  it('is metadata: a route table, one Today card, one quick action, keyless palette commands', () => {
    expect(typeof contributions.routes).toBe('function');
    expect(contributions.todayCards?.map((c) => [c.id, c.title, c.order])).toEqual([
      ['body.weightTrend', 'Weight trend', 40],
    ]);
    const action = contributions.quickActions?.[0];
    expect(action?.label).toBe('Log weight');
    expect(action && 'to' in action ? action.to : undefined).toBe('/body?sheet=weight');
    expect(action && 'shortcut' in action).toBe(false);
    expect(contributions.moreLinks).toBeUndefined();
    for (const command of contributions.commands ?? []) {
      expect('keys' in command).toBe(false);
    }
    expect(contributions.commands?.map((c) => c.label)).toEqual([
      'Log weight',
      'Log measurement',
      'Progress photos',
    ]);
  });

  it('commands navigate to the sheet and photo routes', () => {
    const navigate = vi.fn();
    for (const command of contributions.commands ?? []) {
      void command.run({ navigate });
    }
    expect(navigate.mock.calls.map((call) => call[0] as unknown)).toEqual([
      '/body?sheet=weight',
      '/body?sheet=measure',
      '/body/photos',
    ]);
  });
});
