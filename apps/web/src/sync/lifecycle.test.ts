/**
 * When the engine runs (ARCHITECTURE §7): the lifecycle loads the engine module only for a signed-in identity
 * with a stored DEK, registers the foreign retry with it, and restarts it when the identity changes.
 */
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryForeign as housekeepingRetryForeign } from '../db/housekeeping.ts';
import { clearKeys, storeDek } from '../db/keys.ts';
import { getDb } from '../db/open.ts';
import { DB_NAME } from '../db/schema.ts';
import { IDENTITY, resetDatabase, signIn } from '../db/test/helpers.ts';
import { postSync } from '../lib/broadcast.ts';
import type * as EngineModule from './engine.ts';
import {
  DELETING_STATUS,
  ENGINE_LOAD_MESSAGE,
  evaluateSync,
  isEngineLoaded,
  pauseSync,
  releaseSyncHold,
  resumeSync,
  setLifecycleForTests,
  startSync,
  stopSync,
  syncNow,
} from './lifecycle.ts';
import { pendingLogEntries } from '../lib/log.ts';
import { SYNC_LOCK } from './lock.ts';
import { setIdentity, STATE } from './state.ts';
import {
  DEFAULT_SYNC_STATUS,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  subscribeSyncStatus,
} from './status.ts';
import { getClientVersion, resetClientVersionForTests } from './shared.ts';
import { createFakeLocks, type FakeLocks } from './test/locks.ts';

function fakeEngine() {
  return {
    startEngine: vi.fn(),
    stopEngine: vi.fn(() => Promise.resolve()),
    requestSync: vi.fn(() => Promise.resolve()),
    retryForeign: vi.fn(() => Promise.resolve()),
    isEngineRunning: vi.fn(() => true),
  };
}

let engine: ReturnType<typeof fakeEngine>;
let loadEngine: ReturnType<typeof vi.fn<() => Promise<typeof EngineModule>>>;

async function storeKey(dekGen = IDENTITY.dekGen): Promise<void> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
  await storeDek(getDb(), { userId: IDENTITY.userId, dekGen, key });
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
  engine = fakeEngine();
  loadEngine = vi.fn(() => Promise.resolve(engine as unknown as typeof EngineModule));
  await setLifecycleForTests({ loadEngine });
});

afterEach(async () => {
  await setLifecycleForTests(null);
  resetClientVersionForTests();
});

