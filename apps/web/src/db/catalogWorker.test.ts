import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLog, setLogSink, type LogEntry } from '../lib/log.ts';
import {
  parseCatalogWorkerReply,
  READY_TIMEOUT_MS,
  runCatalogLoadInWorker,
  WATCHDOG_LATE_MS,
  WATCHDOG_MS,
  type CatalogWorkerPort,
} from './catalogWorker.ts';
import { HEARTBEAT_MS } from './catalog.worker.ts';

type Listener = (event: Event) => void;

/** A fake `Worker`: records what the client posts and lets a test dispatch the worker's events. */
class FakeWorker implements CatalogWorkerPort {
  readonly posted: unknown[] = [];
  terminated = 0;
  private readonly listeners = new Map<string, Listener[]>();
  private readonly onPost: ((worker: FakeWorker) => void) | undefined;

  constructor(onPost?: (worker: FakeWorker) => void) {
    this.onPost = onPost;
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
    this.onPost?.(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  terminate(): void {
    this.terminated += 1;
    order.push('terminate');
  }

  reply(data: unknown): void {
    this.dispatch('message', new MessageEvent('message', { data }));
  }

  dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

let logs: LogEntry[];
/** What happened, in order: `terminate` (the worker is gone) and `settled` (the caller may run its fallback). */
let order: string[];

/** Starts a load on `worker` and records when it settles. */
function start(worker: FakeWorker) {
  let value: unknown = 'pending';
  const promise = runCatalogLoadInWorker(() => worker).then((result) => {
    order.push('settled');
    value = result;
    return result;
  });
  return { promise, value: () => value };
}

beforeEach(() => {
  logs = [];
  order = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
});

afterEach(() => {
  resetLog();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const ENTRY: LogEntry = {
  at: 1,
  level: 'info',
  area: 'catalog',
  code: 'updated',
  data: { validated: 2, foods: 3 },
};

describe('runCatalogLoadInWorker', () => {
  it('forwards the Diagnostics count check to the worker', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'done', result: 'unchanged' });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker, true)).toBe('unchanged');
    expect(worker.posted).toEqual([{ type: 'load', verifyCounts: true }]);
  });

  it('posts one load request and resolves with the worker result, then terminates it', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'done', result: 'updated' });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('updated');
    expect(worker.posted).toEqual([{ type: 'load' }]);
    expect(worker.terminated).toBe(1);
  });

  it("re-logs the worker's log lines in this context", async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'log', entry: ENTRY });
        w.reply({ type: 'log', entry: { ...ENTRY, level: 'warn', code: 'failed', data: null } });
        w.reply({ type: 'done', result: 'failed' });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('failed');
    expect(logs).toMatchObject([
      { level: 'info', area: 'catalog', code: 'updated', data: { validated: 2, foods: 3 } },
      { level: 'warn', area: 'catalog', code: 'failed', data: null },
    ]);
  });

  it('ignores malformed messages and anything after the result', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply(null);
        w.reply({ type: 'done', result: 'maybe' });
        w.reply({ type: 'log', entry: { level: 'loud', area: 'catalog', code: 'x', data: null } });
        w.reply({ type: 'done', result: 'unchanged' });
        w.reply({ type: 'done', result: 'updated' });
        w.reply({ type: 'log', entry: ENTRY });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('unchanged');
    expect(logs).toEqual([]);
    expect(worker.terminated).toBe(1);
  });

  it('resolves null and logs when the worker errors before its result', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.dispatch('error', new Event('error', { cancelable: true }));
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(worker.terminated).toBe(1);
    expect(logs).toMatchObject([
      { level: 'warn', code: 'worker.failed', data: { reason: 'error' } },
    ]);
  });

  it('resolves null on a message that cannot be deserialized', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.dispatch('messageerror', new MessageEvent('messageerror'));
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(logs).toMatchObject([{ code: 'worker.failed', data: { reason: 'message' } }]);
  });

  it('resolves null when the worker cannot be created', async () => {
    const result = await runCatalogLoadInWorker(() => {
      throw new Error('blocked by CSP');
    });
    expect(result).toBeNull();
    expect(logs).toMatchObject([{ code: 'worker.failed', data: { reason: 'start' } }]);
  });

  it('resolves null when the request cannot be posted', async () => {
    const worker = new FakeWorker(() => {
      throw new Error('DataCloneError');
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(worker.terminated).toBe(1);
  });

  it('resolves null without a Worker constructor, logging nothing', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(await runCatalogLoadInWorker()).toBeNull();
    expect(logs).toEqual([]);
  });

  // m2: without BroadcastChannel the page would never hear the worker's writes, so the load stays in-process.
  it('resolves null without a BroadcastChannel, before creating a worker', async () => {
    const created = vi.fn();
    // A plain function stands in for the constructor; `new` on it calls `created`.
    vi.stubGlobal('Worker', function StubWorker(): void {
      created();
    });
    vi.stubGlobal('BroadcastChannel', undefined);
    expect(await runCatalogLoadInWorker()).toBeNull();
    expect(created).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });

  it('creates the worker when both Worker and BroadcastChannel exist', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'done', result: 'unchanged' });
      });
    });
    const created = vi.fn();
    // `new` on a plain function that returns an object yields that object: here the fake worker.
    vi.stubGlobal('Worker', function StubWorker(...args: unknown[]): FakeWorker {
      created(...args);
      return worker;
    });
    expect(typeof BroadcastChannel).toBe('function');
    expect(await runCatalogLoadInWorker()).toBe('unchanged');
    expect(created).toHaveBeenCalledTimes(1);
    expect(created.mock.calls[0]?.[1]).toEqual({ type: 'module', name: 'castiron-catalog' });
  });

  // m1: a worker scope without an API the load needs hands the load back to the page.
  it('resolves null and logs when the worker scope lacks an API the load needs', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'ready' });
        w.reply({ type: 'unavailable', missing: 'indexedDB+navigator.locks' });
      });
    });
    const run = start(worker);
    expect(await run.promise).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs).toMatchObject([
      {
        level: 'warn',
        code: 'worker.failed',
        data: { reason: 'unavailable', missing: 'indexedDB+navigator.locks' },
      },
    ]);
  });

  it('resolves null and logs when the worker reports that its handler threw', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'ready' });
        w.reply({ type: 'error', error: 'TypeError' });
      });
    });
    const run = start(worker);
    expect(await run.promise).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs).toMatchObject([
      { code: 'worker.failed', data: { reason: 'crashed', error: 'TypeError' } },
    ]);
  });
});

