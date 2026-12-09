// Pin America/New_York before any Date is constructed so the spring-forward (23 h) and fall-back
// (25 h) DST tests genuinely cross UTC offset transitions regardless of host TZ (e.g. UTC or Sydney).
const nodeProcess = (globalThis as { process?: { env: Record<string, string | undefined> } })
  .process;
if (nodeProcess) {
  nodeProcess.env.TZ = 'America/New_York';
}

import { Component, Suspense, useState, type ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeDb, deleteDatabase, ensureMeta, getDb } from '@/db';
import { contributions as targetsContributions } from '@/features/targets';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { pendingLogEntries, resetLog } from '@/lib/log';
import {
  CHUNK_FAILURE_GRACE_MS,
  resetQuietChunkForTests,
  retryableLazy,
  useReleaseTodayNotice,
} from '@/lib/quietLazy';
import { TODAY_COPY } from './copy';
import { CUSTOMIZE_TODAY_COPY } from './copy.sheet';
import {
  RAIL_MEDIA_QUERY,
  TODAY_RAIL_CARD_IDS,
  partitionTodayCards,
  todayCardRegion,
} from './layout';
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

    await waitFor(
      () => {
        const warnLogs = pendingLogEntries().filter(
          (e) =>
            e.level === 'warn' &&
            e.area === 'today' &&
            e.code === 'lazy_chunk_failed' &&
            (e.data as { readonly chunk?: string } | undefined)?.chunk === 'TodaySyncBadge',
        );
        expect(warnLogs).toHaveLength(1);
      },
      { timeout: 4000 },
    );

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

  it('maps weight trend and progress summary to the rail aside at >= 75rem, keeps DOM order, and supports Customize in both regions', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: query === RAIL_MEDIA_QUERY || query.includes('1024px'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );
    expect(TODAY_RAIL_CARD_IDS.has('body.weightTrend')).toBe(true);
    expect(TODAY_RAIL_CARD_IDS.has('progress-summary')).toBe(true);
    expect(todayCardRegion('body.weightTrend')).toBe('rail');
    expect(todayCardRegion('progress-summary')).toBe('rail');
    expect(todayCardRegion('nutrition.summary')).toBe('main');

    const Nutrition = () => <div data-testid="card-box">Nutrition body</div>;
    const Workout = () => <div data-testid="card-box">Workout body</div>;
    const Weight = () => <div data-testid="card-box">Weight body</div>;
    const Progress = () => <div data-testid="card-box">Progress body</div>;

    const cards = [
      { id: 'nutrition.summary', title: 'Nutrition', order: 20, Component: Nutrition },
      { id: 'training.workout', title: "Today's workout", order: 30, Component: Workout },
      { id: 'body.weightTrend', title: 'Weight trend', order: 40, Component: Weight },
      { id: 'progress-summary', title: 'Strength & sets', order: 50, Component: Progress },
    ] as const;

    const partitioned = partitionTodayCards(cards.map((card) => ({ card, hidden: false })));
    expect(partitioned.main.map((e) => e.card.id)).toEqual([
      'nutrition.summary',
      'training.workout',
    ]);
    expect(partitioned.rail.map((e) => e.card.id)).toEqual([
      'body.weightTrend',
      'progress-summary',
    ]);

    render(<TodayPage todayCards={cards} quickActions={[]} onNavigate={() => {}} />);

    // Heading never truncates.
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.className).not.toContain('truncate');

    // Rail renders as a named <aside> landmark holding weight trend and progress in order.
    const rail = screen.getByRole('complementary', { name: TODAY_COPY.railHeading });
    expect(
      within(rail)
        .getAllByTestId('card-box')
        .map((el) => el.textContent),
    ).toEqual(['Weight body', 'Progress body']);

    // DOM order: main cards first, then rail cards.
    expect(screen.getAllByTestId('card-box').map((el) => el.textContent)).toEqual([
      'Nutrition body',
      'Workout body',
      'Weight body',
      'Progress body',
    ]);

    // Customize reorders within the rail and hides a main card.
    await user.click(screen.getByRole('button', { name: TODAY_COPY.customizeButton }));
    const sheet = await screen.findByRole('dialog', { name: CUSTOMIZE_TODAY_COPY.title });
    await user.click(
      within(sheet).getByRole('button', { name: CUSTOMIZE_TODAY_COPY.moveUp('Strength & sets') }),
    );
    await user.click(within(sheet).getByRole('switch', { name: 'Nutrition' }));
    await user.click(within(sheet).getByRole('button', { name: CUSTOMIZE_TODAY_COPY.done }));

    expect(
      within(rail)
        .getAllByTestId('card-box')
        .map((el) => el.textContent),
    ).toEqual(['Progress body', 'Weight body']);
    expect(screen.getAllByTestId('card-box').map((el) => el.textContent)).toEqual([
      'Workout body',
      'Progress body',
      'Weight body',
    ]);
  });

  it('renders a single user-ordered card list below 75rem so Customize reorder moves rail cards above main cards', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      })),
    );

    const Nutrition = () => <div data-testid="card-box">Nutrition body</div>;
    const Weight = () => <div data-testid="card-box">Weight body</div>;
    const Progress = () => <div data-testid="card-box">Progress body</div>;

    const cards = [
      { id: 'nutrition.today', title: 'Nutrition', order: 20, Component: Nutrition },
      { id: 'body.weightTrend', title: 'Weight trend', order: 40, Component: Weight },
      { id: 'progress-summary', title: 'Progress', order: 50, Component: Progress },
    ] as const;

    render(<TodayPage todayCards={cards} quickActions={[]} onNavigate={() => {}} />);

    expect(screen.queryByRole('complementary', { name: TODAY_COPY.railHeading })).toBeNull();
    expect(screen.getAllByTestId('card-box').map((el) => el.textContent)).toEqual([
      'Nutrition body',
      'Weight body',
      'Progress body',
    ]);

    await user.click(screen.getByRole('button', { name: TODAY_COPY.customizeButton }));
    const sheet = await screen.findByRole('dialog', { name: CUSTOMIZE_TODAY_COPY.title });
    await user.click(
      within(sheet).getByRole('button', { name: CUSTOMIZE_TODAY_COPY.moveUp('Weight trend') }),
    );
    await user.click(within(sheet).getByRole('button', { name: CUSTOMIZE_TODAY_COPY.done }));

    expect(screen.getAllByTestId('card-box').map((el) => el.textContent)).toEqual([
      'Weight body',
      'Nutrition body',
      'Progress body',
    ]);
  });

  it('keeps notice reservation past 800 ms until the card mounts, then releases immediately so dismissal leaves no grey box', async () => {
    vi.useFakeTimers();
    const EmptyNotice = () => null;
    let setNoticeVisible: ((v: boolean) => void) | null = null;
    const DelayedNotice = () => {
      const [shown, setShown] = useState(false);
      setNoticeVisible = setShown;
      return shown ? <div data-testid="notice-body">Setup notice</div> : null;
    };

    const { container } = render(
      <TodayPage
        todayCards={[
          { id: 'targets.lowIntake', title: 'Low intake', order: 5, Component: EmptyNotice },
          { id: 'targets.setup', title: 'Setup', order: 10, Component: DelayedNotice },
        ]}
        quickActions={[]}
        noticeHints={new Set(['targets.setup'])}
        onNavigate={() => {}}
      />,
    );

    // Reservation must survive past the old 800 ms clock while the card is still loading.
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(container.querySelector('.empty\\:bg-surface-sunken')).not.toBeNull();

    // Once the card actually renders its content, MutationObserver releases the reservation.
    act(() => {
      setNoticeVisible?.(true);
    });
    expect(screen.getByTestId('notice-body')).toBeInTheDocument();
    await act(async () => {
      await Promise.resolve();
    });
    expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();

    // Dismissing the card collapses the wrapper cleanly with empty:hidden.
    act(() => {
      setNoticeVisible?.(false);
    });
    expect(screen.queryByTestId('notice-body')).toBeNull();
    const emptyWrappers = [...container.querySelectorAll('div')].filter((div) =>
      div.className.includes('empty:hidden'),
    );
    expect(emptyWrappers.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();
  });

  it('releases notice reservation immediately when a hinted card settles on rendering null (N7)', () => {
    vi.useFakeTimers();
    const SettledNullNotice = () => {
      useReleaseTodayNotice(true);
      return null;
    };
    const { container } = render(
      <TodayPage
        todayCards={[
          { id: 'targets.setup', title: 'Setup', order: 10, Component: SettledNullNotice },
        ]}
        quickActions={[]}
        noticeHints={new Set(['targets.setup'])}
        onNavigate={() => {}}
      />,
    );
    expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();
  });

  it('holds notice reservation through CHUNK_FAILURE_GRACE_MS until CardErrorBoundary mounts the error card (N12)', async () => {
    vi.useFakeTimers();
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    resetQuietChunkForTests();
    const FailingLazy = retryableLazy(() => Promise.reject(new TypeError('chunk aborted')));
    const FailingNoticeHost = () => (
      <Suspense fallback={null}>
        <FailingLazy />
      </Suspense>
    );
    class TestCardBoundary extends Component<
      { readonly children: ReactNode },
      { readonly failed: boolean }
    > {
      override state = { failed: false };
      static getDerivedStateFromError() {
        return { failed: true };
      }
      override render(): ReactNode {
        return this.state.failed ? (
          <div role="alert">Couldn&apos;t load this card</div>
        ) : (
          this.props.children
        );
      }
    }

    try {
      const { container } = render(
        <TodayPage
          todayCards={[
            { id: 'checkin.due', title: 'Check-in', order: 10, Component: FailingNoticeHost },
          ]}
          quickActions={[]}
          noticeHints={new Set(['checkin.due'])}
          renderCardWrapper={(_id, child) => <TestCardBoundary>{child}</TestCardBoundary>}
          onNavigate={() => {}}
        />,
      );

      // While inside CHUNK_FAILURE_GRACE_MS and the one automatic re-import's own grace (K44), keep
      // the 150 px reserve so the page does not collapse up and then jump back down when the error
      // card mounts.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 2 - 100);
      });
      expect(container.querySelector('.empty\\:bg-surface-sunken')).not.toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();

      // Once the retry's grace period ends, the error card mounts in the slot and releases the reserve.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this card");
      expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it('releases checkin.due reservation via CheckInDueCard null path when no check-in is due (N7, N13)', async () => {
    await deleteDatabase();
    await ensureMeta(getDb());
    const checkInCard = targetsContributions.todayCards?.find((c) => c.id === 'checkin.due');
    expect(checkInCard).toBeDefined();
    const rootRoute = createRootRoute({
      component: () => (
        <TodayPage
          todayCards={checkInCard ? [checkInCard] : []}
          quickActions={[]}
          noticeHints={new Set(['checkin.due'])}
          onNavigate={() => {}}
        />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ['/'] }),
    });
    try {
      const { container } = render(<RouterProvider router={router} />);
      await screen.findByRole('heading', { level: 1 });
      await waitFor(
        () => {
          expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();
        },
        { timeout: 2000 },
      );
    } finally {
      closeDb();
      await deleteDatabase();
    }
  });

  it('records castiron:notice-safety-timeout only when the 6 s safety timer fires, not when the card mounts first (A-f1b)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const NeverMounts = () => null;
    let setMounted: ((v: boolean) => void) | null = null;
    const MountsInTime = () => {
      const [shown, setShown] = useState(false);
      setMounted = setShown;
      return shown ? <div data-testid="mounted-notice">Notice</div> : null;
    };

    try {
      // Case 1: card mounts before 6 s — no safety-timeout mark even after 6 s elapses.
      performance.clearMarks('castiron:notice-safety-timeout');
      const first = render(
        <TodayPage
          todayCards={[{ id: 'targets.setup', title: 'Setup', order: 10, Component: MountsInTime }]}
          quickActions={[]}
          noticeHints={new Set(['targets.setup'])}
          onNavigate={() => {}}
        />,
      );
      act(() => {
        setMounted?.(true);
      });
      await act(async () => {
        await Promise.resolve();
      });
      act(() => {
        vi.advanceTimersByTime(6500);
      });
      expect(performance.getEntriesByName('castiron:notice-safety-timeout').length).toBe(0);
      first.unmount();

      // Case 2: hinted card never mounts or reports empty — 6 s safety timer marks and releases.
      performance.clearMarks('castiron:notice-safety-timeout');
      const { container } = render(
        <TodayPage
          todayCards={[
            { id: 'targets.lowIntake', title: 'Low intake', order: 5, Component: NeverMounts },
          ]}
          quickActions={[]}
          noticeHints={new Set(['targets.lowIntake'])}
          onNavigate={() => {}}
        />,
      );
      act(() => {
        vi.advanceTimersByTime(5900);
      });
      expect(container.querySelector('.empty\\:bg-surface-sunken')).not.toBeNull();
      expect(performance.getEntriesByName('castiron:notice-safety-timeout').length).toBe(0);

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(container.querySelector('.empty\\:bg-surface-sunken')).toBeNull();
      expect(performance.getEntriesByName('castiron:notice-safety-timeout').length).toBe(1);
    } finally {
      performance.clearMarks('castiron:notice-safety-timeout');
    }
  });
});
