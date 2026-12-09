/**
 * The account transitions (ARCHITECTURE §5.3, §9.5, §10) against the in-memory reference server, with the real
 * transport and the real crypto API (real Argon2id, so these tests are slow). The engine is a fake: the lifecycle
 * only has to be paused and resumed around each transition.
 */
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadDek } from '../db/keys.ts';
import { getDb } from '../db/open.ts';
import { DB_NAME, SYNCED_TABLES, syncedTable, type CastironDb } from '../db/schema.ts';
import { resetDatabase, testId, water } from '../db/test/helpers.ts';
import { put } from '../db/write.ts';
import {
  changePassphrase,
  checkAccountPassphrase,
  checkPassphrase,
  createAccount,
  deleteAccount,
  fetchAccountSummary,
  generatePassphrase,
  listSessions,
  recover,
  resetAccount,
  revokeSession,
  rotateRecoveryKit,
  setAccountDepsForTests,
  signIn,
  signOut,
  verifyRecoveryKit,
  type DataChoice,
  type SignInChoices,
} from './account.ts';
import type { CryptoClient } from './crypto-client.ts';
import type * as EngineModule from './engine.ts';
import { pauseSync, resumeSync, setLifecycleForTests } from './lifecycle.ts';
import { SYNC_LOCK } from './lock.ts';
import {
  getCursor,
  getFlag,
  getHeld,
  getIdentity,
  getPendingBatch,
  setCursor,
  setFlag,
  setHeld,
  setIdentity,
  setPendingBatch,
  STATE,
} from './state.ts';
import { DEFAULT_SYNC_STATUS, getSyncStatus, resetSyncStatusForTests } from './status.ts';
import {
  createCryptoApi,
  dataFetch,
  disposeDevices,
  makeDevice,
  type Device,
  type DeviceOptions,
} from './test/harness.ts';
import {
  createReferenceServer,
  errorResponse,
  type ReferenceServer,
} from './test/referenceServer.ts';
import { createFakeLocks, type FakeLocks } from './test/locks.ts';

// Every key derivation is a real 64 MiB Argon2id.
vi.setConfig({ testTimeout: 120_000 });

const PASS = 'quiet orbit lantern maple drift';
const NEW_PASS = 'amber canyon velvet ribbon tide';
const NOT_A_KIT = 'ABCDEFGHJKMNPQRSTVWXYZ01234567';

let server: ReferenceServer;
let devices: Device[] = [];
let engine: ReturnType<typeof fakeEngine>;

function fakeEngine() {
  return {
    startEngine: vi.fn(),
    stopEngine: vi.fn(() => Promise.resolve()),
    requestSync: vi.fn(() => Promise.resolve()),
    retryForeign: vi.fn(() => Promise.resolve()),
    isEngineRunning: vi.fn(() => true),
  };
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
  server = createReferenceServer();
  engine = fakeEngine();
  await setLifecycleForTests({
    loadEngine: () => Promise.resolve(engine as unknown as typeof EngineModule),
  });
});

afterEach(async () => {
  setAccountDepsForTests(null);
  await setLifecycleForTests(null);
  await disposeDevices(devices);
  devices = [];
});

/** A new device whose database, session and crypto the account API uses from now on. */
async function switchToDevice(
  name: string,
  wrap?: (api: CryptoClient) => CryptoClient,
  options?: DeviceOptions,
): Promise<Device> {
  const device = await makeDevice(server, name, options);
  devices.push(device);
  setAccountDepsForTests({
    db: () => device.db,
    transport: device.transport,
    crypto: () => wrap?.(device.crypto) ?? device.crypto,
  });
  return device;
}

/** The app's default database (the one "remove data" deletes) behind a new server session. */
async function defaultDbDevice(options?: DeviceOptions): Promise<Device> {
  const device = await makeDevice(server, 'default', options);
  devices.push(device);
  const api: CryptoClient = createCryptoApi({ getDb, fetch: dataFetch() });
  setAccountDepsForTests({ db: getDb, transport: device.transport, crypto: () => api });
  return device;
}

function choices(choice: DataChoice = 'merge', keepPhotos = false) {
  const chooseData = vi.fn<SignInChoices['chooseData']>(() => choice);
  const keep = vi.fn<SignInChoices['keepPhotos']>(() => keepPhotos);
  return { chooseData, keepPhotos: keep };
}

async function recordCount(db: CastironDb): Promise<number> {
  let count = 0;
  for (const name of SYNCED_TABLES) count += await syncedTable(db, name).count();
  return count;
}

async function created(
  name: string,
  username = 'lifter',
): Promise<{ device: Device; kit: string }> {
  const device = await switchToDevice(name);
  const result = await createAccount(username, PASS, name);
  if (!result.ok) throw new Error(`createAccount failed: ${result.error}`);
  return { device, kit: result.recoveryKey };
}

