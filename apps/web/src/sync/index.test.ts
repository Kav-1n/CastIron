/**
 * The public sync API: each account wrapper loads `account.ts` on first call and forwards its arguments and result.
 * Every call here fails early (no Argon2): the point is the forwarding, not the flows (`account.test.ts`).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/open.ts';
import { resetDatabase } from '../db/test/helpers.ts';
import { createCryptoApi } from '../workers/crypto.worker.ts';
import { setAccountDepsForTests } from './account.ts';
import type { CryptoClient } from './crypto-client.ts';
import type * as EngineModule from './engine.ts';
import * as sync from './index.ts';
import { setLifecycleForTests } from './lifecycle.ts';
import { dataFetch, TEST_CLIENT_VERSION } from './test/harness.ts';
import { createTransport } from './transport.ts';

const choices = { chooseData: () => 'cancel' as const, keepPhotos: () => false };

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
