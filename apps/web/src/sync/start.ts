/**
 * The boot sync step (§3.2). Today imports `@/sync`, so this module is in the entry chunk and stays small: it sets the
 * client version and reads the `identity` row itself. With no row (a local-only device) it only listens. The first
 * `castiron-sync` status notice (an account created or signed in, in this tab or another) or `versionchange` loads
 * `lifecycle.ts` and hands the tab over to it. With a row it hands over at once. From then on the lifecycle owns the
 * subscriptions and decides when the engine runs (ARCHITECTURE §7).
 */
import { getDb, onDbEvent } from '../db/open.ts';
import { subscribeSync } from '../lib/broadcast.ts';
import { errorCode, log } from '../lib/log.ts';
import {
  DELETING_STATUS,
  hasBootListeners,
  holdBootListeners,
  importDepsFirst,
  noteBoot,
  releaseBootListeners,
  resetBootForTests,
  retryLoadLater,
} from './shared.ts';

type LifecycleModule = typeof import('./lifecycle.ts');

/**
 * `STATE.identity` in `state.ts`, repeated so a local-only visit doesn't load that module (or the schema code it
 * imports). `start.test.ts` checks they match.
 */
export const IDENTITY_KEY = 'identity';

const loadLifecycle = (): Promise<LifecycleModule> =>
  importDepsFirst('__SYNC_DEPS_lifecycle__', () => import('./lifecycle.ts'));

let load = loadLifecycle;
/** Consecutive failed loads of the lifecycle chunk, and the pending retry after one. */
let loadFailures = 0;
let cancelLoadRetry: (() => void) | null = null;

/**
 * Starts the lifecycle (`closing`: the database is going away, so stop it for good instead). Never rejects. A chunk
 * that fails to download is loaded again later (`retryLoadLater`), so a dropped connection during boot doesn't leave
 * sync stopped until a reload.
 */
async function handOver(appVersion: string, closing: boolean): Promise<void> {
  releaseBootListeners();
  cancelLoadRetry?.();
  cancelLoadRetry = null;
  let lifecycle: LifecycleModule;
  try {
    lifecycle = await load();
  } catch (err) {
    log('error', 'sync', 'lifecycle.loadFailed', { error: errorCode(err) });
    cancelLoadRetry = retryLoadLater(loadFailures, () => {
      cancelLoadRetry = null;
      void handOver(appVersion, closing);
    });
    loadFailures += 1;
    return;
  }
  loadFailures = 0;
  try {
    await (closing ? lifecycle.closeSync() : lifecycle.startSync(appVersion));
  } catch (err) {
    log('error', 'sync', 'lifecycle.startFailed', { error: errorCode(err) });
  }
}

/**
 * The boot step: takes the running app version (sent in `X-Castiron-Client` and stored on `foreign` rows). Resolves
 * once the lifecycle has started (signed in: the engine's lock is requested), or once this tab listens for an
 * account. Never rejects.
 */
export async function startSync(appVersion: string): Promise<void> {
  noteBoot(appVersion);
  // A failed read hands over too: the lifecycle reads again and logs what went wrong.
  const known = await getDb()
    .syncState.get(IDENTITY_KEY)
    .then(
      (row) => row !== undefined,
      () => true,
    );
  if (known) {
    await handOver(appVersion, false);
    return;
  }
  if (hasBootListeners()) return;
  const unsubscribeSync = subscribeSync((message) => {
    if (message.type === 'status') void handOver(appVersion, message.status === DELETING_STATUS);
  });
  const unsubscribeDb = onDbEvent((event) => {
    if (event.type === 'versionchange') void handOver(appVersion, true);
  });
  holdBootListeners(() => {
    unsubscribeSync();
    unsubscribeDb();
  });
}

/** Test seam: replaces the lifecycle loader (`null` restores it) and forgets the boot. */
export function setStartForTests(next: (() => Promise<LifecycleModule>) | null): void {
  resetBootForTests();
  cancelLoadRetry?.();
  cancelLoadRetry = null;
  loadFailures = 0;
  load = next ?? loadLifecycle;
}
