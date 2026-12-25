/**
 * The small state that the entry code (`start.ts`, `status.ts`) and the lazily loaded lifecycle, engine and
 * transport share. It is one module on purpose: the bundler gives every module shared between the initial route
 * and a lazy chunk a chunk of its own, so keeping this state together costs the initial route one small request and
 * not three. It imports nothing (no React, no schemas), so the lazy chunks don't pull anything else into the
 * initial route. It holds:
 *
 * - the client version sent in `X-Castiron-Client` and stored on `foreign` rows: the `appVersion` that `boot()`
 *   receives, handed over by the boot sync step (`startSync(appVersion)` in `start.ts`);
 * - the boot step's own state (the version it ran with and its listeners), which the lifecycle reads and releases,
 *   so the lifecycle doesn't import `start.ts`;
 * - the sync status store (ARCH §7.6). `status.ts` adds the `useSyncStatus` hook and is what the shell and More
 *   import; the cross-tab part (`statusShare.ts`: persist, publish and re-read) loads with the lifecycle.
 */
import type { SyncAttentionCode } from './attention.ts';

export type { SyncAttentionCode };

let configuredVersion: string | null = null;
let versionWaiters: ((version: string) => void)[] = [];
let bootVersion: string | null = null;
let bootListeners: (() => void) | null = null;

/** How long a request made before the boot sync step waits for the version before it fails as `invalid`. */
export const CLIENT_VERSION_WAIT_MS = 15_000;

/** Sets the version every transport sends (the boot sync step). Wakes requests waiting for it. */
export function setClientVersion(version: string): void {
  configuredVersion = version;
  const waiters = versionWaiters;
  versionWaiters = [];
  for (const wake of waiters) wake(version);
}

/** The configured client version, or null before the boot sync step. */
export function getClientVersion(): string | null {
  return configuredVersion;
}

/** Resolves with the version once it is configured, or null after {@link CLIENT_VERSION_WAIT_MS}. */
export function awaitClientVersion(): Promise<string | null> {
  if (configuredVersion !== null) return Promise.resolve(configuredVersion);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      versionWaiters = versionWaiters.filter((waiter) => waiter !== wake);
      resolve(null);
    }, CLIENT_VERSION_WAIT_MS);
    const wake = (version: string): void => {
      clearTimeout(timer);
      resolve(version);
    };
    versionWaiters.push(wake);
  });
}

/** The boot sync step ran with `version`: sets the client version and remembers the boot. */
export function noteBoot(version: string): void {
  setClientVersion(version);
  bootVersion = version;
}

/** The app version the boot step ran with, or null before it ran. */
export function bootedVersion(): string | null {
  return bootVersion;
}

/** Keeps the boot step's unsubscribe function until {@link releaseBootListeners}. */
export function holdBootListeners(release: () => void): void {
  bootListeners = release;
}

/** Whether the boot step is listening for an account. */
export function hasBootListeners(): boolean {
  return bootListeners !== null;
}

/** Drops the boot listeners. The lifecycle calls it when it subscribes itself, and when sync stops for good. */
export function releaseBootListeners(): void {
  const release = bootListeners;
  bootListeners = null;
  release?.();
}

/** The first wait before a lazy sync chunk that failed to download is loaded again. It doubles up to the max. */
export const LOAD_RETRY_BASE_MS = 2_000;
export const LOAD_RETRY_MAX_MS = 60_000;

/**
 * Calls `retry` once: after the `attempt`-th (0-based) retry delay, or at the next `online` event, whichever comes
 * first. Without it, a lazy `import()` that fails (the connection dropped while the chunk downloaded) leaves sync
 * stopped until the page reloads. Returns a function that cancels the retry.
 */
export function retryLoadLater(attempt: number, retry: () => void): () => void {
  const delay = Math.min(LOAD_RETRY_BASE_MS * 2 ** Math.min(attempt, 10), LOAD_RETRY_MAX_MS);
  const target = typeof window === 'undefined' ? null : window;
  let pending = true;
  const cancel = (): void => {
    pending = false;
    clearTimeout(timer);
    target?.removeEventListener('online', fire);
  };
  const fire = (): void => {
    if (!pending) return;
    cancel();
    retry();
  };
  const timer = setTimeout(fire, delay);
  target?.addEventListener('online', fire);
  return cancel;
}

/**
 * Loads a lazy sync chunk so that a connection drop costs one retry and not a reload: WebKit keeps a failed *static*
 * dependency for the life of the page, but not a failed `modulepreload` link or `import()`. So all `files` (the chunk
 * and what it imports) are preloaded at once, nothing is imported unless all arrived, and each gets its own
 * `import()`, leaves first. The build fills in `files` (vite.config.ts `syncChunkDeps`): levels separated by `,`, the
 * files of a level by a space. Dev and unit tests keep the placeholder, which loads nothing first.
 */
export async function importDepsFirst<T>(files: string, load: () => Promise<T>): Promise<T> {
  if (files.startsWith('/')) {
    const levels = files.split(',').map((level) => level.split(' '));
    await Promise.all(levels.flat().map(preload));
    for (const level of levels) {
      await Promise.all(level.map((url) => import(/* @vite-ignore */ url)));
    }
  }
  return load();
}

/** Fetches a module into the module map without running it. */
function preload(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = href;
    link.onload = () => {
      link.remove();
      resolve();
    };
    link.onerror = () => {
      link.remove();
      reject(new TypeError('Module preload failed.'));
    };
    document.head.append(link);
  });
}

/** Test seam: drops the boot listeners and forgets the boot. */
export function resetBootForTests(): void {
  releaseBootListeners();
  bootVersion = null;
}

/** Test seam: forgets the configured version (and drops waiters). */
export function resetClientVersionForTests(): void {
  configuredVersion = null;
  versionWaiters = [];
}

// --- Sync status store (ARCH §7.6). Defaults to `localOnly` until an account is signed in. ---

export const SYNC_STATES = [
  'localOnly',
  'signedOut',
  'syncing',
  'upToDate',
  'offline',
  'retrying',
  'needsAttention',
  'updateRequired',
] as const;

export type SyncState = (typeof SYNC_STATES)[number];

export interface SyncStatus {
  readonly state: SyncState;
  readonly pending: number;
  readonly lastSyncAt: number | null;
  readonly message: string | null;
  readonly attentionCode?: SyncAttentionCode | null;
}

export const DEFAULT_SYNC_STATUS: SyncStatus = {
  state: 'localOnly',
  pending: 0,
  lastSyncAt: null,
  message: null,
};

/** The `castiron-sync` status code a tab posts right before it deletes the database. */
export const DELETING_STATUS = 'deleting';

let currentStatus: SyncStatus = DEFAULT_SYNC_STATUS;
const statusListeners = new Set<() => void>();

export function getSyncStatus(): SyncStatus {
  return currentStatus;
}

export function setSyncStatus(next: SyncStatus): void {
  if (
    currentStatus.state === next.state &&
    currentStatus.pending === next.pending &&
    currentStatus.lastSyncAt === next.lastSyncAt &&
    currentStatus.message === next.message &&
    (currentStatus.attentionCode ?? null) === (next.attentionCode ?? null)
  ) {
    return;
  }
  currentStatus = next;
  for (const listener of statusListeners) listener();
}

export function subscribeSyncStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

/** Test helper: restores the default `localOnly` status and notifies listeners. */
export function resetSyncStatusForTests(): void {
  currentStatus = DEFAULT_SYNC_STATUS;
  for (const listener of statusListeners) listener();
}