describe('create account', () => {
  it('stores the key and identity and queues every local record', async () => {
    const device = await switchToDevice('a');
    await put('waterLogs', water(), device.db);
    await device.db.foreign.put({
      id: testId(),
      seq: 3,
      deleted: false,
      blob: new Uint8Array(40),
      error: 'decrypt',
      receivedAt: 1,
      appVersion: '',
    });
    await setCursor(device.db, 9);
    const result = await createAccount('  Lifter ', PASS, 'iPad');
    expect(result).toMatchObject({ ok: true, recoveryKey: expect.any(String) as string });
    const identity = await getIdentity(device.db);
    expect(identity).toMatchObject({
      username: 'lifter',
      dekGen: 1,
      deviceName: 'iPad',
      signedIn: true,
    });
    expect((await loadDek(device.db))?.userId).toBe(identity?.userId);
    expect(await device.db.outbox.count()).toBe(1);
    expect(await device.db.foreign.count()).toBe(0);
    expect(await getCursor(device.db)).toBe(0);
    expect(await getFlag(device.db, STATE.firstSyncPending)).toBe(false);
    expect(await device.crypto.pendingCount()).toBe(0);
  });

  it('refuses a second account while signed in, and runs one operation at a time', async () => {
    await switchToDevice('a');
    const [first, second] = await Promise.all([
      createAccount('lifter', PASS, 'a'),
      createAccount('other', PASS, 'a'),
    ]);
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, error: 'alreadySignedIn' });
  });

  it('maps every refusal before and after the request', async () => {
    const device = await switchToDevice('a');
    expect(await createAccount('a', PASS, 'a')).toEqual({ ok: false, error: 'invalidUsername' });
    expect(await createAccount('lifter', 'short', 'a')).toEqual({
      ok: false,
      error: 'weakPassphrase',
      reason: 'tooShort',
    });
    server.setSignupClosed(true);
    expect(await createAccount('lifter', PASS, 'a')).toEqual({ ok: false, error: 'signupClosed' });
    server.setSignupClosed(false);
    device.client.setOnline(false);
    expect(await createAccount('lifter', PASS, 'a')).toEqual({ ok: false, error: 'offline' });
    device.client.setOnline(true);
    expect(await device.crypto.pendingCount()).toBe(0);
    expect(await getIdentity(device.db)).toBeNull();
  });

  it('reports a taken username', async () => {
    await created('a');
    await switchToDevice('b');
    expect(await createAccount('lifter', PASS, 'b')).toEqual({ ok: false, error: 'usernameTaken' });
  });

  it('reports an expired handle when the prompt took too long', async () => {
    const device = await switchToDevice('a');
    let clock = Date.now();
    const api = createCryptoApi({ getDb: () => device.db, fetch: dataFetch(), now: () => clock });
    setAccountDepsForTests({
      db: () => device.db,
      transport: device.transport,
      crypto: () => ({
        ...api,
        commitSignup: (handle: string, userId: string) => {
          clock += 11 * 60 * 1000;
          return api.commitSignup(handle, userId);
        },
      }),
    });
    expect(await createAccount('lifter', PASS, 'a')).toEqual({ ok: false, error: 'expired' });
    expect(await getIdentity(device.db)).toBeNull();
  });
});

