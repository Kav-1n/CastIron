/**
 * The push backlog and the offline signal (Q3-1s-1, Q3-1s-5). A run pushes at most `MAX_PUSH_ROUNDS` × 200 rows;
 * with more queued it must stay `syncing` with the pending count and continue after `CONTINUE_DELAY_MS`, not report
 * "up to date" and wait 5 minutes. The `offline` window event publishes Offline at once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLog } from '../lib/log.ts';
import { putMany } from '../db/write.ts';
import { resetDatabase, water } from '../db/test/helpers.ts';
import {
  BACKOFF_BASE_MS,
  CONTINUE_DELAY_MS,
  DEBOUNCE_MS,
  MAX_PUSH_ROUNDS,
  stopEngine,
} from './engine.ts';
import { getSyncStatus, resetSyncStatusForTests } from './status.ts';
import { getFlag, setFlag, STATE } from './state.ts';
import {
  disposeDevices,
  engineFor,
  makeDevice,
  signUpDirect,
  type Device,
} from './test/harness.ts';
import {
  createReferenceServer,
  errorResponse,
  type ReferenceServer,
} from './test/referenceServer.ts';

const PULL = '/api/sync/pull';
const PUSH = '/api/sync/push';
const ROWS = 1200;

let server: ReferenceServer;
let device: Device;

function requests(path: string): number {
  return server.log.filter((e) => e.path === path).length;
}

/** Lets fake-indexeddb (setImmediate, not faked) and promise chains settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
}

function setOnLine(value: boolean): void {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
}

/** Polls on real `setImmediate` turns (fake timers don't move) until `check` holds. */
async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  const deadline = performance.now() + 30_000;
  while (performance.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error(
    `condition not reached: ${requests(PUSH)} pushes, ${getSyncStatus().pending} pending`,
  );
}

/**
 * Starts the engine and waits for its first run to stop at the round cap. `requestSync()` right after `start()` would
 * queue a second full run behind the first and hide the pause.
 */
async function startAndHitCap(engine: ReturnType<typeof engineFor>): Promise<void> {
  engine.start();
  await until(
    () =>
      requests(PUSH) === MAX_PUSH_ROUNDS &&
      getSyncStatus().pending === ROWS - MAX_PUSH_ROUNDS * 200,
  );
  await settle();
}

async function queue(count: number): Promise<void> {
  await queueRecords(count);
}

async function queueRecords(count: number): Promise<ReturnType<typeof water>[]> {
  const records = Array.from({ length: count }, () => water());
  await putMany(
    records.map((record) => ({ op: 'put' as const, table: 'waterLogs' as const, record })),
    device.db,
  );
  return records;
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
  resetLog();
  setOnLine(true);
  server = createReferenceServer();
  device = await makeDevice(server, 'backlog');
  await signUpDirect(device, 'lifter');
});

afterEach(async () => {
  await stopEngine();
  if (device.engine) await device.engine.stop();
  vi.useRealTimers();
  setOnLine(true);
  await disposeDevices([device]);
});

