/**
 * The main thread's handle on the crypto worker (ARCHITECTURE §10). The worker starts on first use and lives until
 * `terminateCrypto()` (sign-out with data removal terminates it before deleting the database). Only the lazily loaded
 * engine and account modules import this file, so a signed-out visit never downloads the worker or hash-wasm.
 *
 * Tests install an in-process API (`createCryptoApi()` from the worker module) with `setCryptoForTests`.
 */
import * as Comlink from 'comlink';
import type { CryptoApi } from '../workers/crypto.worker.ts';

/** The worker API as the main thread sees it: every method is async and takes and returns cloneable values. */
export type CryptoClient = {
  readonly [K in keyof CryptoApi]: (
    ...args: Parameters<CryptoApi[K]>
  ) => Promise<Awaited<ReturnType<CryptoApi[K]>>>;
};

let worker: Worker | null = null;
let remote: Comlink.Remote<CryptoApi> | null = null;
let override: CryptoClient | null = null;

/** The crypto API, starting the worker if it is not running. */
export function getCrypto(): CryptoClient {
  if (override !== null) return override;
  if (remote === null) {
    worker = new Worker(new URL('../workers/crypto.worker.ts', import.meta.url), {
      type: 'module',
      name: 'castiron-crypto',
    });
    remote = Comlink.wrap<CryptoApi>(worker);
  }
  // Comlink.Remote<CryptoApi> maps each method to the same parameters and a Promise of the awaited result.
  return remote;
}

/** True while a worker is running (for tests and Diagnostics). */
export function isCryptoRunning(): boolean {
  return worker !== null;
}

/**
 * Stops the worker and drops its pending handles with it. The next `getCrypto()` starts a new one. Call it before
 * deleting the database, so the worker's open connection does not block the delete.
 */
export function terminateCrypto(): void {
  if (remote !== null) remote[Comlink.releaseProxy]();
  worker?.terminate();
  worker = null;
  remote = null;
}

/** Test seam: replaces the worker with an in-process API (`null` restores the worker). */
export function setCryptoForTests(api: CryptoClient | null): void {
  terminateCrypto();
  override = api;
}