describe('sign in', () => {
  it('signs a new device in without asking, then refuses a wrong passphrase', async () => {
    await created('a');
    const b = await switchToDevice('b');
    expect(await signIn('lifter', `${PASS}x`, 'b', choices())).toEqual({
      ok: false,
      error: 'credentials',
    });
    expect(await signIn('nobody', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'credentials',
    });
    const asked = choices();
    expect(await signIn('LIFTER', PASS, 'b', asked)).toEqual({ ok: true });
    expect(asked.chooseData).not.toHaveBeenCalled();
    expect(await getIdentity(b.db)).toMatchObject({ username: 'lifter', signedIn: true });
    expect(await getFlag(b.db, STATE.firstSyncPending)).toBe(true);
    expect(await loadDek(b.db)).not.toBeNull();
    expect(await signIn('lifter', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'alreadySignedIn',
    });
  });

  it('asks about local data: cancel changes nothing and signs the session out', async () => {
    await created('a');
    const b = await switchToDevice('b');
    await put('waterLogs', water(), b.db);
    const asked = choices('cancel');
    expect(await signIn('lifter', PASS, 'b', asked)).toEqual({ ok: false, error: 'cancelled' });
    expect(asked.chooseData).toHaveBeenCalledWith('localData');
    expect(await getIdentity(b.db)).toBeNull();
    expect(await loadDek(b.db)).toBeNull();
    expect(b.client.sessionId).toBeNull();
    expect(await b.crypto.pendingCount()).toBe(0);
  });

  it('replaces local data on request, asking about photos', async () => {
    await created('a');
    const b = await switchToDevice('b');
    await put('waterLogs', water(), b.db);
    await setCursor(b.db, 4);
    const asked = choices('replace', true);
    expect(await signIn('lifter', PASS, 'b', asked)).toEqual({ ok: true });
    expect(asked.keepPhotos).toHaveBeenCalledOnce();
    expect(await recordCount(b.db)).toBe(0);
    expect(await getCursor(b.db)).toBe(0);
    expect(await getFlag(b.db, STATE.firstSyncPending)).toBe(false);
  });

  it('asks again for another account, and for a reset key; resumes silently otherwise', async () => {
    const { device: a } = await created('a');
    await put('waterLogs', water(), a.db);
    const identity = await getIdentity(a.db);
    if (identity === null) throw new Error('no identity');
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: true });

    // Same user, same key generation: resume, keep the cursor and the seqs.
    await setCursor(a.db, 6);
    const resumed = choices();
    expect(await signIn('lifter', PASS, 'a', resumed)).toEqual({ ok: true });
    expect(resumed.chooseData).not.toHaveBeenCalled();
    expect(await getCursor(a.db)).toBe(6);
    expect(await getFlag(a.db, STATE.firstSyncPending)).toBe(false);
    await signOut({ removeData: false });

    // The same user with another key generation: the account was reset elsewhere.
    await setIdentity(a.db, { ...identity, dekGen: 7, signedIn: false });
    const reset = choices('merge');
    expect(await signIn('lifter', PASS, 'a', reset)).toEqual({ ok: true });
    expect(reset.chooseData).toHaveBeenCalledWith('accountReset');
    expect(await getCursor(a.db)).toBe(0);
    expect(await getFlag(a.db, STATE.firstSyncPending)).toBe(true);
    await signOut({ removeData: false });

    // Another user.
    await setIdentity(a.db, { ...identity, userId: crypto.randomUUID(), signedIn: false });
    const other = choices('cancel');
    expect(await signIn('lifter', PASS, 'a', other)).toEqual({ ok: false, error: 'cancelled' });
    expect(other.chooseData).toHaveBeenCalledWith('differentAccount');
  });

  it('maps rate limits, an update requirement and a failed unwrap', async () => {
    await created('a');
    const b = await switchToDevice('b');
    const removeLimit = server.intercept((request) =>
      request.path === '/api/auth/prelogin'
        ? errorResponse('rate_limited', {}, { 'Retry-After': '30' })
        : null,
    );
    expect(await signIn('lifter', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'rateLimited',
      retryAfterSec: 30,
    });
    removeLimit();
    server.setMinClientVersion('9.0.0');
    expect(await signIn('lifter', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'updateRequired',
    });
    server.setMinClientVersion('0.0.0');
    const user = server.user('lifter');
    if (user === undefined) throw new Error('no user');
    user.wrappedDekPw = 'A'.repeat(80);
    expect(await signIn('lifter', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'credentials',
    });
    expect(b.client.sessionId).toBeNull();
    expect(await getIdentity(b.db)).toBeNull();
  });

  it('stays uniform when the server sends unsupported key parameters', async () => {
    await created('a');
    await switchToDevice('b');
    server.intercept((request) =>
      request.path === '/api/auth/prelogin'
        ? Response.json({ salt: 'A'.repeat(22), kdf: { alg: 'argon2id', v: 1, m: 1, t: 1, p: 1 } })
        : null,
    );
    const result = await signIn('lifter', PASS, 'b', choices());
    expect(result.ok).toBe(false);
    expect(result).not.toMatchObject({ error: 'offline' });
  });
});

describe('sign out', () => {
  it('keeps the data and the queue, forgets the key, works offline', async () => {
    const { device } = await created('a');
    await put('waterLogs', water(), device.db);
    device.client.setOnline(false);
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: false });
    expect(await getIdentity(device.db)).toMatchObject({ signedIn: false });
    expect(await loadDek(device.db)).toBeNull();
    expect(await device.db.outbox.count()).toBe(1);
    expect(await recordCount(device.db)).toBe(1);
  });

  it('removes the whole database on request', async () => {
    await defaultDbDevice();
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    await put('waterLogs', water(), getDb());
    expect(await signOut({ removeData: true })).toEqual({ ok: true, serverSignedOut: true });
    expect(await Dexie.exists(DB_NAME)).toBe(false);
  });

  it('starts sync again when this tab signs in after removing data', async () => {
    await defaultDbDevice();
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    expect(await signOut({ removeData: true })).toEqual({ ok: true, serverSignedOut: true });
    expect(engine.stopEngine).toHaveBeenCalled();
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    expect(await signIn('lifter', PASS, 'a', choices())).toEqual({ ok: true });
    expect(engine.startEngine).toHaveBeenCalledTimes(2);
  });

  it('tells the other tabs to stop before deleting the database', async () => {
    await defaultDbDevice();
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    const seen: string[] = [];
    const sibling = new BroadcastChannel('castiron-sync');
    const deletingSeen = new Promise<void>((resolve) => {
      sibling.onmessage = (event: MessageEvent<{ type: string; status?: string }>) => {
        if (event.data.type !== 'status' || event.data.status === undefined) return;
        seen.push(event.data.status);
        if (event.data.status === 'deleting') resolve();
      };
    });
    try {
      expect(await signOut({ removeData: true })).toMatchObject({ ok: true });
      await deletingSeen;
    } finally {
      sibling.close();
    }
    expect(seen).toContain('deleting');
  });
});

/**
 * K42: sign-out stops sync and aborts the requests in flight before it revokes the session. `trace` records the
 * fetches, the aborts and the engine's stop in order; `/api/account` and `/api/sync/push` are held open until
 * their signal aborts, like a slow request that a navigation would cancel later.
 */
