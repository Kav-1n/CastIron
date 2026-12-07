import { afterEach, describe, expect, it, vi } from 'vitest';
import { idle, IDLE_FALLBACK_DELAY_MS, runWhenIdle } from './idle.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('runWhenIdle', () => {
  it('uses requestIdleCallback with the timeout when it exists', () => {
    const request = vi.fn((cb: IdleRequestCallback) => {
      cb({ didTimeout: false, timeRemaining: () => 10 });
      return 7;
    });
    const cancel = vi.fn();
    vi.stubGlobal('requestIdleCallback', request);
    vi.stubGlobal('cancelIdleCallback', cancel);
    const fn = vi.fn();
    const stop = runWhenIdle(fn, { timeout: 500 });
    expect(fn).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith(expect.any(Function), { timeout: 500 });
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('falls back to setTimeout (Safari) and can be cancelled', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const fn = vi.fn();
    runWhenIdle(fn);
    vi.advanceTimersByTime(IDLE_FALLBACK_DELAY_MS - 1);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledOnce();

    const cancelled = vi.fn();
    const stop = runWhenIdle(cancelled);
    stop();
    vi.advanceTimersByTime(1000);
    expect(cancelled).not.toHaveBeenCalled();
  });

  it('never waits longer than the timeout in the fallback', () => {
    vi.useFakeTimers();
    vi.stubGlobal('requestIdleCallback', undefined);
    const fn = vi.fn();
    runWhenIdle(fn, { timeout: 5 });
    vi.advanceTimersByTime(5);
    expect(fn).toHaveBeenCalledOnce();
  });
});

describe('idle', () => {
  it('resolves at the next idle period', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    await expect(idle({ timeout: 1 })).resolves.toBeUndefined();
  });
});
