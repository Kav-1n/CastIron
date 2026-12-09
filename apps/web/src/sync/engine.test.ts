/**
 * Engine scheduling (ARCHITECTURE §7.1, §7.4 backoff, §7.5 keepalive, ADR-0007 leader election): triggers, timers,
 * the leader lock and the module-level app engine. Data paths are covered by `scenarios.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SyncMessage } from '../lib/broadcast.ts';
import { pendingLogEntries, resetLog } from '../lib/log.ts';
import { put } from '../db/write.ts';
import { resetDatabase, water, weight } from '../db/test/helpers.ts';
import {
  BACKOFF_BASE_MS,
  BACKOFF_MAX_MS,
  backoffDelay,
  createEngine,
  DEBOUNCE_MS,
  INTERVAL_MS,
  isEngineRunning,
  requestSync,
  retryForeign,
  startEngine,
  stopEngine,
  type Engine,
  type EngineStatusUpdate,
  type LockManagerLike,
} from './engine.ts';
import { SYNC_LOCK } from './lock.ts';
import { getFlag, setFlag, STATE } from './state.ts';
import { getSyncStatus, resetSyncStatusForTests } from './status.ts';
import { createTransport } from './transport.ts';
import { createFakeLocks, type FakeLocks } from './test/locks.ts';
import {
  disposeDevices,
  engineFor,
  makeDevice,
  signUpDirect,
  TEST_CLIENT_VERSION,
  type Device,
} from './test/harness.ts';
import {
  createReferenceServer,
  errorResponse,
  type ReferenceServer,
} from './test/referenceServer.ts';

/** A minimal in-order Web Locks stand-in: one holder at a time, abortable while queued. */
function fakeLocks(): LockManagerLike {
  let tail: Promise<void> = Promise.resolve();
  return {
    request(_name, options, callback) {
      const previous = tail;
      let release = (): void => undefined;
      tail = new Promise<void>((resolve) => {
        release = resolve;
      });
      return new Promise((resolve, reject) => {
        const onAbort = (): void => {
          reject(new DOMException('Aborted', 'AbortError'));
        };
        options.signal?.addEventListener('abort', onAbort);
        void previous.then(async () => {
          options.signal?.removeEventListener('abort', onAbort);
          if (options.signal?.aborted === true) {
            release();
            return;
          }
          try {
            resolve(await callback({}));
          } finally {
            release();
          }
        });
      });
    },
  };
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

let server: ReferenceServer;
let device: Device;
const extraEngines: Engine[] = [];

function requests(path: string, keepalive?: boolean): number {
  return server.log.filter(
    (e) => e.path === path && (keepalive === undefined || e.keepalive === keepalive),
  ).length;
}
const PULL = '/api/sync/pull';
const PUSH = '/api/sync/push';

/** Lets fake-indexeddb (setImmediate, not faked) and promise chains settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
  resetLog();
  setVisibility('visible');
  server = createReferenceServer();
  device = await makeDevice(server, 'engine');
  await signUpDirect(device, 'lifter');
});

afterEach(async () => {
  for (const engine of extraEngines.splice(0)) await engine.stop();
  await stopEngine();
  vi.useRealTimers();
  await disposeDevices([device]);
});

describe('backoffDelay', () => {
  it('doubles from 2 s to 5 min with ±20 % jitter', () => {
    expect(backoffDelay(0, () => 0.5)).toBe(BACKOFF_BASE_MS);
    expect(backoffDelay(0, () => 0)).toBe(1600);
    expect(backoffDelay(0, () => 0.999999)).toBe(2400);
    expect(backoffDelay(3, () => 0.5)).toBe(16000);
    expect(backoffDelay(20, () => 0.5)).toBe(BACKOFF_MAX_MS);
    expect(backoffDelay(10_000, () => 1)).toBe(BACKOFF_MAX_MS * 1.2);
  });
});

describe('triggers', () => {
  it('debounces dirty messages by 2 s and ignores other messages', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let listener: ((message: SyncMessage) => void) | null = null;
    const engine = engineFor(device, {
      subscribeSync: (fn) => {
        listener = fn;
        return () => {
          listener = null;
        };
      },
    });
    engine.start();
    await engine.requestSync();
    const before = requests(PULL);
    const send = (message: SyncMessage): void => {
      listener?.(message);
    };
    send({ type: 'status', status: 'account' });
    send({ type: 'dirty' });
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 500);
    send({ type: 'dirty' });
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
    await settle();
    expect(requests(PULL)).toBe(before);
    await vi.advanceTimersByTimeAsync(1);
    // stop() cancels the request in flight (K42), so let the debounced pull reach the server first.
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBe(before + 1);
    expect(listener).toBeNull();
  });

  it('syncs every 5 minutes only while visible', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    const before = requests(PULL);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS);
    await settle();
    await engine.requestSync();
    expect(requests(PULL)).toBe(before + 2);

    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    const hidden = requests(PULL);
    await vi.advanceTimersByTimeAsync(INTERVAL_MS * 2);
    await settle();
    expect(requests(PULL)).toBe(hidden);

    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBe(hidden + 1);
  });

  it('syncs when the browser comes back online', async () => {
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    const before = requests(PULL);
    window.dispatchEvent(new Event('online'));
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBe(before + 1);
  });

  it('pushes once without pulling when the page is hidden with unsent changes', async () => {
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    await put('waterLogs', water(), device.db);
    const pulls = requests(PULL);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    // stop() cancels a request in flight (K42), so wait for the push to finish instead of relying on stop to.
    await vi.waitFor(async () => {
      expect(await device.db.outbox.count()).toBe(0);
    });
    await engine.stop();
    expect(requests(PULL)).toBe(pulls);
    expect(requests(PUSH)).toBe(1);
    expect(await device.db.outbox.count()).toBe(0);
  });

  it('resends the pending batch with keepalive when the page is hidden or leaving', async () => {
    const removeFault = server.intercept((request) =>
      request.path === PUSH && !request.keepalive ? errorResponse('server_error') : null,
    );
    const engine = engineFor(device);
    engine.start();
    await put('waterLogs', water(), device.db);
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('retrying');

    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(requests(PUSH, true)).toBe(1);
    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(requests(PUSH, true)).toBe(2);
    removeFault();
  });

  it('does not keepalive a batch over 60 KiB', async () => {
    server.intercept((request) =>
      request.path === PUSH && !request.keepalive ? errorResponse('server_error') : null,
    );
    // 40 records with full-length notes: about 110 KB of body, well past the keepalive cap. They are written before
    // the engine starts, so its first run can't persist a smaller batch of the first few.
    for (let i = 0; i < 40; i += 1) {
      await put('bodyMetrics', weight(80, { note: 'n'.repeat(2000) }), device.db);
    }
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    expect(requests(PUSH, false)).toBeGreaterThan(0);
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(requests(PUSH, true)).toBe(0);
  });

  it('retries with backoff after a failure', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const removeFault = server.intercept((request) =>
      request.path === PULL ? errorResponse('server_error') : null,
    );
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    const before = requests(PULL);
    removeFault();
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS * 2);
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBeGreaterThan(before);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('still retries after a 429 when the retry timer fires 1 ms early', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let clock = 1_000_000;
    let limited = true;
    server.intercept((request) => {
      if (request.path !== PULL || !limited) return null;
      limited = false;
      return errorResponse('rate_limited', {}, { 'Retry-After': '10' });
    });
    const engine = engineFor(device, { now: () => clock });
    engine.start();
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('retrying');
    const before = requests(PULL);
    // The timer fires after 10 s of timer time, but the engine's clock has moved only 9.999 s.
    clock += 9_999;
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();
    expect(requests(PULL)).toBe(before);
    // The engine rescheduled for the 1 ms left instead of stalling until the next trigger.
    clock += 1;
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBe(before + 1);
    expect(getSyncStatus().state).toBe('upToDate');
  });

  it('computes the 429 delay once: one jitter draw sets both the wait and the timer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let clock = 1_000_000;
    let limited = true;
    server.intercept((request) => {
      if (request.path !== PULL || !limited) return null;
      limited = false;
      return errorResponse('rate_limited', {}, { 'Retry-After': '1' });
    });
    // The first draw (0) gives 1.6 s of backoff, over the 1 s Retry-After. A second draw (0.999, 2.4 s) must not
    // push the timer past the 1.6 s wait.
    const draws = [0, 0.999];
    let draw = 0;
    const engine = engineFor(device, {
      now: () => clock,
      random: () => draws[draw++ % draws.length] ?? 0,
    });
    engine.start();
    await engine.requestSync();
    const before = requests(PULL);
    clock += 1_600;
    await vi.advanceTimersByTimeAsync(1_600);
    await settle();
    await engine.stop();
    expect(requests(PULL)).toBe(before + 1);
  });

  it('logs and retries when a run throws', async () => {
    const engine = engineFor(device, {
      crypto: () => {
        throw new Error('boom');
      },
    });
    await put('waterLogs', water(), device.db);
    engine.start();
    await engine.requestSync();
    await engine.stop();
    expect(pendingLogEntries().some((e) => e.code === 'engine.runFailed')).toBe(true);
  });

  it('coalesces requests made during a run into one rerun', async () => {
    const engine = engineFor(device);
    engine.start();
    const before = requests(PULL);
    await Promise.all([engine.requestSync(), engine.requestSync(), engine.requestSync()]);
    await engine.stop();
    // The start-up run plus one rerun.
    expect(requests(PULL) - before).toBe(2);
  });

  it('does nothing when signed out', async () => {
    const other = await makeDevice(server, 'signed-out');
    const engine = engineFor(other);
    engine.start();
    await engine.requestSync();
    await engine.stop();
    expect(server.log.filter((e) => e.path === PULL)).toHaveLength(0);
    await expect(engine.retryForeign()).resolves.toBeUndefined();
  });
});

describe('stop aborts the request in flight (K42)', () => {
  it('cancels a held pull, publishes nothing, schedules no retry, and a restart syncs again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let hold = false;
    let aborted = 0;
    const held = await makeDevice(server, 'held', {
      wrapFetch: (inner) => (url, init) => {
        if (!hold || !url.startsWith(PULL)) return inner(url, init);
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            aborted += 1;
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      },
    });
    await signUpDirect(held, 'held-lifter');
    const engine = engineFor(held);
    engine.start();
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('upToDate');
    const before = requests(PULL);

    hold = true;
    const run = engine.requestSync();
    await vi.waitFor(() => {
      expect(aborted).toBe(0);
    });
    await settle();
    await engine.stop();
    await run;

    expect(aborted).toBe(1);
    // An abort is not a network failure: no offline or retrying state, and no backoff timer that would pull again.
    // (The lifecycle re-reads the persisted status when it resumes or signs out; the engine publishes nothing.)
    expect(['offline', 'retrying']).not.toContain(getSyncStatus().state);
    await vi.advanceTimersByTimeAsync(BACKOFF_MAX_MS * 2);
    await settle();
    expect(requests(PULL)).toBe(before);

    // The stop's quiesce ended with the run, so the same engine syncs again after a restart.
    hold = false;
    engine.start();
    await engine.requestSync();
    await engine.stop();
    expect(requests(PULL)).toBeGreaterThan(before);
    expect(getSyncStatus().state).toBe('upToDate');
  });
});

describe('backoff after a Merge left pending and after a run that throws (B16-SYNC)', () => {
  /** Real-time bound of one {@link until} wait; the test timeout is 20 s. */
  const UNTIL_MS = 10_000;
  /**
   * Settles promise chains and fake-indexeddb until `done` holds or {@link UNTIL_MS} of real time pass (no timers
   * advance). WebCrypto and fake-indexeddb take no fixed number of turns, so a turn count is no bound under load.
   * `performance` is not faked, and `vi.waitFor` is not used because it advances fake timers (the backoff delays).
   */
  async function until(done: () => boolean, info?: () => string): Promise<void> {
    const deadline = performance.now() + UNTIL_MS;
    while (!done() && performance.now() < deadline) await settle();
    expect(done(), info?.()).toBe(true);
  }

  it('backs off exponentially while every run ends with the Merge flag set again (nit 1)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    // Something sets `firstSyncPending` again after a run's pull has finished the Merge: here, the push response of
    // the first two runs. The second run gets a new record to push when its pull answers (the first run's record is
    // on the server by then, so the Merge queues nothing).
    let hits = 0;
    let added = false;
    const flagged = await makeDevice(server, 'flagged', {
      wrapFetch: (inner) => async (url, init) => {
        const response = await inner(url, init);
        if (url.startsWith(PULL) && hits === 1 && !added) {
          added = true;
          await put('waterLogs', water(), flagged.db);
        }
        if (url.startsWith(PUSH) && hits < 2) {
          hits += 1;
          await setFlag(flagged.db, STATE.firstSyncPending, true);
        }
        return response;
      },
    });
    await signUpDirect(flagged, 'flagged-lifter');
    await put('waterLogs', water(), flagged.db);
    const timers = vi.spyOn(globalThis, 'setTimeout');
    // The harness has no `dirty` subscription, so no debounce timer shares these delays.
    const backoffs = (): unknown[] =>
      timers.mock.calls
        .map(([, delay]) => delay)
        .filter(
          (delay) => typeof delay === 'number' && delay >= BACKOFF_BASE_MS && delay !== INTERVAL_MS,
        );
    const trace = (): string =>
      `hits ${String(hits)}, ${getSyncStatus().state}, timers ${JSON.stringify(timers.mock.calls.map((c) => c[1]))}`;

    const engine = engineFor(flagged);
    engine.start();
    await until(() => backoffs().length === 1, trace);
    expect(getSyncStatus().state).toBe('retrying');
    expect(backoffs()).toEqual([BACKOFF_BASE_MS]);

    // The retry finishes the Merge (and pushes its queued records), and the flag is set again: the next wait doubles.
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS);
    await until(() => backoffs().length === 2, trace);
    expect(backoffs()).toEqual([BACKOFF_BASE_MS, BACKOFF_BASE_MS * 2]);

    // No third hit: that retry ends up to date, and the backoff resets.
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS * 2);
    await until(() => getSyncStatus().state === 'upToDate');
    await engine.stop();
    expect(hits).toBe(2);
    expect(await getFlag(flagged.db, STATE.firstSyncPending)).toBe(false);
    expect(backoffs()).toEqual([BACKOFF_BASE_MS, BACKOFF_BASE_MS * 2]);
    await disposeDevices([flagged]);
  });

  it('leaves no retry timer when a run throws after stop() (nit 2)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    // An object, so the checks below are not narrowed to the initial `null`: the run sets it.
    const stop: { promise: Promise<void> | null } = { promise: null };
    const engine: Engine = engineFor(device, {
      crypto: () => {
        // stop() resigns at once (timers cleared, no longer leader) and then waits for this run to end.
        stop.promise ??= engine.stop();
        throw new Error('boom');
      },
    });
    await put('waterLogs', water(), device.db);
    engine.start();
    await until(() => stop.promise !== null);
    await stop.promise;

    expect(pendingLogEntries().some((e) => e.code === 'engine.runFailed')).toBe(true);
    expect(engine.isLeader()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('arms no retry when stop() lands while a failure awaits its status write (fix round, finding 1)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    // The pull answers 500, so `fail()` awaits `publish()` (which counts the outbox) and then schedules a retry.
    // stop() lands inside that count: after the request, before the retry is scheduled.
    let served = false;
    server.intercept((request) => {
      if (request.path !== PULL) return null;
      served = true;
      return errorResponse('server_error');
    });
    const stop: { promise: Promise<void> | null } = { promise: null };
    const engine: Engine = engineFor(device);
    const count = device.db.outbox.count.bind(device.db.outbox);
    vi.spyOn(device.db.outbox, 'count').mockImplementation(() => {
      if (served) stop.promise ??= engine.stop();
      return count();
    });
    engine.start();
    await until(() => stop.promise !== null);
    await stop.promise;

    expect(engine.isLeader()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    const pulls = requests(PULL);
    await vi.advanceTimersByTimeAsync(BACKOFF_MAX_MS * 2);
    await settle();
    expect(requests(PULL)).toBe(pulls);
  });
});

