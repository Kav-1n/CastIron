/** The worker handle (§10): one module worker, started on first use, terminated before a database delete. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCryptoApi } from '../workers/crypto.worker.ts';
import {
  getCrypto,
  isCryptoRunning,
  setCryptoForTests,
  terminateCrypto,
  type CryptoClient,
} from './crypto-client.ts';

class FakeWorker {
  static created: FakeWorker[] = [];
  readonly url: string;
  readonly options: WorkerOptions | undefined;
  readonly postMessage = vi.fn();
  readonly addEventListener = vi.fn();
  readonly removeEventListener = vi.fn();
  readonly terminate = vi.fn();

  constructor(url: URL | string, options?: WorkerOptions) {
    this.url = String(url);
    this.options = options;
    FakeWorker.created.push(this);
  }
}

beforeEach(() => {
  FakeWorker.created = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  setCryptoForTests(null);
  vi.unstubAllGlobals();
});

describe('crypto client', () => {
  it('starts one module worker on first use and reuses it', () => {
    expect(isCryptoRunning()).toBe(false);
    const first = getCrypto();
    expect(getCrypto()).toBe(first);
    expect(FakeWorker.created).toHaveLength(1);
    expect(FakeWorker.created[0]?.url).toContain('crypto.worker');
    expect(FakeWorker.created[0]?.options).toEqual({ type: 'module', name: 'castiron-crypto' });
    expect(isCryptoRunning()).toBe(true);
  });

  it('terminates the worker and starts a new one on the next use', () => {
    getCrypto();
    terminateCrypto();
    expect(FakeWorker.created[0]?.terminate).toHaveBeenCalledOnce();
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
});
