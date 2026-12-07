/**
 * When the engine runs (ARCHITECTURE §7: only while `identity.signedIn` is true and the DEK is in `keys`). This part
 * is eager and small: it reads the identity and, only when sync can run, imports the engine (and with it the crypto
 * client, the worker and hash-wasm). A signed-out or local-only visit never downloads them.
 *
 * Every tab re-evaluates when a `status` message arrives on `castiron-sync` (the leader's status updates, and the
 * `account` notice `account.ts` posts after a transition), so a sign-in, sign-out or reset in one tab starts, stops
 * or restarts the engine everywhere. Evaluations are serialized; account operations pause them while they mutate.
 *
 * A tab that is about to delete the database posts `{type: 'status', status: 'deleting'}` first, and every other tab
 * stops its engine for good (it reloads after the deletion's `versionchange`). A `versionchange` from `db/open.ts`
 * (another tab upgraded or deleted the database, so this connection is closed) stops it the same way.
 */
import { setForeignRetry } from '../db/housekeeping.ts';
import { hasDek } from '../db/keys.ts';
import { getDb, onDbEvent } from '../db/open.ts';
import type { CastironDb } from '../db/schema.ts';
import { postSync, subscribeSync } from '../lib/broadcast.ts';
import { errorCode, log } from '../lib/log.ts';
import { getIdentity } from './state.ts';
import { DEFAULT_SYNC_STATUS, getSyncStatus, refreshSyncStatus, setSyncStatus } from './status.ts';
import { setClientVersion } from './version.ts';

type EngineModule = typeof import('./engine.ts');

/** The `castiron-sync` status code a tab posts right before it deletes the database. */
export const DELETING_STATUS = 'deleting';

export interface LifecycleDeps {
  readonly db: () => CastironDb;
  readonly loadEngine: () => Promise<EngineModule>;
}

const defaultDeps: LifecycleDeps = {
  db: getDb,
  loadEngine: () => import('./engine.ts'),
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
    await stopLoadedEngine();
    setSyncStatus(DEFAULT_SYNC_STATUS);
    return;
  }
  if (!identity.signedIn || !(await hasDek(db, identity.userId, identity.dekGen))) {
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
  // Until the leader publishes, show what it last persisted (TD-3).
  await refreshSyncStatus(db);
  if (engineKey === key) return;
  await stopLoadedEngine();
  engineModule ??= await deps.loadEngine();
  const loaded = engineModule;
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
  return enqueue(async () => {
    try {
      await stopLoadedEngine();
    } finally {
      setSyncStatus(DEFAULT_SYNC_STATUS);
    }
  });
}

function subscribe(): void {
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
 * The boot step (§3.2): takes the running app version (sent in `X-Castiron-Client` and stored on `foreign` rows),
 * subscribes to cross-tab notices and database events once, then evaluates.
 */
export function startSync(appVersion: string): Promise<void> {
  setClientVersion(appVersion);
  booted = true;
  subscribe();
  return evaluateSync();
}

/**
 * Stops the engine and the subscriptions (tests, and before deleting the database). Clears any pause and resets the
 * status to local-only whatever happens, so a later sign-in in this tab starts sync again.
 */
export function stopSync(): Promise<void> {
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

/** Account operations: stop the engine and hold evaluations until `resumeSync`. */
export function pauseSync(): Promise<void> {
  paused += 1;
  return enqueue(stopLoadedEngine);
}

/**
 * Ends a `pauseSync`, re-evaluates here and tells the other tabs to re-evaluate. After a `stopSync` (the database was
 * deleted and this tab signs in again) it subscribes again.
 */
export function resumeSync(): Promise<void> {
  paused = Math.max(0, paused - 1);
  if (booted) subscribe();
  postSync({ type: 'status', status: 'account' });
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
