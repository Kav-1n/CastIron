/**
 * Starts the catalog load in a module worker (PERF-K99) and takes its result, so the fetches, digests, parse,
 * validation and writes never put a long task on the main thread. See `catalog.worker.ts` for the protocol.
 *
 * Loaded with a dynamic `import()` by `catalogStatus.ts`, so it stays out of the initial route. Resolves null when the
 * worker cannot deliver a result; the caller then runs the load in-process, which is safe because a load is
 * idempotent and runs under the `castiron-catalog` lock. Every null comes after `terminate()`, which ends the worker's
 * transactions and frees its Web Lock, so the in-process load never runs beside a live worker.
 *
 * Bounded waits (review M1, like `sync/crypto-client.ts` for K34):
 * - `READY_TIMEOUT_MS` from the start until the worker's `ready`, for a worker whose script never ran (a silently
 *   aborted fetch on WebKit, a scope check that failed);
 * - then `WATCHDOG_MS` of silence: every message from the worker (a heartbeat every `HEARTBEAT_MS`, a log line)
 *   re-arms it, so a slow download or a wait for another tab's load is never cut off; only a worker that stopped
 *   answering (killed, wedged) is dropped.
 * Both timers re-arm a fresh window when they fire more than `WATCHDOG_LATE_MS` past due (page suspension).
 */
import { LOG_LEVELS, log, type LogEntry, type LogLevel } from '../lib/log.ts';
import type { CatalogWorkerReply, CatalogWorkerRequest } from './catalog.worker.ts';
import type { CatalogLoadResult } from './catalog.ts';

/** The part of a `Worker` this client uses. */
export interface CatalogWorkerPort {
  postMessage(message: CatalogWorkerRequest): void;
  addEventListener(
    type: 'message' | 'messageerror' | 'error',
    listener: (event: Event) => void,
  ): void;
  terminate(): void;
}

export type CatalogWorkerFactory = () => CatalogWorkerPort;

/**
 * How long a new worker has to post `ready`. As in `crypto-client.ts`: a cold start on a slow phone first downloads
 * the worker chunk (about 63 KB gzip, usually already in the service worker's precache) and compiles it.
 */
export const READY_TIMEOUT_MS = 30_000;

/**
 * How long a ready worker may stay silent. A live load posts a heartbeat every 5 s (`HEARTBEAT_MS`) from a timer, so
 * network waits and Web Lock waits, however long, keep it alive. Beats pause only during one synchronous step in the
 * worker; the longest is parsing and validating the 6.8 MB foods bundle, about 1.3 s at 4x CPU throttling (PERF-K99
 * profile). 60 s covers twelve missed beats, far beyond that step on a slow phone.
 */
export const WATCHDOG_MS = 60_000;

/**
 * A timer (ready or watchdog) that fires this much later than due means the page was suspended (a background tab, a
 * locked phone), and the worker with it, so it starts a fresh window instead of dropping the worker.
 */
export const WATCHDOG_LATE_MS = 10_000;

const RESULTS: readonly CatalogLoadResult[] = ['unchanged', 'updated', 'failed'];

function defaultFactory(): CatalogWorkerPort {
  return new Worker(new URL('./catalog.worker.ts', import.meta.url), {
    type: 'module',
    name: 'castiron-catalog',
  });
}

function isLogEntry(value: unknown): value is LogEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Partial<Record<keyof LogEntry, unknown>>;
  return (
    LOG_LEVELS.includes(entry.level as LogLevel) &&
    typeof entry.area === 'string' &&
    typeof entry.code === 'string' &&
    (entry.data === null || (typeof entry.data === 'object' && !Array.isArray(entry.data)))
  );
}

