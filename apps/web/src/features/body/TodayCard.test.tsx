import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contributions, useWeightTrend } from './index';
import TodayWeightCard from './TodayWeightCard';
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
    expect(screen.getByRole('link', { name: 'Log weigh-in' })).toHaveAttribute(
      'href',
      '/body?sheet=weight',
    );
  });

  it('shows the neutral trend sentence from the data', async () => {
    await putWeighIn('2026-11-20', 81.7);
    await putWeighIn('2026-11-27', 81.4);
    renderInRouter(<TodayWeightCard />);
    const sentence = await screen.findByTestId('today-trend');
    expect(sentence.textContent).toMatch(/^Trend 81\.\d kg, (down|up) \d\.\d kg in 7 days$/);
    expect(sentence.textContent).not.toMatch(/goal|on track|behind|great|bad/i);
  });

  it('renders nothing in Numbers-light', async () => {
    await putSettings({ numbersLight: true });
    await putWeighIn('2026-11-27', 81.4);
    const { container } = renderInRouter(<TodayWeightCard />);
    await waitFor(() => {
      expect(screen.queryByText('Weight trend')).toBeNull();
    });
    expect(container.textContent).not.toMatch(/\d/);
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