// M1: bounded waits. A worker that never starts or stops answering is dropped, and dropped before the caller's
// fallback can run; a live worker, however slow, is never dropped.
describe('runCatalogLoadInWorker timeouts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('drops a worker that never posts ready, after READY_TIMEOUT_MS', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS - 1);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(run.value()).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs).toMatchObject([
      { level: 'warn', code: 'worker.failed', data: { reason: 'timeout', phase: 'ready' } },
    ]);
  });

  it('does not let heartbeats or log lines before ready stand in for ready', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    for (let elapsed = 0; elapsed < READY_TIMEOUT_MS - HEARTBEAT_MS; elapsed += HEARTBEAT_MS) {
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
      worker.reply({ type: 'heartbeat' });
      worker.reply({ type: 'log', entry: ENTRY });
    }
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(run.value()).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs.at(-1)).toMatchObject({
      code: 'worker.failed',
      data: { reason: 'timeout', phase: 'ready' },
    });
  });

  it('drops a worker that goes silent after ready, after WATCHDOG_MS', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    await vi.advanceTimersByTimeAsync(1_000);
    worker.reply({ type: 'ready' });
    // The ready timeout no longer applies once the worker is ready.
    await vi.advanceTimersByTimeAsync(WATCHDOG_MS - 1);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(run.value()).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs).toMatchObject([
      { code: 'worker.failed', data: { reason: 'timeout', phase: 'load' } },
    ]);
  });

  // A slow download or a lock held by another tab: the worker's timer keeps beating while it waits.
  it('never drops a slow load that keeps sending heartbeats', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    worker.reply({ type: 'ready' });
    // Ten minutes of heartbeats, the worker's own interval, with nothing else: far past both timeouts.
    for (let elapsed = 0; elapsed < 10 * 60_000; elapsed += HEARTBEAT_MS) {
      await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
      worker.reply({ type: 'heartbeat' });
    }
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
    worker.reply({ type: 'done', result: 'updated' });
    expect(await run.promise).toBe('updated');
    expect(logs).toEqual([]);
  });

  it('counts log lines as signs of life too', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    worker.reply({ type: 'ready' });
    for (let i = 0; i < 5; i += 1) {
      await vi.advanceTimersByTimeAsync(WATCHDOG_MS - 1_000);
      worker.reply({ type: 'log', entry: ENTRY });
    }
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
  });

  it('gives a fresh window when the watchdog fires late, because the page was suspended', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    worker.reply({ type: 'ready' });
    // A frozen page: the clock moves on while timers do not run, then the overdue watchdog fires at once.
    vi.setSystemTime(Date.now() + WATCHDOG_MS + WATCHDOG_LATE_MS + 60_000);
    await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
    worker.reply({ type: 'heartbeat' });
    worker.reply({ type: 'done', result: 'unchanged' });
    expect(await run.promise).toBe('unchanged');
  });

  it('gives a fresh ready window when the ready timer fires late, because the page was suspended (K99-READY)', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    // Page suspended before the worker could post ready: clock jumps past due + WATCHDOG_LATE_MS.
    vi.setSystemTime(Date.now() + READY_TIMEOUT_MS + WATCHDOG_LATE_MS + 60_000);
    await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);
    worker.reply({ type: 'ready' });
    worker.reply({ type: 'done', result: 'updated' });
    expect(await run.promise).toBe('updated');
    expect(logs).toEqual([]);
  });

  it('drops a worker that still never posts ready after a late ready re-arm, after a fresh READY_TIMEOUT_MS window (K99-READY)', async () => {
    const worker = new FakeWorker();
    const run = start(worker);
    vi.setSystemTime(Date.now() + READY_TIMEOUT_MS + WATCHDOG_LATE_MS + 60_000);
    await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);

    await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS - 1);
    expect(run.value()).toBe('pending');
    expect(worker.terminated).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(run.value()).toBeNull();
    expect(order).toEqual(['terminate', 'settled']);
    expect(logs).toMatchObject([
      { level: 'warn', code: 'worker.failed', data: { reason: 'timeout', phase: 'ready' } },
    ]);
  });

  it('never lets the fallback run beside a live worker: the worker is terminated before null', async () => {
    const cases: ((worker: FakeWorker) => Promise<void>)[] = [
      async () => {
        await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS);
      },
      async (worker) => {
        worker.reply({ type: 'ready' });
        await vi.advanceTimersByTimeAsync(WATCHDOG_MS);
      },
      async (worker) => {
        worker.dispatch('error', new Event('error', { cancelable: true }));
        await Promise.resolve();
      },
      async (worker) => {
        worker.reply({ type: 'unavailable', missing: 'crypto.subtle' });
        await Promise.resolve();
      },
    ];
    for (const drive of cases) {
      order = [];
      const worker = new FakeWorker();
      const run = start(worker);
      await drive(worker);
      expect(await run.promise).toBeNull();
      expect(order).toEqual(['terminate', 'settled']);
      // Nothing from the dropped worker counts any more, and its timers are cleared.
      worker.reply({ type: 'done', result: 'updated' });
      await vi.advanceTimersByTimeAsync(WATCHDOG_MS * 2);
      expect(worker.terminated).toBe(1);
    }
  });
});