/** Narrows a worker message to a known reply; anything else is ignored. */
export function parseCatalogWorkerReply(value: unknown): CatalogWorkerReply | null {
  if (typeof value !== 'object' || value === null) return null;
  const reply = value as {
    type?: unknown;
    entry?: unknown;
    result?: unknown;
    missing?: unknown;
    error?: unknown;
  };
  switch (reply.type) {
    case 'ready':
    case 'heartbeat':
      return { type: reply.type };
    case 'log':
      return isLogEntry(reply.entry) ? { type: 'log', entry: reply.entry } : null;
    case 'done':
      return RESULTS.includes(reply.result as CatalogLoadResult)
        ? { type: 'done', result: reply.result as CatalogLoadResult }
        : null;
    case 'unavailable':
      return typeof reply.missing === 'string'
        ? { type: 'unavailable', missing: reply.missing }
        : null;
    case 'error':
      return typeof reply.error === 'string' ? { type: 'error', error: reply.error } : null;
    default:
      return null;
  }
}

/** Whether this context can run the worker path: a `Worker`, and a `BroadcastChannel` to hear its writes (m2). */
function workerPathAvailable(): boolean {
  return typeof Worker === 'function' && typeof BroadcastChannel === 'function';
}

/**
 * Runs one catalog load in a worker. Resolves with its result, or null when the worker could not deliver one (the
 * caller falls back to an in-process load). Never rejects. The worker is terminated once it has answered or failed.
 *
 * Without a `BroadcastChannel` the page would not hear the worker's writes (Dexie's live-query signal and
 * `castiron-data` both ride on it), so the default path also resolves null at once there.
 */
export function runCatalogLoadInWorker(
  factory?: CatalogWorkerFactory,
  verifyCounts = false,
): Promise<CatalogLoadResult | null> {
  if (factory === undefined && !workerPathAvailable()) return Promise.resolve(null);
  const make = factory ?? defaultFactory;
  return new Promise((resolve) => {
    let worker: CatalogWorkerPort;
    try {
      worker = make();
    } catch {
      log('warn', 'catalog', 'worker.failed', { reason: 'start' });
      resolve(null);
      return;
    }
    let settled = false;
    let ready = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const clearTimer = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const finish = (result: CatalogLoadResult | null): void => {
      if (settled) return;
      settled = true;
      clearTimer();
      worker.terminate();
      resolve(result);
    };
    const fail = (data: Readonly<Record<string, string>>): void => {
      if (settled) return;
      log('warn', 'catalog', 'worker.failed', data);
      finish(null);
    };
    const armTimer = (waitMs: number, phase: 'ready' | 'load'): void => {
      clearTimer();
      const due = Date.now() + waitMs;
      timer = setTimeout(() => {
        if (Date.now() - due > WATCHDOG_LATE_MS) armTimer(waitMs, phase);
        else fail({ reason: 'timeout', phase });
      }, waitMs);
    };
    const armWatchdog = (): void => {
      armTimer(WATCHDOG_MS, 'load');
    };

    worker.addEventListener('message', (event) => {
      const reply = parseCatalogWorkerReply((event as MessageEvent<unknown>).data);
      if (reply === null || settled) return;
      switch (reply.type) {
        case 'ready':
          ready = true;
          armWatchdog();
          break;
        case 'heartbeat':
          if (ready) armWatchdog();
          break;
        case 'log': {
          if (ready) armWatchdog();
          const { level, area, code, data } = reply.entry;
          log(level, area, code, data ?? undefined);
          break;
        }
        case 'done':
          finish(reply.result);
          break;
        case 'unavailable':
          fail({ reason: 'unavailable', missing: reply.missing });
          break;
        case 'error':
          fail({ reason: 'crashed', error: reply.error });
          break;
      }
    });
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      fail({ reason: 'error' });
    });
    worker.addEventListener('messageerror', () => {
      fail({ reason: 'message' });
    });
    armTimer(READY_TIMEOUT_MS, 'ready');
    try {
      worker.postMessage(verifyCounts ? { type: 'load', verifyCounts } : { type: 'load' });
    } catch {
      fail({ reason: 'post' });
    }
  });
}
