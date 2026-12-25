/**
 * When the engine runs (ARCHITECTURE §7: only while `identity.signedIn` is true and the DEK is in `keys`). It loads
 * on demand: the boot step (`start.ts`) hands over to it when an `identity` row exists or an account notice arrives,
 * and `account.ts` imports it. It loads the engine only when sync can run (and with it the crypto client, the worker
 * and hash-wasm).
 *
 * Every tab re-evaluates when a `status` message arrives on `castiron-sync` (the leader's status updates, and the
 * `account` notice `account.ts` posts after a transition), so a sign-in, sign-out or reset in one tab starts, stops
 * or restarts the engine everywhere. Evaluations are serialized; account operations pause them while they mutate.
 *
 * A tab that is about to delete the database posts `{type: 'status', status: 'deleting'}` first, and every other tab
 * stops its engine for good (it reloads after the deletion's `versionchange`). A `versionchange` from `db/open.ts`
 * (another tab upgraded or deleted the database, so this connection is closed) stops it the same way.
 *
 * While an account operation is paused it also holds the Web Lock `castiron-sync`, taken with `steal` before this
 * tab's engine stops (K52). A steal moves the lock at once and jumps the queue, so whichever tab led, its engine steps
 * down and no tab syncs until the operation's database changes are final; then the lock is released and the next
 * leader's first run re-reads the identity. Without Web Locks nothing is held (each tab is its own leader anyway).
 */
import { setForeignRetry } from '../db/housekeeping.ts';
import { hasDek } from '../db/keys.ts';
import { getDb, onDbEvent } from '../db/open.ts';
import type { CastironDb } from '../db/schema.ts';
import { postSync, subscribeSync } from '../lib/broadcast.ts';
import { errorCode, log } from '../lib/log.ts';
import { defaultLocks, SYNC_LOCK, type LockManagerLike } from './lock.ts';
import { getIdentity } from './state.ts';
import { refreshSyncStatus } from './statusShare.ts';
import {
  bootedVersion,
  DEFAULT_SYNC_STATUS,
  DELETING_STATUS,
  getSyncStatus,
  importDepsFirst,
  releaseBootListeners,
  retryLoadLater,
  setClientVersion,
  setSyncStatus,
} from './shared.ts';

type EngineModule = typeof import('./engine.ts');

export { DELETING_STATUS };

export const ENGINE_LOAD_MESSAGE = 'Sync could not load. Close Castiron and open it again.';
/** A short stall passes by itself: the message waits for this many failed loads and this long after the first. */
const ENGINE_MESSAGE_FAILURES = 3;
const ENGINE_MESSAGE_AFTER_MS = 10_000;

export interface LifecycleDeps {
  readonly db: () => CastironDb;
  readonly loadEngine: () => Promise<EngineModule>;
  /** `navigator.locks`, or null without Web Locks. */
  readonly locks: () => LockManagerLike | null;
}

const defaultDeps: LifecycleDeps = {
  db: getDb,
  loadEngine: () => importDepsFirst('__SYNC_DEPS_engine__', () => import('./engine.ts')),
  locks: defaultLocks,
};

let deps: LifecycleDeps = defaultDeps;
let engineModule: EngineModule | null = null;
/** `userId:dekGen` the running engine was started for; null when it is stopped. */
let engineKey: string | null = null;
let paused = 0;
let chain: Promise<void> = Promise.resolve();
let unsubscribe: (() => void) | null = null;
let unsubscribeDb: (() => void) | null = null;
/** `startSync` ran (the boot step), so the cross-tab subscriptions belong on while the tab lives. */
let booted = false;
/** The database is closed or going away under this tab (`versionchange`, or another tab deleting it). */
let closed = false;
/** Consecutive failed loads of the engine chunk, and the pending re-evaluation after one. */
let engineLoadFailures = 0;
let firstEngineFailureAt = 0;
let cancelEngineRetry: (() => void) | null = null;
/** Ends the account operation's hold on `castiron-sync` (K52); null when this tab holds none. */
let releaseHold: (() => void) | null = null;

/** Cancels the pending load retry and forgets the failures: sync stops, or has no session to run for. */
function forgetEngineLoadFailures(): void {
  cancelEngineRetry?.();
  cancelEngineRetry = null;
  engineLoadFailures = 0;
}

/**
 * Loads the engine module once. A chunk that fails to download (the connection dropped meanwhile) is tried again by
 * a later evaluation (`retryLoadLater`); otherwise sync would stay stopped in this tab until a reload.
 */