describe('a backlog over the round cap (Q3-1s-1)', () => {
  it(`stays syncing with ${ROWS} queued rows and continues after the pause until the outbox is empty`, async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await queue(ROWS);
    expect(await device.db.outbox.count()).toBe(ROWS);
    const engine = engineFor(device);
    await startAndHitCap(engine);

    // The first run pushed the cap and must not claim the rest is backed up.
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);
    expect(await device.db.outbox.count()).toBe(ROWS - MAX_PUSH_ROUNDS * 200);
    expect(getSyncStatus().state).toBe('syncing');
    expect(getSyncStatus().pending).toBe(ROWS - MAX_PUSH_ROUNDS * 200);
    const pulls = requests(PULL);

    // Nothing more inside the pause: at most 5 requests per 5 s keeps a backlog under the server's 120 a minute.
    await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS - 1);
    await settle();
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);

    await vi.advanceTimersByTimeAsync(1);
    await until(() => getSyncStatus().state === 'upToDate');
    expect(await device.db.outbox.count()).toBe(0);
    expect(getSyncStatus().pending).toBe(0);
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS + 1);
    // A continuation only pushes.
    expect(requests(PULL)).toBe(pulls);
    await engine.stop();
  }, 60_000);

  it('lets a local write during the pause ride on the continuation instead of an extra run', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await queue(ROWS);
    const engine = engineFor(device);
    await startAndHitCap(engine);
    const pulls = requests(PULL);

    await queue(1);
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS + 1);
    await settle();
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);
    expect(requests(PULL)).toBe(pulls);

    await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS);
    await until(() => getSyncStatus().state === 'upToDate');
    expect(await device.db.outbox.count()).toBe(0);
    // 201 rows left: one full batch of 200 and one of 1, both in the continuation.
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS + 2);
    await engine.stop();
  }, 60_000);

  it('reports up to date after exactly the cap when the last round empties the outbox', async () => {
    await queue(MAX_PUSH_ROUNDS * 200);
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    expect(await device.db.outbox.count()).toBe(0);
    expect(getSyncStatus().state).toBe('upToDate');
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);
    await engine.stop();
  }, 60_000);

  it('honours a 429 with Retry-After during a continuation', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let clock = 1_000_000;
    await queue(ROWS);
    const engine = engineFor(device, { now: () => clock });
    await startAndHitCap(engine);
    expect(getSyncStatus().state).toBe('syncing');

    let limited = true;
    server.intercept((request) => {
      if (request.path !== PUSH || !limited) return null;
      limited = false;
      return errorResponse('rate_limited', {}, { 'Retry-After': '30' });
    });
    clock += CONTINUE_DELAY_MS;
    await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS);
    await until(() => getSyncStatus().state === 'retrying');
    const pushes = requests(PUSH);
    expect(await device.db.outbox.count()).toBe(ROWS - MAX_PUSH_ROUNDS * 200);

    // Inside the 30 s wait nothing is sent, not even by a continuation timer.
    clock += 29_000;
    await vi.advanceTimersByTimeAsync(29_000);
    await settle();
    expect(requests(PUSH)).toBe(pushes);

    clock += 1_000;
    await vi.advanceTimersByTimeAsync(1_000);
    await until(() => getSyncStatus().state === 'upToDate');
    expect(await device.db.outbox.count()).toBe(0);
    await engine.stop();
  }, 60_000);

  it('sends nothing after stop() during the pause', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await queue(ROWS);
    const engine = engineFor(device);
    await startAndHitCap(engine);
    const pushes = requests(PUSH);
    const pulls = requests(PULL);

    await engine.stop();
    await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS * 3);
    await settle();
    expect(requests(PUSH)).toBe(pushes);
    expect(requests(PULL)).toBe(pulls);
    expect(await device.db.outbox.count()).toBe(ROWS - MAX_PUSH_ROUNDS * 200);
  }, 60_000);

  it('makes a sync asked for during a capped run wait for the pause, then pull and push', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await queue(ROWS);
    const engine = engineFor(device);
    engine.start();
    await until(() => requests(PUSH) >= 1);
    // Still inside the first run's rounds: this asks for another full run.
    expect(requests(PUSH)).toBeLessThan(MAX_PUSH_ROUNDS);
    await engine.requestSync();
    await settle();
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);
    expect(getSyncStatus().state).toBe('syncing');
    const pulls = requests(PULL);

    await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS - 1);
    await settle();
    expect(requests(PUSH)).toBe(MAX_PUSH_ROUNDS);

    await vi.advanceTimersByTimeAsync(1);
    await until(() => getSyncStatus().state === 'upToDate');
    expect(await device.db.outbox.count()).toBe(0);
    // The request was for a full run, so the continuation pulls as well (in pages: 1,000 records just went up).
    expect(requests(PULL)).toBeGreaterThan(pulls);
    await engine.stop();
  }, 60_000);

  it('backs off instead of looping when no round is accepted', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await queue(20);
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('upToDate');

    // Every batch is refused as rebuilt (`batch_id_reused`, 422): no round is ever accepted.
    await queue(5);
    const removeFault = server.intercept((request) =>
      request.path === PUSH ? errorResponse('batch_id_reused') : null,
    );
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('retrying');
    const pushes = requests(PUSH);
    // No continuation: the next attempt waits for the backoff, not the 5 s pause.
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS * 0.8 - 1);
    await settle();
    expect(requests(PUSH)).toBe(pushes);
    removeFault();
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS);
    await until(() => getSyncStatus().state === 'upToDate');
    await engine.stop();
  }, 60_000);
});

