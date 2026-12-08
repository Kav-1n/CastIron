import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { useToday } from './chrome';

describe('progress chrome useToday', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-exports useCurrentDay and rolls over across local midnight', () => {
    expect(useToday).toBe(useCurrentDay);

    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 15, 23, 59, 30, 0));

    const { result, unmount } = renderHook(() => useToday());
    expect(result.current).toBe('2026-06-15');

    act(() => {
      vi.advanceTimersByTime(31_000);
    });
    expect(result.current).toBe('2026-06-16');

    unmount();
  });
});
