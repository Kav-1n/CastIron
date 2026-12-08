import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DESKTOP_MEDIA_QUERY, useIsDesktop } from './useIsDesktop';

describe('lib/useIsDesktop', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('defaults to false when matchMedia is absent and reacts to (min-width: 1024px) changes and unsubscribes on unmount', () => {
    vi.stubGlobal('matchMedia', undefined);
    const absent = renderHook(() => useIsDesktop());
    expect(absent.result.current).toBe(false);
    absent.unmount();

    let matches = false;
    const listeners = new Set<() => void>();
    const addEventListener = vi.fn((_type: string, cb: () => void) => {
      listeners.add(cb);
    });
    const removeEventListener = vi.fn((_type: string, cb: () => void) => {
      listeners.delete(cb);
    });
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({
        media: query,
        get matches() {
          return query === DESKTOP_MEDIA_QUERY ? matches : false;
        },
        addEventListener,
        removeEventListener,
      })),
    );

    const view = renderHook(() => useIsDesktop());
    expect(view.result.current).toBe(false);
    expect(listeners.size).toBe(1);

    act(() => {
      matches = true;
      for (const cb of listeners) cb();
    });
    expect(view.result.current).toBe(true);

    view.unmount();
    expect(listeners.size).toBe(0);
    expect(removeEventListener).toHaveBeenCalledOnce();
  });
});
