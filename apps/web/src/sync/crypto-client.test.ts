/**
 * The worker handle (§10): one module worker, started on first use, terminated before a database delete, and replaced
 * when it fails (K34: an aborted worker load used to leave every call, and so the sync engine, waiting forever).
 */
import * as Comlink from 'comlink';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRYPTO_READY_MESSAGE } from '../lib/cryptoProtocol.ts';
import {
  CryptoWorkerError,
  getCrypto,
  isCryptoRunning,
  READY_LATE_MS,
  READY_TIMEOUT_MS,
  setCryptoForTests,
  terminateCrypto,
  type CryptoClient,
} from './crypto-client.ts';
import { pendingLogEntries, resetLog } from '../lib/log.ts';
import { put } from '../db/write.ts';
import { resetDatabase, water } from '../db/test/helpers.ts';
import { BACKOFF_BASE_MS } from './engine.ts';
import { getSyncStatus, resetSyncStatusForTests } from './status.ts';
import {
  createCryptoApi,
  disposeDevices,
  engineFor,
  makeDevice,
  signUpDirect,
  type Device,
} from './test/harness.ts';
import { createReferenceServer, type ReferenceServer } from './test/referenceServer.ts';

/**
 * A stand-in for a module Worker. Messages travel over a real MessageChannel; `serve()` exposes an API on the far end
 * and posts the ready handshake, like the worker script does once it has loaded. A worker that is never served acts
 * like one whose script load was aborted: calls go out and nothing comes back.
 */
class FakeWorker extends EventTarget {
  static created: FakeWorker[] = [];
  /** Runs for each new worker, e.g. to serve it at once. */
  static onCreate: ((worker: FakeWorker) => void) | null = null;
  readonly url: string;
  readonly options: WorkerOptions | undefined;
  readonly terminate = vi.fn(() => {
    this.channel.port1.close();
    this.channel.port2.close();
  });
  private readonly channel = new MessageChannel();

  constructor(url: URL | string, options?: WorkerOptions) {
    super();
    this.url = String(url);
    this.options = options;
    this.channel.port1.addEventListener('message', (event: MessageEvent<unknown>) => {
      this.dispatchEvent(new MessageEvent('message', { data: event.data }));
    });
    this.channel.port1.start();
    FakeWorker.created.push(this);
    FakeWorker.onCreate?.(this);
  }

  postMessage(message: unknown, transfer: Transferable[] = []): void {
    this.channel.port1.postMessage(message, transfer);
  }

  serve(api: object): void {
    Comlink.expose(api, this.channel.port2);
    this.channel.port2.postMessage({ type: CRYPTO_READY_MESSAGE });
  }
}

function worker(index: number): FakeWorker {
  const found = FakeWorker.created[index];
  if (found === undefined) throw new Error(`no worker ${index}`);
  return found;
}