describe('a Merge sign-in that has not queued its local records yet (Q3F-1s fix round)', () => {
  it('runs a push-only trigger in full so it never reports up to date before the merge', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('upToDate');

    // A Merge sign-in whose pull has not finished: a local record that is not queued yet, and the flag still set.
    const [local] = await queueRecords(1);
    if (local === undefined) throw new Error('queueRecords returned no record');
    await device.db.outbox.delete(local.id);
    await setFlag(device.db, STATE.firstSyncPending, true);
    // One ordinary queued write, so hiding the page triggers a push-only run.
    await queue(1);
    const pushes = requests(PUSH);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      await until(
        async () =>
          requests(PUSH) > pushes &&
          getSyncStatus().state !== 'syncing' &&
          (await device.db.outbox.count()) === 0,
      );
      expect(getSyncStatus().state).toBe('upToDate');
      // "Up to date" only once the merge has queued (and pushed) the local record.
      expect(await getFlag(device.db, STATE.firstSyncPending)).toBe(false);
      expect(server.records('lifter').has(local.id)).toBe(true);
    } finally {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'visible',
      });
    }
    await engine.stop();
  }, 60_000);

  /** A Merge sign-in whose pull has not run: one local record that is not queued yet, and the flag set. */
  async function pendingMerge(): Promise<ReturnType<typeof water>> {
    const [local] = await queueRecords(1);
    if (local === undefined) throw new Error('queueRecords returned no record');
    await device.db.outbox.delete(local.id);
    await setFlag(device.db, STATE.firstSyncPending, true);
    return local;
  }

  it('finishes the merge in one pull and one push on a healthy server', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const local = await pendingMerge();
    const engine = engineFor(device);
    engine.start();
    await until(() => getSyncStatus().state === 'upToDate');
    await settle();
    // The same requests as before fix round 2: the merge's pull, then one push with the local record.
    expect(requests(PULL)).toBe(1);
    expect(requests(PUSH)).toBe(1);
    expect(await getFlag(device.db, STATE.firstSyncPending)).toBe(false);
    expect(server.records('lifter').has(local.id)).toBe(true);
    await engine.stop();
  }, 60_000);

  it('finishes the merge after a 410 full resync instead of repeating it every 5 s (fix round 2)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const local = await pendingMerge();
    // Every incremental pull is `gone`; the full resync succeeds.
    server.intercept((request) =>
      request.path === PULL && request.query.get('mode') !== 'full'
        ? errorResponse('gone', { minValidSeq: 0, reason: 'purged' })
        : null,
    );
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    await settle();
    // start() and requestSync() ran twice; on this server every run's incremental pull is `gone` (2 pulls a run).
    expect(requests(PULL)).toBeLessThanOrEqual(4);
    const pulls = requests(PULL);
    for (let i = 0; i < 4; i += 1) {
      await vi.advanceTimersByTimeAsync(CONTINUE_DELAY_MS);
      await settle();
    }
    // No continuation repeats the 410 and the full resync: 20 s later nothing more was sent.
    expect(requests(PULL)).toBe(pulls);
    expect(getSyncStatus().state).toBe('upToDate');
    // The merge finished in the first run: the local record went up in its one push.
    expect(requests(PUSH)).toBe(1);
    expect(await getFlag(device.db, STATE.firstSyncPending)).toBe(false);
    expect(server.records('lifter').has(local.id)).toBe(true);
    await engine.stop();
  }, 60_000);
});

describe('a run that throws (Q3F-1s fix round 2)', () => {
  it('publishes retrying while it backs off, then syncs on the retry', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    let failing = true;
    const transport = {
      ...device.transport,
      pull: (...args: Parameters<typeof device.transport.pull>) =>
        failing ? Promise.reject(new Error('boom')) : device.transport.pull(...args),
    };
    await queue(1);
    const engine = engineFor(device, { transport });
    engine.start();
    await engine.requestSync();
    await settle();
    expect(getSyncStatus().state).toBe('retrying');
    expect(requests(PUSH)).toBe(0);

    failing = false;
    // start() and requestSync() each asked for a run, so the backoff is at its second step (4 s).
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS * 2 * 1.2);
    await until(() => getSyncStatus().state === 'upToDate');
    expect(await device.db.outbox.count()).toBe(0);
    await engine.stop();
  }, 60_000);
});

describe('the offline signal (Q3-1s-5)', () => {
  it('publishes Offline at once on the offline event and syncs on online', async () => {
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    expect(getSyncStatus().state).toBe('upToDate');
    const pulls = requests(PULL);

    setOnLine(false);
    window.dispatchEvent(new Event('offline'));
    await settle();
    expect(getSyncStatus().state).toBe('offline');
    expect(requests(PULL)).toBe(pulls);

    setOnLine(true);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(getSyncStatus().state).toBe('upToDate');
    });
    expect(requests(PULL)).toBe(pulls + 1);
    await engine.stop();
  });

  it('starts offline without a request and runs the first sync when the network returns', async () => {
    setOnLine(false);
    const engine = engineFor(device);
    engine.start();
    await settle();
    expect(getSyncStatus().state).toBe('offline');
    expect(requests(PULL)).toBe(0);

    setOnLine(true);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(getSyncStatus().state).toBe('upToDate');
    });
    expect(requests(PULL)).toBe(1);
    await engine.stop();
  });

  it('ignores the offline event after the engine stops', async () => {
    const engine = engineFor(device);
    engine.start();
    await engine.requestSync();
    await engine.stop();
    window.dispatchEvent(new Event('offline'));
    await settle();
    expect(getSyncStatus().state).toBe('upToDate');
  });
});
