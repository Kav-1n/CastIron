import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToday } from './useToday';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useToday', () => {
  it('rolls over to the new day at local midnight', () => {
    vi.setSystemTime(new Date(2026, 11, 7, 23, 59, 30));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-12-07');
    act(() => {
      vi.advanceTimersByTime(29_000);
    });
    expect(result.current).toBe('2026-12-07');
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(result.current).toBe('2026-12-08');
    // And again at the next midnight (the timer is re-armed).
    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    });
    expect(result.current).toBe('2026-12-09');
  });

  it('refreshes when the page becomes visible or regains focus after the day changed', () => {
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
    const { result } = renderHook(() => useToday());
    vi.setSystemTime(new Date(2026, 11, 8, 8, 0, 0));
    expect(result.current).toBe('2026-12-07');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-12-08');
    vi.setSystemTime(new Date(2026, 11, 9, 8, 0, 0));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(result.current).toBe('2026-12-09');
  });

  it('stops listening and clears its timer on unmount', () => {
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
    const { unmount } = renderHook(() => useToday());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