describe('sign out order (K42)', () => {
  const HELD = new Set(['/api/account', '/api/sync/push']);

  function tracing(trace: string[]): DeviceOptions {
    return {
      wrapFetch: (inner) => (url, init) => {
        trace.push(`fetch ${url}`);
        if (!HELD.has(url)) return inner(url, init);
        return new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            trace.push(`abort ${url}`);
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        });
      },
    };
  }

  function traceEngineStop(trace: string[]): void {
    engine.stopEngine.mockImplementation(() => {
      trace.push('stopEngine');
      return Promise.resolve();
    });
  }

  function expectInOrder(trace: string[], ...events: string[]): void {
    const at = events.map((event) => trace.indexOf(event));
    expect(at, trace.join(' | ')).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  }

  async function signedInTracing(
    trace: string[],
    options: DeviceOptions = tracing(trace),
  ): Promise<{ device: Device; summary: ReturnType<typeof fetchAccountSummary> }> {
    // The app's default database, because that is the one the lifecycle evaluates and the engine runs against.
    const device = await defaultDbDevice(options);
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    traceEngineStop(trace);
    trace.length = 0;
    // The held account request is in flight when the user signs out.
    const summary = fetchAccountSummary();
    await vi.waitFor(() => {
      expect(trace).toContain('fetch /api/account');
    });
    return { device, summary };
  }

  it('sends the account screens requests with keepalive, so a navigation never cancels them', async () => {
    const keepalive: Record<string, unknown> = {};
    await defaultDbDevice({
      wrapFetch: (inner) => (url, init) => {
        keepalive[url] = init.keepalive;
        return inner(url, init);
      },
    });
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    expect((await fetchAccountSummary()).ok).toBe(true);
    expect((await listSessions()).ok).toBe(true);
    expect(keepalive['/api/account']).toBe(true);
    expect(keepalive['/api/account/sessions']).toBe(true);
  });

  it('keeping data: stops the engine and aborts the request in flight before the logout', async () => {
    const trace: string[] = [];
    const { summary } = await signedInTracing(trace);
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: true });
    expect(await summary).toEqual({ ok: false, error: 'cancelled' });
    expectInOrder(trace, 'stopEngine', 'abort /api/account', 'fetch /api/auth/logout');
    expect(await getIdentity(getDb())).toMatchObject({ signedIn: false });
  });

  it('removing data: stops the engine and aborts the request in flight before the logout', async () => {
    const trace: string[] = [];
    const { summary } = await signedInTracing(trace);
    expect(await signOut({ removeData: true })).toEqual({ ok: true, serverSignedOut: true });
    expect(await summary).toEqual({ ok: false, error: 'cancelled' });
    expectInOrder(trace, 'stopEngine', 'abort /api/account', 'fetch /api/auth/logout');
    expect(await Dexie.exists(DB_NAME)).toBe(false);
  });

  it('offline: the local sign-out still happens, in the same order, and the abort is not a failure', async () => {
    const trace: string[] = [];
    const { device, summary } = await signedInTracing(trace);
    device.client.setOnline(false);
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: false });
    expect(await summary).toEqual({ ok: false, error: 'cancelled' });
    expectInOrder(trace, 'stopEngine', 'abort /api/account', 'fetch /api/auth/logout');
    expect(await getIdentity(getDb())).toMatchObject({ signedIn: false });
  });

  it('refuses a request that starts during the sign-out, so nothing follows the logout', async () => {
    const trace: string[] = [];
    const late: { request: ReturnType<typeof fetchAccountSummary> | null } = { request: null };
    const base = tracing(trace);
    const { summary } = await signedInTracing(trace, {
      wrapFetch: (inner) => (url, init) => {
        const next = base.wrapFetch?.(inner) ?? inner;
        // A screen asks for the summary while the logout is on the wire.
        if (url === '/api/auth/logout') late.request = fetchAccountSummary();
        return next(url, init);
      },
    });
    expect(await signOut({ removeData: false })).toMatchObject({ ok: true });
    expect(await summary).toEqual({ ok: false, error: 'cancelled' });
    expect(await late.request).toEqual({ ok: false, error: 'cancelled' });
    expect(trace.filter((entry) => entry === 'fetch /api/account')).toHaveLength(1);
    expect(trace.slice(trace.indexOf('fetch /api/auth/logout') + 1)).not.toContain(
      'fetch /api/account',
    );
  });

  it('a failed removal resumes sync and lets requests through again', async () => {
    const trace: string[] = [];
    const { summary } = await signedInTracing(trace);
    const delete_ = vi.spyOn(Dexie, 'delete').mockRejectedValueOnce(new Error('blocked'));
    const starts = engine.startEngine.mock.calls.length;
    await expect(signOut({ removeData: true })).rejects.toThrow('blocked');
    delete_.mockRestore();
    expect(await summary).toEqual({ ok: false, error: 'cancelled' });
    expect(engine.startEngine.mock.calls.length).toBeGreaterThan(starts);
    trace.length = 0;
    const second = fetchAccountSummary();
    await vi.waitFor(() => {
      expect(trace).toContain('fetch /api/account');
    });
    void second;
  });
});

/**
 * K52: an account operation takes the sync lock from every tab before this tab's engine stops and keeps it until its
 * database changes are final, so no other tab's engine can lead (and sync) in between. The other tab is simulated
 * with the fake lock manager: it holds the lock (it leads) or waits for it (this tab leads), queues again when its
 * lock is stolen, and records what it would read first once it leads.
 */
