/**
 * Idle scheduling (ARCHITECTURE §3.2, §6): runs work when the main thread is idle, with `requestIdleCallback` where
 * it exists (not in Safari) and a `setTimeout` fallback elsewhere.
 */

export interface IdleOptions {
  /** The longest wait before the work runs anyway, in ms. Default 2,000. */
  readonly timeout?: number;
}

/** Delay of the `setTimeout` fallback: long enough to let the first paint and input handlers go first. */
export const IDLE_FALLBACK_DELAY_MS = 50;

/** Schedules `fn` at idle. Returns a function that cancels it if it hasn't run yet. */
export function runWhenIdle(fn: () => void, options: IdleOptions = {}): () => void {
  const timeout = options.timeout ?? 2000;
  if (typeof globalThis.requestIdleCallback === 'function') {
    const handle = globalThis.requestIdleCallback(
      () => {
        fn();
      },
      { timeout },
    );
    return () => {
      globalThis.cancelIdleCallback(handle);
    };
  }
  const handle = setTimeout(fn, Math.min(IDLE_FALLBACK_DELAY_MS, timeout));
  return () => {
    clearTimeout(handle);
  };
}

/** Resolves at the next idle period. */
export function idle(options: IdleOptions = {}): Promise<void> {
  return new Promise((resolve) => {
    runWhenIdle(resolve, options);
  });
}