describe('leader election (ADR-0007)', () => {
  it('runs only in the lock holder and hands over when it stops', async () => {
    const locks = fakeLocks();
    const posted: SyncMessage[] = [];
    const make = (): Engine =>
      createEngine({
        db: () => device.db,
        transport: device.transport,
        crypto: () => device.crypto,
        locks,
        subscribeSync: () => () => undefined,
        postSync: (message) => posted.push(message),
        random: () => 0.5,
      });
    const first = make();
    const second = make();
    extraEngines.push(first, second);
    first.start();
    first.start();
    await settle();
    second.start();
    await settle();
    expect(first.isLeader()).toBe(true);
    expect(second.isLeader()).toBe(false);

    await second.requestSync();
    expect(posted).toEqual([{ type: 'dirty' }]);

    await first.stop();
    await settle();
    expect(second.isLeader()).toBe(true);
  });

  it('withdraws a queued lock request on stop', async () => {
    const locks = fakeLocks();
    const holder = createEngine({ ...baseDeps(), locks });
    const queued = createEngine({ ...baseDeps(), locks });
    extraEngines.push(holder);
    holder.start();
    queued.start();
    await settle();
    await queued.stop();
    await queued.stop();
    await holder.stop();
    await settle();
    expect(queued.isLeader()).toBe(false);
  });
});