describe('sync lock across tabs (K52)', () => {
  interface Sibling {
    /** What the other tab saw when it was granted the lock again: whether it was during the operation. */
    readonly led: Promise<string>;
  }

  let locks: FakeLocks;
  let trace: string[];

  /** Records every steal and its release in `trace`. */
  function tracedLocks(inner: FakeLocks): FakeLocks {
    return {
      ...inner,
      request(name, options, callback) {
        if (options.steal !== true) return inner.request(name, options, callback);
        return inner.request(name, options, async (lock) => {
          trace.push('steal');
          try {
            return await callback(lock);
          } finally {
            trace.push('release');
          }
        });
      },
    };
  }

  /** This tab's engine holds the lock until `stopEngine`, like the real one. */
  function localLeader(): void {
    let stop = (): void => undefined;
    void locks
      .request(SYNC_LOCK, {}, () => new Promise<void>((resolve) => (stop = resolve)))
      .catch(() => trace.push('local stolen'));
    engine.stopEngine.mockImplementation(() => {
      trace.push('stopEngine');
      stop();
      return Promise.resolve();
    });
  }

  /** The other tab: leads now or queues; once stolen it queues again; `led` settles at grant number `at`. */
  function sibling(state: () => Promise<string>, at = 2): Sibling {
    let grants = 0;
    const led = new Promise<string>((resolve) => {
      const ask = (): void => {
        locks
          .request(SYNC_LOCK, {}, async () => {
            grants += 1;
            trace.push(`sibling leads ${String(grants)}`);
            if (grants === at) resolve(await state());
            return new Promise<never>(() => undefined);
          })
          .catch(() => {
            trace.push('sibling stolen');
            ask();
          });
      };
      ask();
    });
    // Without the hold the other tab is never stolen from, so it never leads again: fail fast, not at the timeout.
    const never = new Promise<string>((resolve) => {
      setTimeout(() => {
        resolve('never led again');
      }, 10_000);
    });
    return { led: Promise.race([led, never]) };
  }

  function traceDeletion(): void {
    const original = Dexie.delete.bind(Dexie);
    vi.spyOn(Dexie, 'delete').mockImplementation(async (name) => {
      await original(name);
      trace.push('deleted');
    });
  }

  function expectInOrder(...events: string[]): void {
    const at = events.map((event) => trace.indexOf(event));
    expect(at, trace.join(' | ')).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  }

  async function signedIn(): Promise<Device> {
    locks = createFakeLocks();
    trace = [];
    await setLifecycleForTests({
      loadEngine: () => Promise.resolve(engine as unknown as typeof EngineModule),
      locks: () => tracedLocks(locks),
    });
    const device = await defaultDbDevice({
      wrapFetch: (inner) => (url, init) => {
        trace.push(`fetch ${url}`);
        return inner(url, init);
      },
    });
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    // createAccount held the lock too, and released it.
    expect(locks.held()).toBeNull();
    trace.length = 0;
    engine.stopEngine.mockImplementation(() => {
      trace.push('stopEngine');
      return Promise.resolve();
    });
    return device;
  }

  /** The other tab's first look once it leads again: "during" if the operation still holds the lock. */
  const signedInState = async (): Promise<string> => {
    const identity = await getIdentity(getDb());
    return `${trace.includes('release') ? 'after' : 'during'} signedIn=${String(identity?.signedIn)}`;
  };
  const dbState = async (): Promise<string> =>
    `${trace.includes('release') ? 'after' : 'during'} exists=${String(await Dexie.exists(DB_NAME))}`;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeping data, this tab leads: the queued tab leads only after the identity is signed out', async () => {
    await signedIn();
    localLeader();
    const other = sibling(signedInState, 1);
    await vi.waitFor(() => {
      expect(locks.queued()).toBe(1);
    });
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: true });
    expect(await other.led).toBe('after signedIn=false');
    expectInOrder('steal', 'stopEngine', 'fetch /api/auth/logout', 'release', 'sibling leads 1');
    expectInOrder('local stolen', 'stopEngine');
    expect(trace).not.toContain('sibling stolen');
  });

  it('keeping data, another tab leads: it steps down before the logout and leads again after', async () => {
    await signedIn();
    const other = sibling(signedInState);
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    expect(await signOut({ removeData: false })).toEqual({ ok: true, serverSignedOut: true });
    expect(await other.led).toBe('after signedIn=false');
    expectInOrder(
      'sibling leads 1',
      'steal',
      'fetch /api/auth/logout',
      'release',
      'sibling leads 2',
    );
    expectInOrder('sibling leads 1', 'sibling stolen', 'fetch /api/auth/logout');
  });

  it('removing data: the lock is released only after the database is deleted', async () => {
    await signedIn();
    traceDeletion();
    const other = sibling(dbState);
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    expect(await signOut({ removeData: true })).toEqual({ ok: true, serverSignedOut: true });
    expect(await other.led).toBe('after exists=false');
    expectInOrder('steal', 'fetch /api/auth/logout', 'deleted', 'release', 'sibling leads 2');
    expectInOrder('sibling stolen', 'fetch /api/auth/logout');
  });

  it('deleting the account without a local copy: released only after the database is deleted', async () => {
    await signedIn();
    traceDeletion();
    const other = sibling(dbState);
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    expect(await deleteAccount(PASS, { keepLocalCopy: false })).toEqual({ ok: true });
    expect(await other.led).toBe('after exists=false');
    expectInOrder('steal', 'fetch /api/account', 'deleted', 'release', 'sibling leads 2');
    expectInOrder('sibling stolen', 'fetch /api/account');
  });

  it('a failed removal releases the lock and resumes sync', async () => {
    await signedIn();
    const other = sibling(signedInState);
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    const starts = engine.startEngine.mock.calls.length;
    vi.spyOn(Dexie, 'delete').mockRejectedValueOnce(new Error('blocked'));
    await expect(signOut({ removeData: true })).rejects.toThrow('blocked');
    expect(await other.led).toMatch(/^after /u);
    expectInOrder('steal', 'release', 'sibling leads 2');
    expectInOrder('sibling stolen', 'release');
    expect(engine.startEngine.mock.calls.length).toBeGreaterThan(starts);
  });

  it('keeps the lock through a nested pause until the last resume', async () => {
    await signedIn();
    const other = sibling(signedInState);
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    await pauseSync();
    await pauseSync();
    expect(trace.filter((entry) => entry === 'steal')).toHaveLength(1);
    await resumeSync();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(trace).not.toContain('release');
    await resumeSync();
    expect(await other.led).toBe('after signedIn=true');
  });
});

