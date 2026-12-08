import { Workbox } from 'workbox-window';
import { errorCode, log } from '@/lib/log';
import {
  getUpdateWaiting,
  registerUpdateChecker,
  resetUpdateWaitingForTests,
  setUpdateWaiting,
  subscribeUpdateWaiting,
  useUpdateWaiting,
  type UpdateCheckOutcome,
} from '@/lib/updateStatus';

/**
 * Service worker registration with prompt-mode updates (ADR-0001 §5).
 *
 * A new service worker installs in the background and then waits. We never reload on our own:
 * `lib/updateStatus.ts` is the single source of truth for the waiting flag so `useUpdateAvailable()`
 * (Shell's "Update ready" toast) and `useUpdateWaiting()` (feature components) always agree.
 * `applyUpdate()` activates the waiting worker and reloads once it takes control. Without a tap, the
 * update is applied on the next launch. While any registered deferral probe is active or pending
 * (for example during an active workout), `applyUpdate()` is a no-op.
 */

export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1_000;

export type { UpdateCheckOutcome };

let applying = false;
let updateDeferred = false;
let workbox: Workbox | undefined;
let registration: ServiceWorkerRegistration | undefined;
let lastUpdateCheckAt: number | null = null;
let removeVisibilityListener: (() => void) | null = null;
let awaitingOnline = false;

export function subscribeToUpdate(listener: () => void): () => void {
  return subscribeUpdateWaiting(listener);
}

export function getUpdateAvailable(): boolean {
  return getUpdateWaiting();
}

/** True once a new service worker has installed and is waiting to take over. */
export function useUpdateAvailable(): boolean {
  return useUpdateWaiting();
}

/** Called by `Shell` while any update-deferral probe or pending loader suppresses restarts. */
export function setUpdateDeferred(deferred: boolean): void {
  updateDeferred = deferred;
}

export function isUpdateDeferred(): boolean {
  return updateDeferred;
}

async function resolveRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (registration) return registration;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    const found = await navigator.serviceWorker.getRegistration();
    if (found) registration = found;
    return found;
  } catch {
    return undefined;
  }
}

/**
 * Checks for a newer service worker (`registration.update()`).
 * Automatic background checks (on startup and `visibilitychange` -> `visible`) run at most hourly;
 * manual Diagnostics checks pass `{ force: true }` to check immediately.
 * While `navigator.onLine` is false no check runs, forced or not (`'offline'`): `/sw.js` could not be
 * fetched and the browser would log the failed request as a console error. A skipped automatic
 * check runs once when the browser comes back online; a skipped forced check does not.
 */
export async function checkForUpdate(options?: {
  readonly force?: boolean;
}): Promise<UpdateCheckOutcome> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  if (!navigator.onLine) {
    if (!options?.force && !awaitingOnline) {
      awaitingOnline = true;
      window.addEventListener(
        'online',
        () => {
          awaitingOnline = false;
          void checkForUpdate();
        },
        { once: true },
      );
    }
    return 'offline';
  }
  const now = Date.now();
  if (
    !options?.force &&
    lastUpdateCheckAt !== null &&
    now - lastUpdateCheckAt < UPDATE_CHECK_INTERVAL_MS
  ) {
    return 'throttled';
  }
  const reg = await resolveRegistration();
  if (!reg) return 'unsupported';

  lastUpdateCheckAt = now;
  try {
    await reg.update();
    if (reg.waiting) {
      setUpdateWaiting(true);
    }
    return getUpdateWaiting() ? 'waiting' : 'upToDate';
  } catch (err) {
    log('warn', 'pwa', 'update.checkFailed', { error: errorCode(err) });
    return 'failed';
  }
}

function bindVisibilityUpdateCheck(): void {
  if (removeVisibilityListener || typeof document === 'undefined') return;
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  removeVisibilityListener = () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
  };
}

/** Registers `/sw.js`. Returns undefined where service workers are unsupported. */
export function registerServiceWorker(): Workbox | undefined {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  const wb = new Workbox('/sw.js');
  workbox = wb;
  registerUpdateChecker(checkForUpdate);
  wb.addEventListener('waiting', () => {
    setUpdateWaiting(true);
  });
  wb.addEventListener('controlling', () => {
    // Reload only for an update the user asked for, never because another tab applied one.
    if (applying) location.reload();
  });
  bindVisibilityUpdateCheck();
  // A page without a controller is on its first install: `/sw.js` was just fetched, so no startup check.
  const controlled = navigator.serviceWorker.controller !== null;
  wb.register()
    .then((reg) => {
      if (reg) {
        registration = reg;
        if (reg.waiting) setUpdateWaiting(true);
        if (controlled) void checkForUpdate();
      }
    })
    .catch((error: unknown) => {
      log('warn', 'pwa', 'register.failed', { error: errorCode(error) });
    });
  return wb;
}

/** Activates the waiting service worker; the page reloads when it takes control. */
export function applyUpdate(): void {
  if (!workbox || !getUpdateWaiting() || updateDeferred) return;
  applying = true;
  workbox.messageSkipWaiting();
}

/** Test hook: injects a registration stub without spinning up `workbox-window`. */
export function setServiceWorkerRegistrationForTests(
  reg: ServiceWorkerRegistration | undefined,
  wb?: Workbox,
): void {
  registration = reg;
  if (wb !== undefined) workbox = wb;
  if (reg) bindVisibilityUpdateCheck();
}

/** Test hook: resets module state and the underlying update-waiting store. */
export function resetUpdateStateForTests(): void {
  applying = false;
  updateDeferred = false;
  workbox = undefined;
  registration = undefined;
  lastUpdateCheckAt = null;
  if (removeVisibilityListener) {
    removeVisibilityListener();
    removeVisibilityListener = null;
  }
  awaitingOnline = false;
  resetUpdateWaitingForTests();
}