describe('lifecycle', () => {
  it('never loads the engine without an identity', async () => {
    await startSync('2.3.4');
    expect(getClientVersion()).toBe('2.3.4');
    expect(loadEngine).not.toHaveBeenCalled();
    expect(isEngineLoaded()).toBe(false);
    expect(getSyncStatus().state).toBe('localOnly');
    expect(await housekeepingRetryForeign()).toBe(false);
  });

  it('treats a damaged identity row as no identity', async () => {
    setSyncStatus({ ...DEFAULT_SYNC_STATUS, state: 'signedOut' });
    await getDb().syncState.put({ key: STATE.identity, value: { userId: 7 } });
    await evaluateSync();
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    expect(loadEngine).not.toHaveBeenCalled();
  });

  it('shows signed out without loading the engine when the session or the key is gone', async () => {
    await signIn();
    await evaluateSync();
    expect(getSyncStatus().state).toBe('signedOut');
    await storeKey();
    await setIdentity(getDb(), { ...IDENTITY, signedIn: false });
    await evaluateSync();
    expect(getSyncStatus().state).toBe('signedOut');
    expect(loadEngine).not.toHaveBeenCalled();
  });

  it('starts the engine once and registers the foreign retry with it', async () => {
    await signIn();
    await storeKey();
    await startSync('1.0.0');
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    expect(await housekeepingRetryForeign()).toBe(true);
    expect(engine.retryForeign).toHaveBeenCalledTimes(1);
    await syncNow();
    expect(engine.requestSync).toHaveBeenCalledTimes(1);
  });

  it('restarts the engine for a new key generation and stops it on sign-out', async () => {
    await signIn();
    await storeKey();
    await evaluateSync();
    await setIdentity(getDb(), { ...IDENTITY, dekGen: 2 });
    await storeKey(2);
    await evaluateSync();
    expect(engine.stopEngine).toHaveBeenCalled();
    expect(engine.startEngine).toHaveBeenCalledTimes(2);

    await clearKeys(getDb());
    await evaluateSync();
    expect(await housekeepingRetryForeign()).toBe(false);
    await syncNow();
    expect(engine.requestSync).not.toHaveBeenCalled();
  });

  it('holds evaluations while paused and resumes them', async () => {
    await signIn();
    await storeKey();
    await pauseSync();
    await evaluateSync();
    expect(engine.startEngine).not.toHaveBeenCalled();
    await resumeSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
  });

  it('re-evaluates on a cross-tab status notice', async () => {
    await startSync('1.0.0');
    await signIn();
    await storeKey();
    postSync({ type: 'status', status: 'account' });
    await vi.waitFor(() => {
      expect(engine.startEngine).toHaveBeenCalledTimes(1);
    });
  });

  it('loads the engine again after its chunk failed to download, at the next reconnect', async () => {
    loadEngine.mockRejectedValueOnce(new Error('chunk failed'));
    await signIn();
    await storeKey();
    await evaluateSync();
    expect(engine.startEngine).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(engine.startEngine).toHaveBeenCalledTimes(1);
    });
    expect(loadEngine).toHaveBeenCalledTimes(2);
  });

  it('never says synced while the engine is not loaded, and says it could not load once', async () => {
    await signIn();
    await storeKey();
    const synced = { state: 'upToDate', pending: 0, lastSyncAt: 1_000, message: null };
    await getDb().syncState.put({ key: 'status', value: synced });
    loadEngine.mockRejectedValue(new Error('offline'));
    let now = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const states: string[] = [];
    const unsubscribe = subscribeSyncStatus(() => states.push(getSyncStatus().state));

    await startSync('1.0.0');
    for (let retry = 1; retry <= 4; retry += 1) {
      // A reconnect retries; a notice from the leader tab re-evaluates too.
      now += 4_000;
      const loads = loadEngine.mock.calls.length;
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => {
        expect(loadEngine.mock.calls.length).toBeGreaterThan(loads);
      });
      postSync({ type: 'status', status: 'upToDate' });
      await evaluateSync();
    }
    loadEngine.mockResolvedValue(engine as unknown as typeof EngineModule);
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(engine.startEngine).toHaveBeenCalledTimes(1);
    });
    unsubscribe();
    clock.mockRestore();
    // The row once before the first attempt, then nothing but the outage, then the row once more.
    expect(states).toEqual(['upToDate', 'retrying', 'needsAttention', 'upToDate']);
  });

  it('says it could not load only after three failures and ten seconds', async () => {
    await signIn();
    await storeKey();
    loadEngine.mockRejectedValue(new Error('offline'));
    let now = 0;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    const retryAt = async (time: number, attempt: number): Promise<void> => {
      now = time;
      window.dispatchEvent(new Event('online'));
      await vi.waitFor(() => {
        expect(loadEngine).toHaveBeenCalledTimes(attempt);
      });
      // Waits for the evaluation the retry queued (one more failed load, which is not counted).
      await evaluateSync();
      loadEngine.mock.calls.pop();
    };
    await startSync('1.0.0');
    // Quick reconnects: the third failure is too soon after the first.
    await retryAt(1_000, 2);
    await retryAt(2_000, 3);
    expect(getSyncStatus().state).toBe('retrying');
    await retryAt(12_000, 4);
    expect(getSyncStatus().message).toBe(ENGINE_LOAD_MESSAGE);
    clock.mockRestore();
  });

  it('drops a pending engine load retry when sync stops', async () => {
    loadEngine.mockRejectedValueOnce(new Error('chunk failed'));
    await signIn();
    await storeKey();
    await evaluateSync();
    await stopSync();
    window.dispatchEvent(new Event('online'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loadEngine).toHaveBeenCalledTimes(1);
    expect(engine.startEngine).not.toHaveBeenCalled();
  });

  it('logs a failed evaluation and keeps going', async () => {
    await setLifecycleForTests({
      loadEngine,
      db: () => {
        throw new Error('db gone');
      },
    });
    await expect(evaluateSync()).resolves.toBeUndefined();
    await stopSync();
  });

  it('clears a pause and resets the status on stop, so a later evaluation starts again', async () => {
    await signIn();
    await storeKey();
    await evaluateSync();
    setSyncStatus({ state: 'needsAttention', pending: 2, lastSyncAt: 5, message: 'x' });
    await pauseSync();
    await stopSync();
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(2);
  });

  it('stops for good when another tab announces it is deleting the database', async () => {
    await startSync('1.0.0');
    await signIn();
    await storeKey();
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    postSync({ type: 'status', status: DELETING_STATUS });
    await vi.waitFor(() => {
      expect(engine.stopEngine).toHaveBeenCalled();
    });
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    // Later notices don't restart it: the database is going away under this tab.
    postSync({ type: 'status', status: 'account' });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
  });

  it('stops when another tab deletes the database (versionchange)', async () => {
    await startSync('1.0.0');
    await signIn();
    await storeKey();
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    // Another tab's deletion: this tab's open connection gets `versionchange` and db/open.ts emits it.
    await Dexie.delete(DB_NAME);
    await vi.waitFor(() => {
      expect(engine.stopEngine).toHaveBeenCalled();
    });
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    expect(await housekeepingRetryForeign()).toBe(false);
  });
});