describe('parseCatalogWorkerReply', () => {
  it('accepts the known replies and rejects anything else', () => {
    expect(parseCatalogWorkerReply({ type: 'ready' })).toEqual({ type: 'ready' });
    expect(parseCatalogWorkerReply({ type: 'heartbeat', extra: 1 })).toEqual({ type: 'heartbeat' });
    expect(parseCatalogWorkerReply({ type: 'unavailable', missing: 'indexedDB' })).toEqual({
      type: 'unavailable',
      missing: 'indexedDB',
    });
    expect(parseCatalogWorkerReply({ type: 'error', error: 'TypeError' })).toEqual({
      type: 'error',
      error: 'TypeError',
    });
    expect(parseCatalogWorkerReply({ type: 'done', result: 'updated' })).toEqual({
      type: 'done',
      result: 'updated',
    });
    expect(parseCatalogWorkerReply({ type: 'log', entry: ENTRY })).toEqual({
      type: 'log',
      entry: ENTRY,
    });
    for (const value of [
      undefined,
      'done',
      { type: 'done' },
      { type: 'log', entry: null },
      { type: 'log', entry: { ...ENTRY, area: 7 } },
      { type: 'log', entry: { ...ENTRY, data: undefined } },
      { type: 'log', entry: { ...ENTRY, data: [1, 2] } },
      { type: 'unavailable' },
      { type: 'error', error: 7 },
      { type: 'load' },
    ]) {
      expect(parseCatalogWorkerReply(value)).toBeNull();
    }
  });
});