describe('recovery kit', () => {
  it('recovers with the kit, rotates the kit and checks it', async () => {
    const { device: a, kit } = await created('a');
    expect(await verifyRecoveryKit('lifter', kit)).toEqual({ ok: true });
    expect(await verifyRecoveryKit('lifter', NOT_A_KIT)).toEqual({ ok: false, error: 'wrongKey' });
    expect(await verifyRecoveryKit('lifter', 'not a key')).toEqual({
      ok: false,
      error: 'wrongKey',
    });

    const rotated = await rotateRecoveryKit(PASS);
    if (!rotated.ok) throw new Error(rotated.error);
    expect(rotated.recoveryKey).not.toBe(kit);
    expect(await verifyRecoveryKit('lifter', kit)).toEqual({ ok: false, error: 'wrongKey' });
    expect(await rotateRecoveryKit(NEW_PASS)).toEqual({ ok: false, error: 'credentials' });

    const b = await switchToDevice('b');
    expect(await recover('lifter', rotated.recoveryKey, 'short', 'b', choices())).toEqual({
      ok: false,
      error: 'weakPassphrase',
      reason: 'tooShort',
    });
    const recovered = await recover('lifter', rotated.recoveryKey, NEW_PASS, 'b', choices());
    expect(recovered).toMatchObject({ ok: true, recoveryKey: expect.any(String) as string });
    expect(await getIdentity(b.db)).toMatchObject({ username: 'lifter', signedIn: true });
    expect(await loadDek(b.db)).not.toBeNull();
    // Every other session was signed out; the new passphrase works.
    setAccountDepsForTests({ db: () => a.db, transport: a.transport, crypto: () => a.crypto });
    expect(await listSessions()).toEqual({ ok: false, error: 'notSignedIn' });
    expect(await getIdentity(a.db)).toMatchObject({ signedIn: false });
    expect(await signIn('lifter', NEW_PASS, 'a', choices())).toEqual({ ok: true });
  });

  it('refuses a wrong kit and a cancelled data choice without changing the account', async () => {
    const { kit } = await created('a');
    const b = await switchToDevice('b');
    expect(await recover('lifter', NOT_A_KIT, NEW_PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'wrongKey',
    });
    await put('waterLogs', water(), b.db);
    expect(await recover('lifter', kit, NEW_PASS, 'b', choices('cancel'))).toEqual({
      ok: false,
      error: 'cancelled',
    });
    expect(await b.crypto.pendingCount()).toBe(0);
    expect(await verifyRecoveryKit('lifter', kit)).toEqual({ ok: true });
  });

  it('maps a 401 on recover/finish to expired while recover/start stays wrongKey', async () => {
    const { kit } = await created('a');
    const b = await switchToDevice('b');
    const removeStart = server.intercept((request) =>
      request.path === '/api/auth/recover/start' ? errorResponse('unauthorized') : null,
    );
    expect(await recover('lifter', kit, NEW_PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'wrongKey',
    });
    removeStart();

    const removeFinish = server.intercept((request) =>
      request.path === '/api/auth/recover/finish' ? errorResponse('unauthorized') : null,
    );
    expect(await recover('lifter', kit, NEW_PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'expired',
    });
    removeFinish();
    expect(await b.crypto.pendingCount()).toBe(0);
  });
});

describe('passphrase change', () => {
  it('changes the passphrase after checking the current one', async () => {
    await created('a');
    expect(await changePassphrase(NEW_PASS, PASS)).toEqual({ ok: false, error: 'credentials' });
    expect(await changePassphrase(PASS, 'short')).toEqual({
      ok: false,
      error: 'weakPassphrase',
      reason: 'tooShort',
    });
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: true });
    await switchToDevice('b');
    expect(await signIn('lifter', PASS, 'b', choices())).toEqual({
      ok: false,
      error: 'credentials',
    });
    expect(await signIn('lifter', NEW_PASS, 'b', choices())).toEqual({ ok: true });
  });

  it('signs this device out when the session expired', async () => {
    const { device } = await created('a');
    device.client.dropSession();
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: false, error: 'notSignedIn' });
    expect(await getIdentity(device.db)).toMatchObject({ signedIn: false });
    expect(await loadDek(device.db)).toBeNull();
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: false, error: 'notSignedIn' });
  });

  it('reads a 401 as an expired session whenever it comes, a 403 as a refusal (no order assumed)', async () => {
    const { device } = await created('a');
    let calls = 0;
    server.intercept((request) => {
      if (request.path !== '/api/account/passphrase') return null;
      calls += 1;
      return calls === 1 ? errorResponse('forbidden') : errorResponse('unauthorized');
    });
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: false, error: 'forbidden' });
    expect(await getIdentity(device.db)).toMatchObject({ signedIn: true });
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: false, error: 'notSignedIn' });
    expect(await getIdentity(device.db)).toMatchObject({ signedIn: false });
  });

  it('reads a forbidden code at another status as a server error', async () => {
    await created('a');
    server.intercept((request) =>
      request.path === '/api/account/passphrase'
        ? new Response(JSON.stringify({ error: { code: 'forbidden', message: 'No' } }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          })
        : null,
    );
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: false, error: 'server' });
  });
});

