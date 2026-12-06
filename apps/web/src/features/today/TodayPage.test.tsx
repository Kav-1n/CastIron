import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDayHeading, todayDay } from '@/lib/dates';
import { TodayPage } from './TodayPage';

describe('features/today/TodayPage midnight and visibility date refresh', () => {
  afterEach(() => {
    vi.useRealTimers();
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

    // Spring-forward day (2026-03-08: 23h in US/Canada DST zones, 24h elsewhere)
    const springStart = new Date(2026, 2, 8, 1, 30, 0, 0);
    vi.setSystemTime(springStart);

    const { unmount } = render(
      <TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />,
    );
    const springDay1 = todayDay(springStart);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      formatDayHeading(springDay1, { today: springDay1, style: 'long' }),
    );

    const springDelayToMidnight =
      new Date(2026, 2, 9, 0, 0, 0, 50).getTime() - springStart.getTime();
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

    // Fall-back day (2026-11-01: 25h in US/Canada DST zones, 24h elsewhere)
    const fallStart = new Date(2026, 10, 1, 0, 30, 0, 0);
    vi.setSystemTime(fallStart);

    render(<TodayPage todayCards={[]} quickActions={[]} onNavigate={() => {}} />);
    const fallDay1 = todayDay(fallStart);
    const fallDelayToMidnight = new Date(2026, 10, 2, 0, 0, 0, 50).getTime() - fallStart.getTime();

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
});
