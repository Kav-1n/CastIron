/**
 * The shared Open Food Facts request limiter (B5b-1 D4/D5).
 *
 * Open Food Facts asks clients to keep product lookups modest, and their search service is stricter still. One limiter
 * per tab covers both: a request starts at least `OFF_MIN_INTERVAL_MS` (6 s) after the previous one started, whichever
 * kind it was. A request that has to wait is queued, never dropped, and told how long (`onWait`) so the screen can say
 * "Searching again in a moment".
 *
 * A second *search* queued behind the first replaces it (`supersede: 'search'`): the earlier one resolves as
 * `superseded` and only the newest runs when the window opens, because nobody wants results for text they have
 * already replaced. A product lookup never supersedes or is superseded; a scan is always honored.
 *
 * Time comes from `Date.now()` and `setTimeout`, so a Playwright fake clock drives it.
 */

/** Minimum gap between two request starts, in milliseconds. */
export const OFF_MIN_INTERVAL_MS = 6000;

export type Limited<T> =
  { readonly status: 'done'; readonly value: T } | { readonly status: 'superseded' };

export interface LimiterRunOptions {
  /** A queued request with the same key that hasn't started is replaced by this one. */
  readonly supersede?: string;
  /** Called once with the wait in ms when the request can't start now. */
  readonly onWait?: (waitMs: number) => void;
  /** Aborting removes a queued request (it resolves as `superseded`). */
  readonly signal?: AbortSignal;
}

export interface OffLimiter {
  run<T>(task: () => Promise<T>, options?: LimiterRunOptions): Promise<Limited<T>>;
  /** Milliseconds until a request could start now (0 when it could). */
  waitMs(): number;
  /** Requests waiting for the window. */
  readonly queued: number;
}

export interface OffLimiterOptions {
  readonly intervalMs?: number;
  readonly now?: () => number;
  readonly setTimer?: (run: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

interface Entry {
  readonly start: () => void;
  readonly drop: () => void;
  readonly key: string | undefined;
  readonly onWait: ((waitMs: number) => void) | undefined;
  waitReported: boolean;
}

export function createOffLimiter(options: OffLimiterOptions = {}): OffLimiter {
  const intervalMs = options.intervalMs ?? OFF_MIN_INTERVAL_MS;
  const now = options.now ?? (() => Date.now());
  const setTimer = options.setTimer ?? ((run, ms) => globalThis.setTimeout(run, ms));
  const clearTimer =
    options.clearTimer ??
    ((handle) => {
      globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
    });
  const queue: Entry[] = [];
  let lastStart = Number.NEGATIVE_INFINITY;
  let timer: unknown = null;

  const waitMs = (): number => Math.max(0, lastStart + intervalMs - now());

  function pump(): void {
    if (timer !== null) return;
    const head = queue[0];
    if (head === undefined) return;
    const wait = waitMs();
    if (wait <= 0) {
      queue.shift();
      lastStart = now();
      head.start();
      pump();
      return;
    }
    for (const entry of queue) {
      if (!entry.waitReported) {
        entry.waitReported = true;
        entry.onWait?.(wait);
      }
    }
    timer = setTimer(() => {
      timer = null;
      pump();
    }, wait);
  }

  return {
    get queued() {
      return queue.length;
    },
    waitMs,
    run<T>(task: () => Promise<T>, runOptions: LimiterRunOptions = {}): Promise<Limited<T>> {
      return new Promise<Limited<T>>((resolve, reject) => {
        if (runOptions.signal?.aborted) {
          resolve({ status: 'superseded' });
          return;
        }
        if (runOptions.supersede !== undefined) {
          for (let index = queue.length - 1; index >= 0; index -= 1) {
            const queued = queue[index];
            if (queued?.key === runOptions.supersede) {
              queue.splice(index, 1);
              queued.drop();
            }
          }
        }
        const entry: Entry = {
          key: runOptions.supersede,
          onWait: runOptions.onWait,
          waitReported: false,
          start: () => {
            runOptions.signal?.removeEventListener('abort', onAbort);
            task().then(
              (value) => {
                resolve({ status: 'done', value });
              },
              (error: unknown) => {
                reject(error instanceof Error ? error : new Error(String(error)));
              },
            );
          },
          drop: () => {
            runOptions.signal?.removeEventListener('abort', onAbort);
            resolve({ status: 'superseded' });
          },
        };
        function onAbort(): void {
          const at = queue.indexOf(entry);
          if (at === -1) return;
          queue.splice(at, 1);
          entry.drop();
          if (queue.length === 0 && timer !== null) {
            clearTimer(timer);
            timer = null;
          }
        }
        runOptions.signal?.addEventListener('abort', onAbort, { once: true });
        queue.push(entry);
        if (timer !== null) {
          entry.waitReported = true;
          entry.onWait?.(waitMs());
        } else {
          pump();
        }
      });
    },
  };
}

let shared: OffLimiter | null = null;

/** The tab's one limiter, shared by product lookups and name searches. */
export function getOffLimiter(): OffLimiter {
  shared ??= createOffLimiter();
  return shared;
}

/** Test hook: replaces (or with no argument, clears) the shared limiter. */
export function setOffLimiterForTests(limiter: OffLimiter | null): void {
  shared = limiter;
}