describe('passphrase rules with the username (ADR-0005 §1)', () => {
  const WITH_NAME = 'my LIFTER secret phrase';
  const refused = { ok: false, error: 'weakPassphrase', reason: 'containsUsername' };

  it('refuses a new passphrase that contains the username on change, reset and recovery', async () => {
    const { kit } = await created('a');
    expect(await changePassphrase(PASS, WITH_NAME)).toEqual(refused);
    expect(await resetAccount('RESET lifter', WITH_NAME)).toEqual(refused);
    // Nothing changed: the old passphrase still opens the account.
    expect(await changePassphrase(PASS, NEW_PASS)).toEqual({ ok: true });

    const b = await switchToDevice('b');
    expect(await recover('lifter', kit, WITH_NAME, 'b', choices())).toEqual(refused);
    expect(await getIdentity(b.db)).toBeNull();
    expect(await b.crypto.pendingCount()).toBe(0);
    expect(await verifyRecoveryKit('lifter', kit)).toEqual({ ok: true });
  });
});

describe('account reset', () => {
  it('clears the pending batch, seqs, cursor and quarantine before queueing every record', async () => {
    const { device } = await created('a');
    const db = device.db;
    const ids = [testId(), testId(), testId()];
    for (const id of ids) await put('waterLogs', water({}, id), db);
    await db.outbox.clear();
    const identity = await getIdentity(db);
    if (identity === null) throw new Error('no identity');
    const first = ids[0] ?? '';
    await setPendingBatch(db, {
      batchId: crypto.randomUUID(),
      userId: identity.userId,
      dekGen: identity.dekGen,
      changes: [
        { id: first, table: 'waterLogs', baseSeq: 0, deleted: false, blob: 'A'.repeat(64), rev: 1 },
      ],
    });
    await db.recordSeq.bulkPut(
      ids.map((id, i) => ({ id, table: 'waterLogs' as const, seq: i + 1 })),
    );
    await setCursor(db, 3);
    await db.foreign.put({
      id: testId(),
      seq: 2,
      deleted: false,
      blob: new Uint8Array(40),
      error: 'decrypt',
      receivedAt: 1,
      appVersion: '',
    });
    await setHeld(db, { [first]: { rev: 1, reason: 'tooLarge' } });
    await setFlag(db, STATE.fullResync, true);

    expect(await resetAccount('RESET someone', NEW_PASS)).toEqual({
      ok: false,
      error: 'confirmMismatch',
    });
    const result = await resetAccount(' RESET lifter ', NEW_PASS);
    expect(result).toMatchObject({ ok: true, recoveryKey: expect.any(String) as string });

    expect(await getPendingBatch(db)).toBeNull();
    expect(await db.recordSeq.count()).toBe(0);
    expect(await getCursor(db)).toBe(0);
    expect(await db.foreign.count()).toBe(0);
    expect(await getHeld(db)).toEqual({});
    expect(await getFlag(db, STATE.fullResync)).toBe(false);
    expect((await db.outbox.toArray()).map((row) => row.id).sort()).toEqual([...ids].sort());
    expect(await getIdentity(db)).toMatchObject({ dekGen: 2, signedIn: true });
    expect(await loadDek(db)).toMatchObject({ userId: identity.userId, dekGen: 2 });
    expect(server.user('lifter')?.dekGen).toBe(2);
    expect(server.records('lifter').size).toBe(0);

    // The new passphrase opens the new key on another device.
    await switchToDevice('b');
    expect(await signIn('lifter', NEW_PASS, 'b', choices())).toEqual({ ok: true });
  });

  it('keeps everything when the server refuses the reset', async () => {
    const { device } = await created('a');
    await setCursor(device.db, 5);
    device.client.setOnline(false);
    expect(await resetAccount('RESET lifter', NEW_PASS)).toEqual({ ok: false, error: 'offline' });
    expect(await getCursor(device.db)).toBe(5);
    expect(await getIdentity(device.db)).toMatchObject({ dekGen: 1 });
    expect(await device.crypto.pendingCount()).toBe(0);
  });

  it('needs a signed-in account and a stored key', async () => {
    const device = await switchToDevice('a', (api) => ({
      ...api,
      prepareReset: () => Promise.resolve({ ok: false, error: 'noKey' } as const),
    }));
    expect(await resetAccount('RESET lifter', NEW_PASS)).toEqual({
      ok: false,
      error: 'notSignedIn',
    });
    await setIdentity(device.db, {
      userId: crypto.randomUUID(),
      username: 'lifter',
      dekGen: 1,
      deviceName: 'a',
      signedIn: true,
    });
    expect(await resetAccount('RESET lifter', NEW_PASS)).toEqual({
      ok: false,
      error: 'notSignedIn',
    });
  });
});

