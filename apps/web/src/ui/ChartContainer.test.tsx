import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type uPlot from 'uplot';
import { writeStorage } from '@/lib/storage';
import { THEME_STORAGE_KEY, initTheme, setThemePreference } from '@/lib/theme';
import { ChartContainer } from './ChartContainer';

interface RecordedPlotCall {
  readonly opts: uPlot.Options;
  readonly destroy: ReturnType<typeof vi.fn>;
}

const plotCalls: RecordedPlotCall[] = [];

vi.mock('uplot', () => {
  class MockUPlot {
    readonly destroy = vi.fn();
    readonly setSize = vi.fn();
    constructor(opts: uPlot.Options) {
      plotCalls.push({ opts, destroy: this.destroy });
    }
  }
  return { default: MockUPlot };
});

vi.mock('uplot/dist/uPlot.min.css', () => ({}));

interface MockMql {
  matches: boolean;
  readonly media: string;
  readonly listeners: Set<(event: MediaQueryListEvent) => void>;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  dispatch: (matches: boolean) => void;
}

function makeMockMql(media: string, initial = false): MockMql {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mql: MockMql = {
    matches: initial,
    media,
    listeners,
    addEventListener: vi.fn((_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
    dispatch(nextMatches: boolean) {
      mql.matches = nextMatches;
      const evt = { matches: nextMatches, media } as MediaQueryListEvent;
      for (const cb of [...listeners]) cb(evt);
    },
  };
  return mql;
}

describe('ui/ChartContainer theme and contrast redraw', () => {
  let darkMql: MockMql;
  let contrastMql: MockMql;

  beforeEach(() => {
    plotCalls.length = 0;
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.contrast;
    document.documentElement.style.setProperty('--chart-1', '#542ba6');
    document.documentElement.style.setProperty('--chart-axis', '#56606e');
    document.documentElement.style.setProperty('--chart-grid', '#dde2e9');

    darkMql = makeMockMql('(prefers-color-scheme: dark)', false);
    contrastMql = makeMockMql('(prefers-contrast: more)', false);
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => {
        if (query === '(prefers-color-scheme: dark)') return darkMql as unknown as MediaQueryList;
        if (query === '(prefers-contrast: more)') return contrastMql as unknown as MediaQueryList;
        return makeMockMql(query) as unknown as MediaQueryList;
      }),
    });
  });

  afterEach(() => {
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.contrast;
    document.documentElement.style.removeProperty('--chart-1');
    document.documentElement.style.removeProperty('--chart-axis');
    document.documentElement.style.removeProperty('--chart-grid');
    vi.restoreAllMocks();
  });

  it('redraws with fresh CSS token colours on data-theme, data-contrast, and matchMedia changes, and cleans up on unmount', async () => {
    const { unmount } = render(
      <ChartContainer
        title="Body weight"
        summary="Trending steady at 78 kg."
        labels={['Mon', 'Tue', 'Wed']}
        series={[{ id: 'w', label: 'Weight', unit: 'kg', values: [78.1, 78.0, 77.9] }]}
      />,
    );

    await waitFor(() => {
      expect(plotCalls).toHaveLength(1);
    });
    expect(plotCalls[0]?.opts.series[1]?.stroke).toBe('#542ba6');
    expect(plotCalls[0]?.opts.axes?.[0]?.stroke).toBe('#56606e');
    expect(plotCalls[0]?.opts.axes?.[0]?.grid?.stroke).toBe('#dde2e9');

    // 1. Explicit theme switch (`data-theme="dark"`) redraws and destroys the previous instance.
    act(() => {
      document.documentElement.style.setProperty('--chart-1', '#b8a6f8');
      document.documentElement.style.setProperty('--chart-axis', '#a5b0be');
      document.documentElement.style.setProperty('--chart-grid', '#262e3a');
      document.documentElement.dataset.theme = 'dark';
    });

    await waitFor(() => {
      expect(plotCalls).toHaveLength(2);
    });
    expect(plotCalls[0]?.destroy).toHaveBeenCalledTimes(1);
    expect(plotCalls[1]?.opts.series[1]?.stroke).toBe('#b8a6f8');
    expect(plotCalls[1]?.opts.axes?.[0]?.stroke).toBe('#a5b0be');
    expect(plotCalls[1]?.opts.axes?.[0]?.grid?.stroke).toBe('#262e3a');

    // 2. Increased contrast hook (`data-contrast="more"`) redraws with HC tokens.
    act(() => {
      document.documentElement.style.setProperty('--chart-1', '#c8b8ff');
      document.documentElement.dataset.contrast = 'more';
    });

    await waitFor(() => {
      expect(plotCalls).toHaveLength(3);
    });
    expect(plotCalls[1]?.destroy).toHaveBeenCalledTimes(1);
    expect(plotCalls[2]?.opts.series[1]?.stroke).toBe('#c8b8ff');

    // 3. OS prefers-color-scheme change redraws.
    act(() => {
      darkMql.dispatch(true);
    });
    await waitFor(() => {
      expect(plotCalls).toHaveLength(4);
    });
    expect(plotCalls[2]?.destroy).toHaveBeenCalledTimes(1);

    // 4. OS prefers-contrast change redraws.
    act(() => {
      contrastMql.dispatch(true);
    });
    await waitFor(() => {
      expect(plotCalls).toHaveLength(5);
    });
    expect(plotCalls[3]?.destroy).toHaveBeenCalledTimes(1);

    // 5. Unmount destroys the active chart and detaches all observers and media listeners.
    unmount();
    expect(plotCalls[4]?.destroy).toHaveBeenCalledTimes(1);
    expect(darkMql.listeners.size).toBe(0);
    expect(contrastMql.listeners.size).toBe(0);

    // Further attribute/media mutations after unmount must not construct new plots.
    act(() => {
      document.documentElement.dataset.theme = 'light';
      darkMql.dispatch(false);
      contrastMql.dispatch(false);
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(plotCalls).toHaveLength(5);
  });

  it('redraws with updated --chart-grid when switched via lib/theme setThemePreference and writeStorage in the same tab', async () => {
    window.localStorage.clear();
    const dispose = initTheme();
    const { unmount } = render(
      <ChartContainer
        title="Weight trend"
        summary="Steady at 83 kg."
        labels={['Mon', 'Tue', 'Wed']}
        series={[{ id: 'w', label: 'Weight', unit: 'kg', values: [83.2, 83.1, 83.0] }]}
      />,
    );

    try {
      await waitFor(() => {
        expect(plotCalls).toHaveLength(1);
      });
      expect(plotCalls[0]?.opts.axes?.[0]?.grid?.stroke).toBe('#dde2e9');

      act(() => {
        document.documentElement.style.setProperty('--chart-grid', '#262e3a');
        setThemePreference('dark');
      });
      await waitFor(() => {
        expect(plotCalls).toHaveLength(2);
      });
      expect(plotCalls[1]?.opts.axes?.[0]?.grid?.stroke).toBe('#262e3a');

      act(() => {
        document.documentElement.style.setProperty('--chart-grid', '#dde2e9');
        writeStorage(THEME_STORAGE_KEY, 'light');
      });
      await waitFor(() => {
        expect(plotCalls).toHaveLength(3);
      });
      expect(plotCalls[2]?.opts.axes?.[0]?.grid?.stroke).toBe('#dde2e9');
    } finally {
      unmount();
      dispose();
      window.localStorage.clear();
    }
  });

  it('renders a dot legend swatch for pointsOnly series and a line swatch for line series (Q3-4-18)', () => {
    const { container } = render(
      <ChartContainer
        title="Weight trend"
        summary="Trend 82.9 kg."
        labels={['Nov 6', 'Nov 7']}
        series={[
          { id: 'trend', label: 'Trend', unit: 'kg', values: [83.2, 83.1] },
          { id: 'weight', label: 'Weight', unit: 'kg', values: [83.4, 82.9], pointsOnly: true },
        ]}
      />,
    );

    const legendSvgs = container.querySelectorAll('svg[viewBox="0 0 22 10"]');
    expect(legendSvgs).toHaveLength(2);
    // Series 0 (Trend): line swatch
    expect(legendSvgs[0]?.querySelector('line')).not.toBeNull();
    expect(legendSvgs[0]?.querySelector('circle')).toBeNull();
    // Series 1 (Weight, pointsOnly): dot swatch
    expect(legendSvgs[1]?.querySelector('circle')).not.toBeNull();
    expect(legendSvgs[1]?.querySelector('line')).toBeNull();
  });

  it('hides Show data table when the chart has no finite data (Q3-1-21)', () => {
    const { queryByRole, rerender } = render(
      <ChartContainer
        title="Weight trend"
        summary="No weigh-ins yet."
        labels={[]}
        series={[{ id: 'trend', label: 'Trend', unit: 'kg', values: [] }]}
        emptyMessage="Nothing to plot yet."
      />,
    );
    expect(queryByRole('button', { name: /Show data table/i })).toBeNull();

    // Non-empty labels with all-null values: still empty, no table toggle.
    rerender(
      <ChartContainer
        title="Weight trend"
        summary="No weigh-ins in range."
        labels={['Mon', 'Tue']}
        series={[{ id: 'trend', label: 'Trend', unit: 'kg', values: [null, null] }]}
        emptyMessage="No weigh-ins in this range."
      />,
    );
    expect(queryByRole('button', { name: /Show data table/i })).toBeNull();

    // Non-finite NaN values: treated as empty, no table toggle.
    rerender(
      <ChartContainer
        title="Weight trend"
        summary="No valid weigh-ins."
        labels={['Mon', 'Tue']}
        series={[{ id: 'trend', label: 'Trend', unit: 'kg', values: [Number.NaN, null] }]}
        emptyMessage="Nothing to plot yet."
      />,
    );
    expect(queryByRole('button', { name: /Show data table/i })).toBeNull();

    // Once finite data exists, the table toggle appears.
    rerender(
      <ChartContainer
        title="Weight trend"
        summary="Latest 82.9 kg."
        labels={['Mon', 'Tue']}
        series={[{ id: 'trend', label: 'Trend', unit: 'kg', values: [83.0, 82.9] }]}
      />,
    );
    expect(queryByRole('button', { name: /data table/i })).not.toBeNull();
  });

  it('widens x-axis tick spacing to 96 px for 4-digit year labels and keeps 80 px otherwise (Q3F-3c r5)', async () => {
    const { rerender, unmount } = render(
      <ChartContainer
        title="e1RM over time"
        summary="Progressing across 3 sessions."
        labels={['Nov 3', 'Nov 10', 'Nov 17']}
        series={[{ id: 'e1rm', label: 'e1RM', unit: 'kg', values: [100, 102.5, 105] }]}
      />,
    );

    await waitFor(() => {
      expect(plotCalls).toHaveLength(1);
    });
    expect(plotCalls[0]?.opts.axes?.[0]?.space).toBe(80);

    rerender(
      <ChartContainer
        title="e1RM over time"
        summary="Progressing across 3 sessions."
        labels={['Oct 15, 2025', 'Nov 19, 2025', 'Dec 24, 2025']}
        series={[{ id: 'e1rm', label: 'e1RM', unit: 'kg', values: [100, 102.5, 105] }]}
      />,
    );

    await waitFor(() => {
      expect(plotCalls).toHaveLength(2);
    });
    expect(plotCalls[1]?.opts.axes?.[0]?.space).toBe(96);
    unmount();
  });
});
