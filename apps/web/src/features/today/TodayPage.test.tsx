// Pin America/New_York before any Date is constructed so the spring-forward (23 h) and fall-back
// (25 h) DST tests genuinely cross UTC offset transitions regardless of host TZ (e.g. UTC or Sydney).
const nodeProcess = (globalThis as { process?: { env: Record<string, string | undefined> } })
  .process;
if (nodeProcess) {
  nodeProcess.env.TZ = 'America/New_York';
}

import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { pendingLogEntries, resetLog } from '@/lib/log';
import { TodayPage, setTodaySyncBadgeLoaderForTests } from './TodayPage';

describe('features/today/TodayPage midnight and visibility date refresh', () => {
  afterEach(() => {
    setTodaySyncBadgeLoaderForTests();
    resetLog();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('refreshes the Today heading across local midnight and re-arms for subsequent days', () => {
    vi.useFakeTimers();
    const start = new Date(2026, 11, 6, 23, 59, 30, 0);
    vi.setSystemTime(start);

    render(<TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />);

    const day1 = todayDay(start);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(day1, { today: day1, style: 'long' }),
    );

    // Advance past local midnight into Dec 7
    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    const day2 = todayDay(new Date(2026, 11, 7, 0, 0, 1, 0));
    expect(day2).toBe('2026-12-07');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(day2, { today: day2, style: 'long' }),
    );

    // Re-armed timer also rolls over to Dec 8 after another full local day
    const untilDay3 = new Date(2026, 11, 8, 0, 0, 1, 0).getTime() - new Date().getTime();
    act(() => {
      vi.advanceTimersByTime(untilDay3);
    });
    const day3 = todayDay(new Date(2026, 11, 8, 0, 0, 1, 0));
    expect(day3).toBe('2026-12-08');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(day3, { today: day3, style: 'long' }),
    );
  });

  it('schedules midnight accurately across DST spring-forward and fall-back nights', () => {
    vi.useFakeTimers();

    // Spring-forward day (2026-03-08 in America/New_York: 23-hour day, UTC-5 -> UTC-4)
    const springStart = new Date(2026, 2, 8, 1, 30, 0, 0);
    const springNextMidnight = new Date(2026, 2, 9, 0, 0, 0, 50);
    // Precondition: fail loudly if the runtime did not honour TZ=America/New_York DST offset shift.
    expect(springStart.getTimezoneOffset()).not.toBe(springNextMidnight.getTimezoneOffset());
    expect(springStart.getTimezoneOffset() - springNextMidnight.getTimezoneOffset()).toBe(60);

    vi.setSystemTime(springStart);

    const { unmount } = render(
      <TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />,
    );
    const springDay1 = todayDay(springStart);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(springDay1, { today: springDay1, style: 'long' }),
    );

    const springDelayToMidnight = springNextMidnight.getTime() - springStart.getTime();
    // 1:30 AM EST -> 00:00:00.050 EDT is 21.5 hours + 50 ms (not 22.5 hours).
    expect(springDelayToMidnight).toBe(21.5 * 3_600_000 + 50);

    // Just before local midnight -> still March 8
    act(() => {
      vi.advanceTimersByTime(springDelayToMidnight - 200);
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(springDay1, { today: springDay1, style: 'long' }),
    );

    // Crosses local midnight -> updates to March 9
    act(() => {
      vi.advanceTimersByTime(300);
    });
    const springDay2 = todayDay(new Date(2026, 2, 9, 0, 0, 1, 0));
    expect(springDay2).toBe('2026-03-09');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(springDay2, { today: springDay2, style: 'long' }),
    );
    unmount();

    // Fall-back day (2026-11-01 in America/New_York: 25-hour day, UTC-4 -> UTC-5)
    const fallStart = new Date(2026, 10, 1, 0, 30, 0, 0);
    const fallNextMidnight = new Date(2026, 10, 2, 0, 0, 0, 50);
    expect(fallStart.getTimezoneOffset()).not.toBe(fallNextMidnight.getTimezoneOffset());
    expect(fallNextMidnight.getTimezoneOffset() - fallStart.getTimezoneOffset()).toBe(60);

    vi.setSystemTime(fallStart);

    render(<TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />);
    const fallDay1 = todayDay(fallStart);
    const fallDelayToMidnight = fallNextMidnight.getTime() - fallStart.getTime();
    // 0:30 AM EDT -> 00:00:00.050 EST is 24.5 hours + 50 ms (not 23.5 hours).
    expect(fallDelayToMidnight).toBe(24.5 * 3_600_000 + 50);

    act(() => {
      vi.advanceTimersByTime(fallDelayToMidnight - 200);
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(fallDay1, { today: fallDay1, style: 'long' }),
    );

    act(() => {
      vi.advanceTimersByTime(300);
    });
    const fallDay2 = todayDay(new Date(2026, 10, 2, 0, 0, 1, 0));
    expect(fallDay2).toBe('2026-11-02');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(fallDay2, { today: fallDay2, style: 'long' }),
    );
  });

  it('refreshes the date on visibilitychange to visible and on window focus', () => {
    vi.useFakeTimers();
    const start = new Date(2026, 11, 6, 10, 0, 0, 0);
    vi.setSystemTime(start);

    render(<TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />);
    const dec6 = todayDay(start);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(dec6, { today: dec6, style: 'long' }),
    );

    // Simulate OS sleep across midnight without firing the timer, then tab becoming visible
    vi.setSystemTime(new Date(2026, 11, 7, 8, 15, 0, 0));
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    const dec7 = todayDay(new Date(2026, 11, 7, 8, 15, 0, 0));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(dec7, { today: dec7, style: 'long' }),
    );

    // Simulate another day jump caught via window focus
    vi.setSystemTime(new Date(2026, 11, 8, 9, 0, 0, 0));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    const dec8 = todayDay(new Date(2026, 11, 8, 9, 0, 0, 0));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(dec8, { today: dec8, style: 'long' }),
    );
  });

  it('keeps notice cards ahead of regular cards even when saved localStorage order buries them', () => {
    window.localStorage.setItem(
      'castiron.today.cards',
      JSON.stringify({
        order: ['card.workout', 'card.nutrition', 'notice.checkin'],
        hidden: [],
      }),
    );

    const NoticeCard = () => <div data-testid="today-card">Weekly check-in notice</div>;
    const NutritionCard = () => <div data-testid="today-card">Nutrition card</div>;
    const WorkoutCard = () => <div data-testid="today-card">Workout card</div>;

    render(
      <TodayPage
        todayCards={[
          { id: 'card.nutrition', title: 'Nutrition', order: 20, Component: NutritionCard },
          { id: 'card.workout', title: "Today's workout", order: 30, Component: WorkoutCard },
          { id: 'notice.checkin', title: 'Weekly check-in', order: 10, Component: NoticeCard },
        ]}
        quickActions={[]}
        onNavigate={() => {}}
      />,
    );

    const renderedCards = screen.getAllByTestId('today-card');
    expect(renderedCards.map((el) => el.textContent)).toEqual([
      'Weekly check-in notice',
      'Workout card',
      'Nutrition card',
    ]);
  });

  it('renders the lazy mobile SyncBadge once loaded with its accessible name and skips importing it at lg+ desktop widths', async () => {
    const loadSpy = vi.fn(() => import('./TodaySyncBadge'));
    setTodaySyncBadgeLoaderForTests(loadSpy);

    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query.includes('1024px'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    const desktopView = render(
      <TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(loadSpy).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Sync status:/i })).not.toBeInTheDocument();
    desktopView.unmount();

    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    render(<TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />);
    const badge = await screen.findByRole('button', { name: /^Sync status:/i });
    expect(badge).toBeInTheDocument();
    expect(loadSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps the Today page and heading intact and logs warn once when TodaySyncBadge fails to load', async () => {
    setTodaySyncBadgeLoaderForTests(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );
    const CardA = () => <div data-testid="today-card">Card A</div>;
    const view = render(
      <TodayPage
        todayCards={[{ id: 'card.a', title: 'Card A', order: 10, Component: CardA }]}
        quickActions={[]}
        onNavigate={() => {}}
      />,
    );

    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('today-card')).toHaveTextContent('Card A');

    await waitFor(() => {
      const warnLogs = pendingLogEntries().filter(
        (e) =>
          e.level === 'warn' &&
          e.area === 'today' &&
          e.code === 'lazy_chunk_failed' &&
          (e.data as { readonly chunk?: string } | undefined)?.chunk === 'TodaySyncBadge',
      );
      expect(warnLogs).toHaveLength(1);
    });

    // Re-rendering does not duplicate the warn log or break Today.
    view.rerender(
      <TodayPage
        todayCards={[{ id: 'card.a', title: 'Card A', order: 10, Component: CardA }]}
        quickActions={[]}
        onNavigate={() => {}}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sync status:/i })).not.toBeInTheDocument();
    expect(
      pendingLogEntries().filter((e) => e.area === 'today' && e.code === 'lazy_chunk_failed'),
    ).toHaveLength(1);
  });

  it('catches a render-time TodaySyncBadge error in InertBadgeBoundary, shows the placeholder, keeps Today up, and logs warn once without message text', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      setTodaySyncBadgeLoaderForTests(() =>
        Promise.resolve({
          TodaySyncBadge: () => {
            throw new EvalError('secret_today_canary_render_failure');
          },
        }),
      );
      const CardA = () => <div data-testid="today-card">Card A</div>;
      render(
        <TodayPage
          todayCards={[{ id: 'card.a', title: 'Card A', order: 10, Component: CardA }]}
          quickActions={[]}
          onNavigate={() => {}}
        />,
      );

      await waitFor(() => {
        const renderLogs = pendingLogEntries().filter(
          (e) => e.area === 'today' && e.code === 'lazy_render_failed',
        );
        expect(renderLogs).toEqual([
          expect.objectContaining({
            level: 'warn',
            area: 'today',
            code: 'lazy_render_failed',
            data: { chunk: 'TodaySyncBadge', error: 'EvalError' },
          }),
        ]);
      });

      expect(screen.getByTestId('today-sync-badge-placeholder')).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
      expect(screen.getByTestId('today-card')).toHaveTextContent('Card A');
      expect(JSON.stringify(pendingLogEntries())).not.toContain(
        'secret_today_canary_render_failure',
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});