describe('the sync lock during an account operation (K52)', () => {
  async function withLocks(): Promise<{ locks: FakeLocks; order: string[] }> {
    const locks = createFakeLocks();
    const order: string[] = [];
    await setLifecycleForTests({ loadEngine, locks: () => locks });
    engine.stopEngine.mockImplementation(() => {
      order.push(`stopEngine held=${String(locks.held() !== null)}`);
      return Promise.resolve();
    });
    await signIn();
    await storeKey();
    await evaluateSync();
    return { locks, order };
  }

  it('steals the lock before the engine stops and keeps it until the resume', async () => {
    const { locks, order } = await withLocks();
    // Another tab leads.
    let otherStolen = false;
    void locks
      .request(SYNC_LOCK, {}, () => new Promise<never>(() => undefined))
      .catch(() => {
        otherStolen = true;
      });
    await vi.waitFor(() => {
      expect(locks.held()).not.toBeNull();
    });
    await pauseSync();
    expect(order).toEqual(['stopEngine held=true']);
    expect(otherStolen).toBe(true);
    expect(locks.events.filter((e) => e.type === 'grant' && e.steal)).toHaveLength(1);
    const hold = locks.held();
    await evaluateSync();
    expect(locks.held()).toBe(hold);
    await resumeSync();
    await vi.waitFor(() => {
      expect(locks.held()).toBeNull();
    });
    expect(engine.startEngine).toHaveBeenCalledTimes(2);
  });

  it('releases only at the last resume of nested pauses, and on a reset of the test seam', async () => {
    const { locks } = await withLocks();
    await pauseSync();
    await pauseSync();
    expect(locks.events.filter((e) => e.type === 'request' && e.steal)).toHaveLength(1);
    await resumeSync();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(locks.held()).not.toBeNull();
    await resumeSync();
    await vi.waitFor(() => {
      expect(locks.held()).toBeNull();
    });
    await pauseSync();
    expect(locks.held()).not.toBeNull();
    await setLifecycleForTests({ loadEngine });
    await vi.waitFor(() => {
      expect(locks.held()).toBeNull();
    });
  });

  it('keeps the hold through stopSync until releaseSyncHold', async () => {
    const { locks } = await withLocks();
    await pauseSync();
    await stopSync();
    expect(locks.held()).not.toBeNull();
    releaseSyncHold();
    await vi.waitFor(() => {
      expect(locks.held()).toBeNull();
    });
  });

  it('logs a hold stolen by another operation and stays paused', async () => {
    const { locks } = await withLocks();
    await pauseSync();
    const releaseOther = await new Promise<() => void>((granted) => {
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      void locks.request(SYNC_LOCK, { steal: true }, () => {
        granted(release);
        return held;
      });
    });
    await vi.waitFor(() => {
      expect(pendingLogEntries().some((e) => e.code === 'lifecycle.holdLost')).toBe(true);
    });
    await evaluateSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    await resumeSync();
    releaseOther();
    await vi.waitFor(() => {
      expect(locks.held()).toBeNull();
    });
  });

  it('without Web Locks, pauses and resumes as before', async () => {
    await setLifecycleForTests({ loadEngine, locks: () => null });
    await signIn();
    await storeKey();
    await evaluateSync();
    await pauseSync();
    expect(engine.stopEngine).toHaveBeenCalledTimes(1);
    await resumeSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(2);
  });

  it('takes no hold for a pause that was resumed before its queued step ran', async () => {
    const { locks } = await withLocks();
    void pauseSync();
    await resumeSync();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(locks.events.filter((e) => e.steal)).toEqual([]);
    expect(locks.held()).toBeNull();
    expect(engine.stopEngine).not.toHaveBeenCalled();
  });
});
