/**
 * The public sync API: each account wrapper loads `account.ts` on first call and forwards its arguments and result.
 * Every call here fails early (no Argon2): the point is the forwarding, not the flows (`account.test.ts`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/open.ts';
import { resetDatabase } from '../db/test/helpers.ts';
import { setAccountDepsForTests } from './account.ts';
import type { CryptoClient } from './crypto-client.ts';
import type * as EngineModule from './engine.ts';
import * as sync from './index.ts';
import { setLifecycleForTests } from './lifecycle.ts';
import { createCryptoApi, dataFetch, TEST_CLIENT_VERSION } from './test/harness.ts';
import { createTransport } from './transport.ts';

const choices = { chooseData: () => 'cancel' as const, keepPhotos: () => false };

type Operation = (...args: unknown[]) => Promise<unknown>;

beforeEach(async () => {
  await resetDatabase();
  const loadEngine = vi.fn(() => Promise.resolve({} as typeof EngineModule));
  await setLifecycleForTests({ loadEngine });
  const api = createCryptoApi({ getDb, fetch: dataFetch() });
  const crypto: CryptoClient = { ...api, benchmarkKdf: () => Promise.resolve(42) };
  setAccountDepsForTests({
    db: getDb,
    transport: createTransport({
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
      clientVersion: TEST_CLIENT_VERSION,
    }),
    crypto: () => crypto,
  });
});

afterEach(async () => {
  setAccountDepsForTests(null);
  await setLifecycleForTests(null);
});

describe('public sync API', () => {
  it('forwards every account operation', async () => {
    const offline = { ok: false, error: 'offline' };
    const notSignedIn = { ok: false, error: 'notSignedIn' };
    const wrongKey = { ok: false, error: 'wrongKey' };
    expect(await sync.createAccount('a', 'x', 'iPad')).toEqual({
      ok: false,
      error: 'invalidUsername',
    });
    expect(await sync.signIn('lifter', 'x', 'iPad', choices)).toEqual(offline);
    expect(await sync.signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: false });
    expect(await sync.recover('lifter', 'bad', 'x', 'iPad', choices)).toEqual(wrongKey);
    expect(await sync.verifyRecoveryKit('lifter', 'bad')).toEqual(wrongKey);
    expect(await sync.changePassphrase('x', 'y')).toEqual(notSignedIn);
    expect(await sync.rotateRecoveryKit('x')).toEqual(notSignedIn);
    expect(await sync.resetAccount('RESET lifter', 'x')).toEqual(notSignedIn);
    expect(await sync.deleteAccount('x', { keepLocalCopy: true })).toEqual(notSignedIn);
    expect(await sync.checkAccountPassphrase('x')).toEqual(notSignedIn);
    expect(await sync.listSessions()).toEqual(offline);
    expect(await sync.revokeSession('s')).toEqual(offline);
    expect(await sync.fetchAccountSummary()).toEqual(offline);
    expect(await sync.checkPassphrase('short', null)).toEqual({ ok: false, reason: 'tooShort' });
    expect((await sync.generatePassphrase()).split(' ')).toHaveLength(6);
    expect(await sync.benchmarkKdf()).toBe(42);
  });

  it('exports the recovery-key normalizer and the status API eagerly', () => {
    expect(sync.normalizeRecoveryKey('abcde-fghjk-mnpqr-stvwx-yz012-34567')).toBe(
      'ABCDEFGHJKMNPQRSTVWXYZ01234567',
    );
    expect(sync.getSyncStatus().state).toBe(sync.DEFAULT_SYNC_STATUS.state);
  });
});

/**
 * A lazy module that fails to load (a dropped connection, a chunk gone after a deploy). Each test imports a fresh copy
 * of `index.ts` whose `account.ts` / `lifecycle.ts` import throws until `failLoad` is cleared, so it can also show
 * that the next call imports again instead of reusing the failure.
 */