/** An account operation's hold (K52): steals the lock, like `lifecycle.ts`, and returns its release. */
async function stealLock(locks: FakeLocks): Promise<() => void> {
  let release = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await new Promise<void>((granted) => {
    void locks.request(SYNC_LOCK, { steal: true }, () => {
      granted();
      return held;
    });
  });
  return release;
}

describe('a stolen lock (K52)', () => {
  it('steps down at once, sends nothing while the lock is held elsewhere, and leads again after', async () => {
    const locks = createFakeLocks();
    const posted: SyncMessage[] = [];
    const engine = createEngine({ ...baseDeps(), locks, postSync: (m) => posted.push(m) });
    extraEngines.push(engine);
    engine.start();
    await settle();
    expect(engine.isLeader()).toBe(true);
    const pulls = requests(PULL);
    expect(pulls).toBeGreaterThan(0);

    const release = await stealLock(locks);
    await settle();
    expect(engine.isLeader()).toBe(false);
    expect(pendingLogEntries().some((e) => e.code === 'engine.stolen')).toBe(true);
    // It queued for the lock again behind the hold.
    expect(locks.queued()).toBe(1);

    const before = server.log.length;
    await put('waterLogs', water(), device.db);
    window.dispatchEvent(new Event('online'));
    await engine.requestSync();
    expect(posted).toContainEqual({ type: 'dirty' });
    await settle();
    expect(server.log.length).toBe(before);

    release();
    await settle();
    await vi.waitFor(() => {
      expect(engine.isLeader()).toBe(true);
    });
    await vi.waitFor(() => {
      expect(requests(PULL)).toBeGreaterThan(pulls);
    });
  });

  it('cancels the run in flight when the lock is stolen', async () => {
    // Once armed, a request waits (like a slow network) and fails only when its signal aborts.
    let armed = false;
    let started = 0;
    const transport = createTransport({
      clientVersion: TEST_CLIENT_VERSION,
      fetch: (input, init) => {
        if (!armed) return device.client.fetch(input, init);
        started += 1;
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      },
    });
    const locks = createFakeLocks();
    const engine = createEngine({ ...baseDeps(), transport, locks });
    extraEngines.push(engine);
    engine.start();
    await settle();
    expect(engine.isLeader()).toBe(true);

    armed = true;
    const before = server.log.length;
    const sync = engine.requestSync();
    await vi.waitFor(() => {
      expect(started).toBe(1);
    });
    const release = await stealLock(locks);
    await sync;
    await settle();
    expect(engine.isLeader()).toBe(false);
    expect(started).toBe(1);
    expect(server.log.length).toBe(before);
    expect(getSyncStatus().state).not.toBe('needsAttention');
    release();
  });

  it('does not queue again when stopped while stepping down', async () => {
    const locks = createFakeLocks();
    const engine = createEngine({ ...baseDeps(), locks });
    extraEngines.push(engine);
    engine.start();
    await settle();
    const release = await stealLock(locks);
    // The steal already made it step down; it is still waiting for its run to end when stop() comes.
    expect(pendingLogEntries().some((e) => e.code === 'engine.stolen')).toBe(true);
    await engine.stop();
    await settle();
    expect(locks.queued()).toBe(0);
    release();
    await settle();
    expect(locks.held()).toBeNull();
    expect(engine.isLeader()).toBe(false);
  });

  it('hands the lock to a queued tab only after the hold is released', async () => {
    const locks = createFakeLocks();
    const first = createEngine({ ...baseDeps(), locks });
    const second = createEngine({ ...baseDeps(), locks });
    extraEngines.push(first, second);
    first.start();
    await settle();
    second.start();
    await settle();
    expect(first.isLeader()).toBe(true);

    const release = await stealLock(locks);
    await settle();
    expect(first.isLeader()).toBe(false);
    expect(second.isLeader()).toBe(false);
    const before = server.log.length;
    await first.requestSync();
    await second.requestSync();
    await settle();
    expect(server.log.length).toBe(before);

    release();
    await vi.waitFor(() => {
      expect(second.isLeader()).toBe(true);
    });
    expect(first.isLeader()).toBe(false);
  });

  // The signal withdraws a request only while it is queued; a granted request's callback still runs later and must
  // let the lock go itself when its engine has stopped meanwhile (https://w3c.github.io/web-locks/#signal-to-abort).
  it('lets a lock go that was granted before stop() but called back after it', async () => {
    const locks = createFakeLocks();
    const engine = createEngine({ ...baseDeps(), locks });
    extraEngines.push(engine);
    engine.start();
    // Granted at once (the lock was free); the callback runs in a later task, after this stop().
    expect(locks.held()).not.toBeNull();
    await engine.stop();
    await settle();
    expect(engine.isLeader()).toBe(false);
    expect(locks.held()).toBeNull();

    const other = createEngine({ ...baseDeps(), locks });
    extraEngines.push(other);
    other.start();
    await vi.waitFor(() => {
      expect(other.isLeader()).toBe(true);
    });
  });

  it('steps down on a steal after start(), stop() and start() before the first grant was called back', async () => {
    const locks = createFakeLocks();
    const engine = createEngine({ ...baseDeps(), locks });
    extraEngines.push(engine);
    engine.start();
    void engine.stop();
    engine.start();
    await settle();
    await vi.waitFor(() => {
      expect(engine.isLeader()).toBe(true);
    });

    const release = await stealLock(locks);
    await settle();
    expect(engine.isLeader()).toBe(false);
    expect(pendingLogEntries().some((e) => e.code === 'engine.stolen')).toBe(true);
    expect(locks.queued()).toBe(1);
    const before = server.log.length;
    await engine.requestSync();
    await settle();
    expect(server.log.length).toBe(before);
    release();
    await vi.waitFor(() => {
      expect(engine.isLeader()).toBe(true);
    });
  });
});