async function loadEngineModule(): Promise<EngineModule> {
  if (engineModule !== null) return engineModule;
  try {
    engineModule = await deps.loadEngine();
  } catch (err) {
    if (cancelEngineRetry === null) {
      cancelEngineRetry = retryLoadLater(engineLoadFailures, () => {
        cancelEngineRetry = null;
        void evaluateSync();
      });
      if (engineLoadFailures === 0) firstEngineFailureAt = Date.now();
      engineLoadFailures += 1;
    }
    throw err;
  }
  forgetEngineLoadFailures();
  return engineModule;
}

/**
 * The status while the engine is not loaded after a failure. Repeated failures with the browser online say so: a chunk
 * the screens import too may stay failed until a reload (WebKit), and so does a file that a deploy removed. Once said,
 * it stays until the engine loads, so it is announced once. The retries go on.
 */
async function showEngineLoadFailure(db: CastironDb): Promise<void> {
  const pending = await db.outbox.count();
  const { lastSyncAt, message } = getSyncStatus();
  const online = navigator.onLine;
  const lasting =
    engineLoadFailures >= ENGINE_MESSAGE_FAILURES &&
    Date.now() - firstEngineFailureAt >= ENGINE_MESSAGE_AFTER_MS;
  if (message === ENGINE_LOAD_MESSAGE || (lasting && online)) {
    setSyncStatus({ state: 'needsAttention', pending, lastSyncAt, message: ENGINE_LOAD_MESSAGE });
    return;
  }
  setSyncStatus({ state: online ? 'retrying' : 'offline', pending, lastSyncAt, message: null });
}

function enqueue(step: () => Promise<void>): Promise<void> {
  chain = chain.then(step).catch((err: unknown) => {
    log('error', 'sync', 'lifecycle.failed', { error: errorCode(err) });
  });
  return chain;
}

async function stopLoadedEngine(): Promise<void> {
  engineKey = null;
  setForeignRetry(null);
  if (engineModule !== null) await engineModule.stopEngine();
}

async function evaluateNow(): Promise<void> {
  if (paused > 0 || closed) return;
  const db = deps.db();
  const identity = await getIdentity(db);
  if (identity === null) {
    forgetEngineLoadFailures();
    await stopLoadedEngine();
    setSyncStatus(DEFAULT_SYNC_STATUS);
    return;
  }
  if (!identity.signedIn || !(await hasDek(db, identity.userId, identity.dekGen))) {
    forgetEngineLoadFailures();
    await stopLoadedEngine();
    setSyncStatus({
      state: 'signedOut',
      pending: await db.outbox.count(),
      lastSyncAt: getSyncStatus().lastSyncAt,
      message: null,
    });
    return;
  }
  const key = `${identity.userId}:${String(identity.dekGen)}`;
  // Until the leader publishes, show what it last persisted (TD-3). Not while the engine has failed to load: that row
  // is another run's state, often "Synced".
  const failedBefore = engineLoadFailures > 0;
  if (!failedBefore) await refreshSyncStatus(db);
  if (engineKey === key) return;
  await stopLoadedEngine();
  const loaded = await loadEngineModule().catch(async (err: unknown) => {
    await showEngineLoadFailure(db);
    throw err;
  });
  // It loads after all: back to the persisted status, once.
  if (failedBefore) await refreshSyncStatus(db);
  loaded.startEngine();
  // Registered here, synchronously with the start, so the boot's housekeeping step (which runs right after this
  // one) already finds it after an app update.
  setForeignRetry(() => loaded.retryForeign());
  engineKey = key;
}

/**
 * Re-reads the identity and starts, restarts or stops the engine to match. Resolves once the engine has started
 * (the lock is requested) or it was decided not to start it, never after a sync run. Never rejects.
 */
export function evaluateSync(): Promise<void> {
  return enqueue(evaluateNow);
}

/** Stops for good in this tab: the database is closed or being deleted elsewhere. */
function stopForClosedDb(): Promise<void> {
  closed = true;
  forgetEngineLoadFailures();
  return enqueue(async () => {
    try {
      await stopLoadedEngine();
    } finally {
      setSyncStatus(DEFAULT_SYNC_STATUS);
    }
  });
}

/** The boot listener's hand-over when the database goes away before the lifecycle loaded (`start.ts`). */
export function closeSync(): Promise<void> {
  return stopForClosedDb();
}