describe('public sync API when a lazy module fails to load', () => {
  let failLoad = true;
  const logSpy = vi.fn();
  const fakeAccount = {
    signIn: vi.fn<Operation>(() => Promise.resolve({ ok: true })),
    deleteAccount: vi.fn<Operation>(() => Promise.resolve({ ok: true })),
    checkPassphrase: vi.fn<Operation>(() => Promise.resolve({ ok: false, reason: 'tooShort' })),
    generatePassphrase: vi.fn(() => Promise.resolve('one two three four five six')),
  };
  const fakeLifecycle = { syncNow: vi.fn(() => Promise.resolve()) };

  function loadFailure(): never {
    throw new TypeError('Failed to fetch dynamically imported module');
  }

  async function freshSync(): Promise<typeof import('./index.ts')> {
    vi.resetModules();
    vi.doMock('../lib/log.ts', async (importOriginal) => ({
      ...(await importOriginal<typeof import('../lib/log.ts')>()),
      log: logSpy,
    }));
    vi.doMock('./account.ts', () => (failLoad ? loadFailure() : fakeAccount));
    vi.doMock('./lifecycle.ts', () => (failLoad ? loadFailure() : fakeLifecycle));
    return import('./index.ts');
  }

  beforeEach(() => {
    failLoad = true;
    logSpy.mockClear();
    fakeAccount.signIn.mockClear();
    fakeAccount.deleteAccount.mockClear();
    fakeAccount.checkPassphrase.mockClear();
    fakeLifecycle.syncNow.mockClear();
  });

  afterEach(() => {
    vi.doUnmock('../lib/log.ts');
    vi.doUnmock('./account.ts');
    vi.doUnmock('./lifecycle.ts');
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('resolves every account result as a server failure and logs the load', async () => {
    const fresh = await freshSync();
    const server = { ok: false, error: 'server' };
    expect(await fresh.createAccount('lifter', 'x', 'iPad')).toEqual(server);
    expect(await fresh.signIn('lifter', 'x', 'iPad', choices)).toEqual(server);
    expect(await fresh.signOut({ removeData: false })).toEqual(server);
    expect(await fresh.recover('lifter', 'key', 'x', 'iPad', choices)).toEqual(server);
    expect(await fresh.verifyRecoveryKit('lifter', 'key')).toEqual(server);
    expect(await fresh.changePassphrase('x', 'y')).toEqual(server);
    expect(await fresh.rotateRecoveryKit('x')).toEqual(server);
    expect(await fresh.resetAccount('RESET lifter', 'x')).toEqual(server);
    expect(await fresh.deleteAccount('x', { keepLocalCopy: true })).toEqual(server);
    expect(await fresh.checkAccountPassphrase('x')).toEqual(server);
    expect(await fresh.listSessions()).toEqual(server);
    expect(await fresh.revokeSession('s')).toEqual(server);
    expect(await fresh.fetchAccountSummary()).toEqual(server);
    expect(logSpy).toHaveBeenCalledTimes(13);
    expect(logSpy).toHaveBeenCalledWith('error', 'sync', 'account.loadFailed', {
      error: expect.any(String) as unknown,
    });
  });

  it('says offline when the browser is offline', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fresh = await freshSync();
    expect(await fresh.signIn('lifter', 'x', 'iPad', choices)).toEqual({
      ok: false,
      error: 'offline',
    });
  });

  it('shows no passphrase hint rather than a wrong one', async () => {
    const fresh = await freshSync();
    expect(await fresh.checkPassphrase('short', null)).toEqual({ ok: true });
    expect(logSpy).toHaveBeenCalledOnce();
  });

  it('rejects generatePassphrase, benchmarkKdf and syncNow, logging the load', async () => {
    const fresh = await freshSync();
    await expect(fresh.generatePassphrase()).rejects.toThrow();
    await expect(fresh.benchmarkKdf()).rejects.toThrow();
    await expect(fresh.syncNow()).rejects.toThrow();
    await expect(fresh.stopSync()).rejects.toThrow();
    expect(logSpy.mock.calls.map((call) => call[2] as unknown)).toEqual([
      'account.loadFailed',
      'account.loadFailed',
      'lifecycle.loadFailed',
      'lifecycle.loadFailed',
    ]);
  });

  it('imports again on the next call instead of keeping the failure', async () => {
    const fresh = await freshSync();
    expect(await fresh.signIn('lifter', 'x', 'iPad', choices)).toEqual({
      ok: false,
      error: 'server',
    });
    failLoad = false;
    expect(await fresh.signIn('lifter', 'x', 'iPad', choices)).toEqual({ ok: true });
    expect(fakeAccount.signIn).toHaveBeenCalledWith('lifter', 'x', 'iPad', choices);
    expect(await fresh.checkPassphrase('short', null)).toEqual({ ok: false, reason: 'tooShort' });
    expect(await fresh.generatePassphrase()).toBe('one two three four five six');
    await fresh.syncNow();
    expect(fakeLifecycle.syncNow).toHaveBeenCalledOnce();
  });

  it('passes on an error the operation itself throws or rejects with, unchanged and not logged', async () => {
    failLoad = false;
    const fresh = await freshSync();
    const rejected = new RangeError('signIn failed');
    const thrown = new Error('deleteAccount failed');
    const checkRejected = new RangeError('checkPassphrase failed');
    fakeAccount.signIn.mockRejectedValueOnce(rejected);
    fakeAccount.deleteAccount.mockImplementationOnce(() => {
      throw thrown;
    });
    fakeAccount.checkPassphrase.mockRejectedValueOnce(checkRejected);
    await expect(fresh.signIn('lifter', 'x', 'iPad', choices)).rejects.toBe(rejected);
    await expect(fresh.deleteAccount('x', { keepLocalCopy: true })).rejects.toBe(thrown);
    await expect(fresh.checkPassphrase('short', null)).rejects.toBe(checkRejected);
    expect(logSpy).not.toHaveBeenCalled();
  });
});