function baseDeps() {
  return {
    db: () => device.db,
    transport: device.transport,
    crypto: () => device.crypto,
    subscribeSync: () => () => undefined,
    postSync: () => undefined,
    random: () => 0.5,
  };
}

describe('the app engine', () => {
  it('starts once, syncs, retries foreign rows and stops', async () => {
    expect(isEngineRunning()).toBe(false);
    await requestSync();
    await retryForeign();
    startEngine({ ...baseDeps(), locks: null });
    startEngine();
    expect(isEngineRunning()).toBe(true);
    await requestSync();
    await retryForeign();
    expect(requests(PULL)).toBeGreaterThan(0);
    await stopEngine();
    expect(isEngineRunning()).toBe(false);
  });
});

describe('EngineStatusUpdate type guard', () => {
  it('requires an explicit attentionCode at every engine publish site', () => {
    const accept = (status: EngineStatusUpdate): EngineStatusUpdate => status;

    expect(
      accept({
        state: 'needsAttention',
        lastSyncAt: null,
        message: 'Check account',
        attentionCode: 'quota_exceeded',
      }).attentionCode,
    ).toBe('quota_exceeded');
    expect(
      accept({
        state: 'upToDate',
        lastSyncAt: 1000,
        message: null,
        attentionCode: null,
      }).attentionCode,
    ).toBeNull();

    // @ts-expect-error needsAttention publish sites cannot omit attentionCode
    accept({ state: 'needsAttention', lastSyncAt: null, message: 'Check account' });

    // @ts-expect-error needsAttention publish sites cannot pass null attentionCode
    accept({
      state: 'needsAttention',
      lastSyncAt: null,
      message: 'Check account',
      attentionCode: null,
    });

    // @ts-expect-error non-attention publish sites cannot omit attentionCode
    accept({ state: 'upToDate', lastSyncAt: 1000, message: null });

    accept({
      state: 'upToDate',
      lastSyncAt: 1000,
      message: null,
      // @ts-expect-error non-attention publish sites cannot pass a non-null attentionCode
      attentionCode: 'quota_exceeded',
    });
  });
});
