import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCurrentDay } from '@/lib/useCurrentDay';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useCurrentDay', () => {
  it('rolls over to the new day at local midnight and re-arms for the next night', () => {
    vi.setSystemTime(new Date(2026, 11, 7, 23, 59, 30));
    const { result } = renderHook(() => useCurrentDay());
    expect(result.current).toBe('2026-12-07');

    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current).toBe('2026-12-07');

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe('2026-12-08');

    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe('2026-12-09');
  });

  it('rolls over at local midnight on both spring-forward (23 h) and fall-back (25 h) DST nights', () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/New_York';
    try {
      // Spring-forward in America/New_York: 2026-03-08 has 23 hours.
      vi.setSystemTime(new Date(2026, 2, 8, 0, 1, 0));
      const spring = renderHook(() => useCurrentDay());
      expect(spring.result.current).toBe('2026-03-08');

      act(() => {
        vi.advanceTimersByTime(22 * 60 * 60 * 1000 + 58 * 60 * 1000);
      });
      expect(spring.result.current).toBe('2026-03-08');

      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      expect(spring.result.current).toBe('2026-03-09');
      spring.unmount();

      // Fall-back in America/New_York: 2026-11-01 has 25 hours.
      vi.setSystemTime(new Date(2026, 10, 1, 0, 1, 0));
      const fall = renderHook(() => useCurrentDay());
      expect(fall.result.current).toBe('2026-11-01');

      // After 24 h it is still 2026-11-01 23:01 local time.
      act(() => {
        vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      });
      expect(fall.result.current).toBe('2026-11-01');

      act(() => {
        vi.advanceTimersByTime(59 * 60 * 1000 + 1_000);
      });
      expect(fall.result.current).toBe('2026-11-02');
      fall.unmount();
    } finally {
      if (previousTz === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTz;
      }
    }
  });

  it('refreshes on visibilitychange (when visible) and focus wake-ups', () => {
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
    const { result } = renderHook(() => useCurrentDay());
    expect(result.current).toBe('2026-12-07');

    // Hidden visibilitychange does not update.
    const visibilitySpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    vi.setSystemTime(new Date(2026, 11, 8, 8, 0, 0));
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-12-07');

    // Visible visibilitychange updates and re-arms the timer.
    visibilitySpy.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-12-08');

    // Window focus wake-up updates too.
    vi.setSystemTime(new Date(2026, 11, 9, 8, 0, 0));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(result.current).toBe('2026-12-09');
    visibilitySpy.mockRestore();
  });

  it('clears its timer and removes listeners on unmount', () => {
    const docRemove = vi.spyOn(document, 'removeEventListener');
    const winRemove = vi.spyOn(window, 'removeEventListener');
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));

    const { unmount } = renderHook(() => useCurrentDay());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(docRemove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(winRemove).toHaveBeenCalledWith('focus', expect.any(Function));

    docRemove.mockRestore();
    winRemove.mockRestore();
  });
});
