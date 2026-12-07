/**
 * The boot sync step (`start.ts`): a local-only visit only listens and never loads the lifecycle; an identity row, an
 * account notice or the database going away hands the tab over to it.
 */
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '../db/open.ts';
import { DB_NAME } from '../db/schema.ts';
import { IDENTITY, resetDatabase, signIn } from '../db/test/helpers.ts';
import { storeDek } from '../db/keys.ts';
import { postSync } from '../lib/broadcast.ts';
import { pendingLogEntries, resetLog } from '../lib/log.ts';
import type * as EngineModule from './engine.ts';
import type * as LifecycleModule from './lifecycle.ts';
import { pauseSync, resumeSync, setLifecycleForTests } from './lifecycle.ts';
import { IDENTITY_KEY, setStartForTests, startSync } from './start.ts';
import { STATE } from './state.ts';
import { resetSyncStatusForTests } from './status.ts';
import {
  bootedVersion,
  getClientVersion,
  hasBootListeners,
  releaseBootListeners,
  resetClientVersionForTests,
} from './shared.ts';

function fakeLifecycle() {
  return {
    startSync: vi.fn(() => Promise.resolve()),
    closeSync: vi.fn(() => Promise.resolve()),
  };
}

let lifecycle: ReturnType<typeof fakeLifecycle>;
let loader: ReturnType<typeof vi.fn<() => Promise<typeof LifecycleModule>>>;

/** Lets queued broadcast deliveries and promise chains run. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
  resetLog();
  lifecycle = fakeLifecycle();
  loader = vi.fn(() => Promise.resolve(lifecycle as unknown as typeof LifecycleModule));
  setStartForTests(loader);
});

afterEach(async () => {
  setStartForTests(null);
  await setLifecycleForTests(null);
  resetClientVersionForTests();
});

describe('boot sync step', () => {
  it('reads the identity row under the state module key', () => {
    expect(IDENTITY_KEY).toBe(STATE.identity);
  });

  it('only listens on a local-only device: sets the version and never loads the lifecycle', async () => {
    await startSync('2.3.4');
    expect(getClientVersion()).toBe('2.3.4');
    expect(bootedVersion()).toBe('2.3.4');
    await settle();
    expect(loader).not.toHaveBeenCalled();
  });

  it('hands over at once when an identity row exists', async () => {
    await signIn();
    await startSync('1.0.0');
    expect(loader).toHaveBeenCalledTimes(1);
    expect(lifecycle.startSync).toHaveBeenCalledWith('1.0.0');
    // The boot listeners are gone: a later notice is the lifecycle's business.
    expect(hasBootListeners()).toBe(false);
    postSync({ type: 'status', status: 'account' });
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('hands over when the identity read fails, so the lifecycle reads again and logs it', async () => {
    vi.spyOn(getDb().syncState, 'get').mockRejectedValueOnce(new Error('read failed'));
    await startSync('1.0.0');
    expect(lifecycle.startSync).toHaveBeenCalledWith('1.0.0');
  });

  it('hands over on an account notice (a sign-in in this tab or another)', async () => {
    await startSync('1.0.0');
    postSync({ type: 'status', status: 'account' });
    await vi.waitFor(() => {
      expect(lifecycle.startSync).toHaveBeenCalledWith('1.0.0');
    });
    expect(lifecycle.closeSync).not.toHaveBeenCalled();
  });

  it('subscribes once when the boot step runs twice', async () => {
    await startSync('1.0.0');
    await startSync('1.0.0');
    postSync({ type: 'status', status: 'account' });
    await vi.waitFor(() => {
      expect(lifecycle.startSync).toHaveBeenCalledTimes(1);
    });
    await settle();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('stops for good when another tab announces it is deleting the database', async () => {
    await startSync('1.0.0');
    postSync({ type: 'status', status: 'deleting' });
    await vi.waitFor(() => {
      expect(lifecycle.closeSync).toHaveBeenCalledTimes(1);
    });
    expect(lifecycle.startSync).not.toHaveBeenCalled();
  });

  it('stops for good when the database goes away under the tab (versionchange)', async () => {
    await startSync('1.0.0');
    await Dexie.delete(DB_NAME);
    await vi.waitFor(() => {
      expect(lifecycle.closeSync).toHaveBeenCalledTimes(1);
    });
    expect(lifecycle.startSync).not.toHaveBeenCalled();
  });

  it('logs a lifecycle that fails to load, and never rejects', async () => {
    loader.mockRejectedValueOnce(new Error('chunk failed'));
    await signIn();
    await expect(startSync('1.0.0')).resolves.toBeUndefined();
    expect(pendingLogEntries().some((e) => e.code === 'lifecycle.loadFailed')).toBe(true);
  });

  it('loads a lifecycle that failed to download again at the next reconnect', async () => {
    loader.mockRejectedValueOnce(new Error('chunk failed'));
    await signIn();
    await startSync('1.0.0');
    expect(lifecycle.startSync).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => {
      expect(lifecycle.startSync).toHaveBeenCalledWith('1.0.0');
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('logs a lifecycle that fails to start, and never rejects', async () => {
    lifecycle.startSync.mockRejectedValueOnce(new Error('start failed'));
    await signIn();
    await expect(startSync('1.0.0')).resolves.toBeUndefined();
    expect(pendingLogEntries().some((e) => e.code === 'lifecycle.startFailed')).toBe(true);
  });

  it('stops listening once the boot listeners are released', async () => {
    await startSync('1.0.0');
    expect(hasBootListeners()).toBe(true);
    releaseBootListeners();
    expect(hasBootListeners()).toBe(false);
    postSync({ type: 'status', status: 'account' });
    await settle();
    expect(loader).not.toHaveBeenCalled();
  });

  it('lets the lifecycle take over the subscriptions when an account operation resumes in a local-only tab', async () => {
    const engine = {
      startEngine: vi.fn(),
      stopEngine: vi.fn(() => Promise.resolve()),
      requestSync: vi.fn(() => Promise.resolve()),
      retryForeign: vi.fn(() => Promise.resolve()),
      isEngineRunning: vi.fn(() => true),
    };
    await setLifecycleForTests({
      loadEngine: () => Promise.resolve(engine as unknown as typeof EngineModule),
    });
    await startSync('1.0.0');
    // What account.ts does around a sign-in: pause, write the identity and key, resume.
    await pauseSync();
    await signIn();
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    await storeDek(getDb(), { userId: IDENTITY.userId, dekGen: IDENTITY.dekGen, key });
    await resumeSync();
    expect(engine.startEngine).toHaveBeenCalledTimes(1);
    await settle();
    // The lifecycle subscribed itself and released the boot listeners, so its own notice didn't load it again.
    expect(loader).not.toHaveBeenCalled();
    // And later notices reach the lifecycle: a sign-out elsewhere stops the engine here.
    await getDb().syncState.delete(STATE.identity);
    postSync({ type: 'status', status: 'account' });
    await vi.waitFor(() => {
      expect(engine.stopEngine).toHaveBeenCalled();
    });
  });
});