function subscribe(): void {
  releaseBootListeners();
  unsubscribe ??= subscribeSync((message) => {
    if (message.type !== 'status') return;
    if (message.status === DELETING_STATUS) void stopForClosedDb();
    else void evaluateSync();
  });
  unsubscribeDb ??= onDbEvent((event) => {
    if (event.type === 'versionchange') void stopForClosedDb();
  });
}

function unsubscribeAll(): void {
  unsubscribe?.();
  unsubscribe = null;
  unsubscribeDb?.();
  unsubscribeDb = null;
}

/**
 * Starts the lifecycle in this tab (`start.ts` hands over to it): takes the running app version, subscribes to
 * cross-tab notices and database events once, then evaluates.
 */
export function startSync(appVersion: string): Promise<void> {
  setClientVersion(appVersion);
  booted = true;
  subscribe();
  return evaluateSync();
}

/**
 * Takes `castiron-sync` from whichever tab holds it (`steal`: granted at once, ahead of every queued request; the
 * holder's request rejects and its engine steps down) and keeps it until `releaseSyncHold`. Resolves once granted.
 */
function holdSyncLock(): Promise<void> {
  if (releaseHold !== null) return Promise.resolve();
  const locks = deps.locks();
  if (locks === null) return Promise.resolve();
  return new Promise<void>((granted) => {
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    releaseHold = release;
    locks
      .request(SYNC_LOCK, { steal: true }, () => {
        granted();
        return held;
      })
      .catch((err: unknown) => {
        // Stolen in turn by another tab's account operation, or refused: this tab holds nothing any more.
        log('warn', 'sync', 'lifecycle.holdLost', { error: errorCode(err) });
        if (releaseHold === release) releaseHold = null;
        granted();
      });
  });
}

/**
 * Releases the account operation's hold on `castiron-sync`, once its database changes are final (`resumeSync` does it,
 * and the removal after the database is deleted). Another tab's queued engine may lead from then on.
 */
export function releaseSyncHold(): void {
  releaseHold?.();
  releaseHold = null;
}

/**
 * Stops the engine and the subscriptions (tests, and before deleting the database). Clears any pause and resets the
 * status to local-only whatever happens, so a later sign-in in this tab starts sync again. An operation's hold on the
 * lock stays until `releaseSyncHold`: the database is deleted after this.
 */
export function stopSync(): Promise<void> {
  releaseBootListeners();
  forgetEngineLoadFailures();
  unsubscribeAll();
  return enqueue(async () => {
    try {
      await stopLoadedEngine();
    } finally {
      paused = 0;
      setSyncStatus(DEFAULT_SYNC_STATUS);
    }
  });
}

/**
 * Account operations: take the sync lock from every tab, stop the engine and hold evaluations until `resumeSync`. The
 * lock comes first, so no other tab is granted it when this tab's engine lets it go.
 */
export function pauseSync(): Promise<void> {
  paused += 1;
  return enqueue(async () => {
    // Already resumed (an unawaited pause and resume): taking the lock now would hold it with nothing to release it.
    if (paused === 0) return;
    await holdSyncLock();
    await stopLoadedEngine();
  });
}

/**
 * Ends a `pauseSync`, re-evaluates here and tells the other tabs to re-evaluate. The last resume releases the sync
 * lock. After a `stopSync` (the database was deleted and this tab signs in again, or the boot step ran but had not
 * handed over yet) it subscribes.
 */
export function resumeSync(): Promise<void> {
  paused = Math.max(0, paused - 1);
  if (booted || bootedVersion() !== null) subscribe();
  postSync({ type: 'status', status: 'account' });
  if (paused === 0) releaseSyncHold();
  return evaluateSync();
}

/** Sync now. Resolves when the run ends in the leader; a no-op while the engine is not running. */
export async function syncNow(): Promise<void> {
  await chain;
  if (engineModule === null || engineKey === null) return;
  await engineModule.requestSync();
}

/** Test seam: replaces the database and engine loader, and resets the module state (`null` restores them). */
export async function setLifecycleForTests(next: Partial<LifecycleDeps> | null): Promise<void> {
  await stopSync();
  releaseSyncHold();
  engineModule = null;
  engineKey = null;
  paused = 0;
  booted = false;
  closed = false;
  deps = next === null ? defaultDeps : { ...defaultDeps, ...next };
}

/** For tests: whether the engine module was ever loaded in this context. */
export function isEngineLoaded(): boolean {
  return engineModule !== null;
}