describe('account deletion', () => {
  it('checks the passphrase without deleting anything (Q3-1s-2)', async () => {
    const { device } = await created('a');
    await put('waterLogs', water(), device.db);
    expect(await checkAccountPassphrase(NEW_PASS)).toEqual({ ok: false, error: 'credentials' });
    expect(await checkAccountPassphrase(PASS)).toEqual({ ok: true });
    expect(server.user('lifter')).toBeDefined();
    expect(await getIdentity(device.db)).not.toBeNull();
    expect(await loadDek(device.db)).not.toBeNull();
    expect(await recordCount(device.db)).toBe(1);
  });

  it('refuses a wrong passphrase, then keeps a local-only copy', async () => {
    const { device } = await created('a');
    await put('waterLogs', water(), device.db);
    expect(await deleteAccount(NEW_PASS, { keepLocalCopy: true })).toEqual({
      ok: false,
      error: 'credentials',
    });
    expect(server.user('lifter')).toBeDefined();
    expect(await deleteAccount(PASS, { keepLocalCopy: true })).toEqual({ ok: true });
    expect(server.user('lifter')).toBeUndefined();
    expect(await getIdentity(device.db)).toBeNull();
    expect(await loadDek(device.db)).toBeNull();
    expect(await device.db.outbox.count()).toBe(0);
    expect(await recordCount(device.db)).toBe(1);
  });

  it('deletes the database without a local copy', async () => {
    await defaultDbDevice();
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    expect(await deleteAccount(PASS, { keepLocalCopy: false })).toEqual({ ok: true });
    expect(await Dexie.exists(DB_NAME)).toBe(false);
  });

  it('starts sync again when this tab creates an account after deleting without a local copy', async () => {
    await defaultDbDevice();
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    expect(await deleteAccount(PASS, { keepLocalCopy: false })).toEqual({ ok: true });
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    expect((await createAccount('lifter', PASS, 'a')).ok).toBe(true);
    expect(engine.startEngine).toHaveBeenCalledTimes(2);
  });

  it('reports an expired session from the delete request', async () => {
    const { device } = await created('a');
    server.intercept((request) =>
      request.method === 'DELETE' && request.path === '/api/account'
        ? errorResponse('unauthorized')
        : null,
    );
    expect(await deleteAccount(PASS, { keepLocalCopy: true })).toEqual({
      ok: false,
      error: 'notSignedIn',
    });
    expect(server.user('lifter')).toBeDefined();
    expect(await getIdentity(device.db)).toMatchObject({ signedIn: false });
  });
});

describe('sessions and summary', () => {
  it('lists and revokes sessions and reads the summary', async () => {
    const { device: a } = await created('a');
    await switchToDevice('b');
    expect((await signIn('lifter', PASS, 'b', choices())).ok).toBe(true);
    const listed = await listSessions();
    if (!listed.ok) throw new Error(listed.error);
    expect(listed.sessions).toHaveLength(2);
    const other = listed.sessions.find((s) => !s.current);
    expect(other?.deviceName).toBe('a');
    expect(await revokeSession(other?.id ?? '')).toEqual({ ok: true });
    expect(await revokeSession('missing')).toEqual({ ok: false, error: 'notFound' });
    expect(await fetchAccountSummary()).toMatchObject({
      ok: true,
      summary: { username: 'lifter', recordCount: 0 },
    });
    expect(await listSessions()).toMatchObject({ ok: true, sessions: [{ current: true }] });
    // The revoked device finds out on its next request.
    setAccountDepsForTests({ db: () => a.db, transport: a.transport, crypto: () => a.crypto });
    expect(await fetchAccountSummary()).toEqual({ ok: false, error: 'notSignedIn' });
  });

  it('maps server failures', async () => {
    await created('a');
    const answers: (() => Response | 'offline')[] = [
      () => errorResponse('server_error'),
      () => new Response('<html>', { status: 502 }),
      () => Response.json({ sessions: 'nope' }),
      () => errorResponse('bad_request'),
      () => errorResponse('payload_too_large'),
      () => 'offline',
    ];
    const expected = ['server', 'offline', 'server', 'invalidInput', 'payloadTooLarge', 'offline'];
    for (const [i, answer] of answers.entries()) {
      const remove = server.intercept((request) =>
        request.path === '/api/account/sessions' ? answer() : null,
      );
      expect(await listSessions()).toMatchObject({ ok: false, error: expected[i] });
      remove();
    }
  });
});

describe('pass-throughs', () => {
  it('checks and generates passphrases in the worker', async () => {
    await switchToDevice('a');
    expect(await checkPassphrase('short', null)).toEqual({ ok: false, reason: 'tooShort' });
    expect(await checkPassphrase('lifter lifter lifter lifter', 'lifter')).toMatchObject({
      ok: false,
    });
    const generated = await generatePassphrase();
    expect(generated.split(' ')).toHaveLength(6);
    expect(await checkPassphrase(generated, null)).toEqual({ ok: true });
  });
});
