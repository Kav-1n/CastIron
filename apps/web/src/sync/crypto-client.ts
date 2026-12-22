/**
 * The main thread's handle on the crypto worker (ARCHITECTURE §10). The worker starts on first use and lives until
 * `terminateCrypto()` (sign-out with data removal terminates it before deleting the database). Only the lazily loaded
 * engine and account modules import this file, so a signed-out visit never downloads the worker or hash-wasm.
 *
 * A worker that fails (an `error` or `messageerror` event, or no ready handshake within `READY_TIMEOUT_MS` on an
 * unsuspended page, e.g. an aborted script load) is dropped: every call in flight on it rejects with
 * `CryptoWorkerError` (so do calls in flight at `terminateCrypto()`), and the next `getCrypto()` starts a fresh
 * worker. Without this, a Comlink call to a dead worker waits forever and wedges the sync engine's run promise (K34);
 * with it, the engine's catch logs the failure and retries with backoff.
 *
 * Tests install an in-process API (`createCryptoApi()` from the worker module) with `setCryptoForTests`.
 */
import * as Comlink from 'comlink';
import { CRYPTO_READY_MESSAGE } from '../lib/cryptoProtocol.ts';
import type { CryptoApi } from '../workers/crypto.worker.ts';

/** The worker API as the main thread sees it: every method is async and takes and returns cloneable values. */
export type CryptoClient = {
  readonly [K in keyof CryptoApi]: (
    ...args: Parameters<CryptoApi[K]>
  ) => Promise<Awaited<ReturnType<CryptoApi[K]>>>;
};

/**
 * A call failed because its worker is gone: it failed (a load error, a message error or no ready handshake) or was
 * terminated. Retrying is safe: the next `getCrypto()` starts a fresh worker.
 */
export class CryptoWorkerError extends Error {
  readonly code = 'crypto.workerFailed';
  readonly reason: 'error' | 'messageerror' | 'readyTimeout' | 'terminated';
  constructor(reason: CryptoWorkerError['reason']) {
    super(`Crypto worker stopped (${reason})`);
    this.name = 'CryptoWorkerError';
    this.reason = reason;
  }
}

/**
 * How long a new worker has to post its ready message. Generous: a cold start on a slow phone downloads the worker
 * chunk and compiles hash-wasm first. A worker that misses it is replaced, and the caller's retry starts a new one.
 */
export const READY_TIMEOUT_MS = 30_000;

/**
 * A ready timer that fires this much later than due means the page was suspended (a background tab, a locked phone),
 * and the worker with it, so it starts a fresh ready window instead of dropping a healthy worker (K99-READY).
 */
export const READY_LATE_MS = 10_000;

type Running = {
  readonly worker: Worker;
  readonly client: CryptoClient;
  readonly stop: (reason: CryptoWorkerError['reason']) => void;
};

let running: Running | null = null;
let override: CryptoClient | null = null;

function isReady(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === CRYPTO_READY_MESSAGE
  );
}

function start(): Running {
  const worker = new Worker(new URL('../workers/crypto.worker.ts', import.meta.url), {
    type: 'module',
    name: 'castiron-crypto',
  });
  const remote = Comlink.wrap<CryptoApi>(worker);
  const methods = remote as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;

  let stopped = false;
  let reject: (err: CryptoWorkerError) => void = () => undefined;
  const gone = new Promise<never>((_resolve, rejectGone) => {
    reject = rejectGone;
  });
  // Calls observe it through the race below; this keeps a stop with no call in flight from reading as unhandled.
  gone.catch(() => undefined);

  let readyTimer: ReturnType<typeof setTimeout> | null = null;
  const onMessage = (event: MessageEvent<unknown>) => {
    if (!isReady(event.data)) return;
    if (readyTimer !== null) clearTimeout(readyTimer);
    readyTimer = null;
    worker.removeEventListener('message', onMessage);
  };
  const onError = () => {
    stop('error');
  };
  const onMessageError = () => {
    stop('messageerror');
  };

  function stop(reason: CryptoWorkerError['reason']): void {
    if (stopped) return;
    stopped = true;
    if (readyTimer !== null) clearTimeout(readyTimer);
    readyTimer = null;
    worker.removeEventListener('message', onMessage);
    worker.removeEventListener('error', onError);
    worker.removeEventListener('messageerror', onMessageError);
    remote[Comlink.releaseProxy]();
    worker.terminate();
    if (running?.worker === worker) running = null;
    reject(new CryptoWorkerError(reason));
  }

  const armReadyTimer = (): void => {
    if (readyTimer !== null) clearTimeout(readyTimer);
    const due = Date.now() + READY_TIMEOUT_MS;
    readyTimer = setTimeout(() => {
      if (Date.now() - due > READY_LATE_MS) armReadyTimer();
      else stop('readyTimeout');
    }, READY_TIMEOUT_MS);
  };

  worker.addEventListener('message', onMessage);
  worker.addEventListener('error', onError);
  worker.addEventListener('messageerror', onMessageError);
  armReadyTimer();

  // Every method races the worker's end, so a call in flight when the worker dies rejects instead of hanging, and a
  // call on a stale client rejects at once. `then` reads as undefined, so awaiting the client is not a thenable trap.
  const client = new Proxy({} as CryptoClient, {
    get(_target, key) {
      if (typeof key !== 'string' || key === 'then') return undefined;
      return (...args: unknown[]) => {
        if (stopped) return gone;
        const method = methods[key];
        return method === undefined ? gone : Promise.race([method(...args), gone]);
      };
    },
  });

  return { worker, client, stop };
}

/** The crypto API, starting the worker if it is not running (or if the last one failed). */
export function getCrypto(): CryptoClient {
  if (override !== null) return override;
  running ??= start();
  return running.client;
}

/** True while a worker is running (for tests and Diagnostics). */
export function isCryptoRunning(): boolean {
  return running !== null;
}

/**
 * Stops the worker and drops its pending handles with it. The next `getCrypto()` starts a new one. Call it before
 * deleting the database, so the worker's open connection does not block the delete.
 */
export function terminateCrypto(): void {
  running?.stop('terminated');
  running = null;
}

/** Test seam: replaces the worker with an in-process API (`null` restores the worker). */
export function setCryptoForTests(api: CryptoClient | null): void {
  terminateCrypto();
  override = api;
}
