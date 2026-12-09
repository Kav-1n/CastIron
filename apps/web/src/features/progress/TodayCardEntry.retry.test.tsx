import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { renderInRouter } from './test/render';

// The card's own chunk fails while `failures` is above zero (offline after a deploy), then loads.
const chunk = vi.hoisted(() => ({ failures: 0, loads: 0 }));
vi.mock('./TodayCard', () => {
  chunk.loads += 1;
  if (chunk.failures > 0) {
    chunk.failures -= 1;
    throw new Error('Failed to fetch dynamically imported module: TodayCard');
  }
  return { default: () => <div data-testid="today-progress">Progress card</div> };
});

const RETRY = { name: /try again|retry/i } as const;

/** Lets real I/O (module loading) and React's scheduler run without moving the fake clock. */
async function flushReal(rounds = 20): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
  }
}

/** Waits (on the real clock) until the grace-period timer of a failed import is scheduled. */
async function untilTimerScheduled(): Promise<void> {
  const start = Date.now();
  while (vi.getTimerCount() === 0 && Date.now() - start < 15_000) await flushReal(1);
  expect(vi.getTimerCount(), 'a grace-period timer is pending').toBeGreaterThan(0);
}

describe('Today card chunk failure (Q3F-1 m-2)', () => {
  beforeAll(async () => {
    await import('./lazyPages');
  }, 180_000);
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows Retry after one grace period, not two, and Retry loads the card', async () => {
    chunk.failures = 1;
    // Offline while the chunk fails, so quietChunk does not import it once more after the grace period (R1).
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    // React reports the caught chunk error; the boundary handles it.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Only the timers the grace period uses are fake; module loading and React's scheduler stay real.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { TodayCardEntry } = await import('./TodayCardEntry');
    renderInRouter(<TodayCardEntry />);

    await untilTimerScheduled();
    expect(screen.queryByRole('button', RETRY)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS);
    });
    await flushReal();
    // A second quietChunk around the same load would hold the error for another grace period here.
    expect(vi.getTimerCount(), 'no second grace period pending').toBe(0);
    const retry = screen.getByRole('button', RETRY);
    expect(screen.getByTestId('progress-today-error')).toBeTruthy();

    // Back online, the user's Retry loads the card.
    offline.mockRestore();
    vi.useRealTimers();
    fireEvent.click(retry);
    expect(await screen.findByTestId('today-progress')).toBeTruthy();
    expect(screen.queryByTestId('progress-today-error')).toBeNull();
    expect(chunk.loads).toBe(2);
  });
});