beforeEach(() => {
  FakeWorker.created = [];
  FakeWorker.onCreate = null;
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  setCryptoForTests(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('crypto client', () => {
  it('starts one module worker on first use and reuses it', () => {
    expect(isCryptoRunning()).toBe(false);
    const first = getCrypto();
    expect(getCrypto()).toBe(first);
    expect(FakeWorker.created).toHaveLength(1);
    expect(worker(0).url).toContain('crypto.worker');
    expect(worker(0).options).toEqual({ type: 'module', name: 'castiron-crypto' });
    expect(isCryptoRunning()).toBe(true);
  });

  it('terminates the worker and starts a new one on the next use', () => {
    getCrypto();
    terminateCrypto();
    expect(worker(0).terminate).toHaveBeenCalledOnce();
    expect(isCryptoRunning()).toBe(false);
    terminateCrypto();
    getCrypto();
    expect(FakeWorker.created).toHaveLength(2);
  });

  it('uses an in-process API in tests and never starts a worker', () => {
    const api: CryptoClient = createCryptoApi();
    setCryptoForTests(api);
    expect(getCrypto()).toBe(api);
    expect(FakeWorker.created).toHaveLength(0);
  });

  it('calls the worker over Comlink once it is ready', async () => {
    const client = getCrypto();
    worker(0).serve({ pendingCount: () => Promise.resolve(3) });
    await expect(client.pendingCount()).resolves.toBe(3);
  });

  it('is not a thenable, so awaiting the client returns it', async () => {
    const client = getCrypto();
    await expect(Promise.resolve(client)).resolves.toBe(client);
  });

  it.each(['error', 'messageerror'] as const)(
    'rejects calls in flight and starts a fresh worker after an %s event',
    async (type) => {
      const client = getCrypto();
      const call = client.pendingCount();
      worker(0).dispatchEvent(new Event(type));
      await expect(call).rejects.toBeInstanceOf(CryptoWorkerError);
      await expect(call).rejects.toMatchObject({ reason: type, code: 'crypto.workerFailed' });
      expect(worker(0).terminate).toHaveBeenCalledOnce();
      expect(isCryptoRunning()).toBe(false);
      // A call on the dead client rejects at once instead of hanging.
      await expect(client.pendingCount()).rejects.toBeInstanceOf(CryptoWorkerError);

      const next = getCrypto();
      expect(next).not.toBe(client);
      expect(FakeWorker.created).toHaveLength(2);
      worker(1).serve({ pendingCount: () => Promise.resolve(3) });
      await expect(next.pendingCount()).resolves.toBe(3);
    },
  );

  it('drops a worker that never posts its ready message', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const client = getCrypto();
    const call = client.pendingCount();
    vi.advanceTimersByTime(READY_TIMEOUT_MS - 1);
    expect(isCryptoRunning()).toBe(true);
    vi.advanceTimersByTime(1);
    await expect(call).rejects.toMatchObject({ reason: 'readyTimeout' });
    expect(worker(0).terminate).toHaveBeenCalledOnce();
    expect(isCryptoRunning()).toBe(false);
  });

  it('keeps a worker that posted its ready message past the timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const client = getCrypto();
    worker(0).serve({ pendingCount: () => Promise.resolve(0) });
    await vi.waitFor(() => {
      expect(vi.getTimerCount()).toBe(0);
    });
    vi.advanceTimersByTime(READY_TIMEOUT_MS * 2);
    expect(isCryptoRunning()).toBe(true);
    await expect(client.pendingCount()).resolves.toBe(0);
  });

  it('gives a fresh ready window when the ready timer fires late, because the page was suspended (K99-READY)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const client = getCrypto();
    const call = client.pendingCount();
    vi.setSystemTime(Date.now() + READY_TIMEOUT_MS + READY_LATE_MS + 60_000);
    vi.advanceTimersByTime(READY_TIMEOUT_MS);
    expect(isCryptoRunning()).toBe(true);
    expect(worker(0).terminate).not.toHaveBeenCalled();

    worker(0).serve({ pendingCount: () => Promise.resolve(7) });
    await expect(call).resolves.toBe(7);
  });

  it('drops a worker that still never posts ready after a late ready re-arm, after a fresh READY_TIMEOUT_MS window (K99-READY)', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const client = getCrypto();
    const call = client.pendingCount();
    vi.setSystemTime(Date.now() + READY_TIMEOUT_MS + READY_LATE_MS + 60_000);
    vi.advanceTimersByTime(READY_TIMEOUT_MS);
    expect(isCryptoRunning()).toBe(true);

    vi.advanceTimersByTime(READY_TIMEOUT_MS - 1);
    expect(isCryptoRunning()).toBe(true);
    expect(worker(0).terminate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await expect(call).rejects.toMatchObject({ reason: 'readyTimeout' });
    expect(worker(0).terminate).toHaveBeenCalledOnce();
    expect(isCryptoRunning()).toBe(false);
  });

  it('ignores events from a worker it has already replaced', () => {
    getCrypto();
    terminateCrypto();
    const current = getCrypto();
    worker(0).dispatchEvent(new Event('error'));
    expect(getCrypto()).toBe(current);
    expect(worker(1).terminate).not.toHaveBeenCalled();
  });

  it('rejects calls in flight when the worker is terminated', async () => {
    const call = getCrypto().pendingCount();
    terminateCrypto();
    await expect(call).rejects.toMatchObject({ reason: 'terminated' });
  });
});

describe('sync engine with a failing crypto worker (K34)', () => {
  let device: Device;
  let server: ReferenceServer;

  /** Lets fake-indexeddb (setImmediate, not faked), the message ports and promise chains settle. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
  }

  beforeEach(async () => {
    await resetDatabase();
    resetSyncStatusForTests();
    resetLog();
    server = createReferenceServer();
    device = await makeDevice(server, 'k34');
    await signUpDirect(device, 'lifter');
  });

  afterEach(async () => {
    await disposeDevices([device]);
  });

  it('fails the run, retries with backoff on a fresh worker and pushes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    await put('waterLogs', water(), device.db);
    const engine = engineFor(device, { crypto: getCrypto });
    engine.start();
    const run = engine.requestSync();
    await vi.waitFor(() => {
      expect(FakeWorker.created).toHaveLength(1);
    });
    await settle();
    // The first worker's script load is aborted: it never answers, then reports an error.
    FakeWorker.onCreate = (next) => {
      next.serve(device.crypto);
    };
    worker(0).dispatchEvent(new Event('error'));
    // The run settles instead of hanging on the dead worker; the engine logs the failure and recovers on a fresh
    // worker (its rerun or its backoff retry), pushing the change.
    await run;
    expect(pendingLogEntries().some((e) => e.code === 'engine.runFailed')).toBe(true);
    await vi.advanceTimersByTimeAsync(BACKOFF_BASE_MS * 2);
    await vi.waitFor(async () => {
      await settle();
      expect(getSyncStatus().state).toBe('upToDate');
    });
    await engine.stop();
    expect(FakeWorker.created).toHaveLength(2);
    expect(server.log.filter((e) => e.path === '/api/sync/push').length).toBeGreaterThan(0);
    expect(await device.db.outbox.count()).toBe(0);
  });
});
