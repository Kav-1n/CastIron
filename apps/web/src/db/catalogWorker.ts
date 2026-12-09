/**
 * Starts the catalog load in a module worker (PERF-K99) and takes its result, so the fetches, digests, parse,
 * validation and writes never put a long task on the main thread. See `catalog.worker.ts`.
 *
 * Loaded with a dynamic `import()` by `catalogStatus.ts`, so it stays out of the initial route. Resolves null when the
 * worker cannot run (no `Worker`, a failed start, a worker error before its result); the caller then runs the load
 * in-process, which is safe because a load is idempotent and runs under the `castiron-catalog` lock.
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
    (entry.data === null || typeof entry.data === 'object')
  );
}

/** Narrows a worker message to a known reply; anything else is ignored. */
export function parseCatalogWorkerReply(value: unknown): CatalogWorkerReply | null {
  if (typeof value !== 'object' || value === null) return null;
  const reply = value as { type?: unknown; entry?: unknown; result?: unknown };
  if (reply.type === 'log' && isLogEntry(reply.entry)) return { type: 'log', entry: reply.entry };
  if (reply.type === 'done' && RESULTS.includes(reply.result as CatalogLoadResult)) {
    return { type: 'done', result: reply.result as CatalogLoadResult };
  }
  return null;
}

/**
 * Runs one catalog load in a worker. Resolves with its result, or null when the worker could not deliver one (the
 * caller falls back to an in-process load). Never rejects. The worker is terminated once it has answered or failed.
 */
export function runCatalogLoadInWorker(
  factory?: CatalogWorkerFactory,
): Promise<CatalogLoadResult | null> {
  if (factory === undefined && typeof Worker !== 'function') return Promise.resolve(null);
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
    const finish = (result: CatalogLoadResult | null): void => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(result);
    };
    worker.addEventListener('message', (event) => {
      const reply = parseCatalogWorkerReply((event as MessageEvent<unknown>).data);
      if (reply === null || settled) return;
      if (reply.type === 'log') {
        const { level, area, code, data } = reply.entry;
        log(level, area, code, data ?? undefined);
      } else {
        finish(reply.result);
      }
    });
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      if (settled) return;
      log('warn', 'catalog', 'worker.failed', { reason: 'error' });
      finish(null);
    });
    worker.addEventListener('messageerror', () => {
      if (settled) return;
      log('warn', 'catalog', 'worker.failed', { reason: 'message' });
      finish(null);
    });
    try {
      worker.postMessage({ type: 'load' });
    } catch {
      log('warn', 'catalog', 'worker.failed', { reason: 'post' });
      finish(null);
    }
  });
}
