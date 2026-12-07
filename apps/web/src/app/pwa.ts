import { Workbox } from 'workbox-window';
import {
  getUpdateWaiting,
  resetUpdateWaitingForTests,
  setUpdateWaiting,
  subscribeUpdateWaiting,
  useUpdateWaiting,
} from '@/lib/updateStatus';

/**
 * Service worker registration with prompt-mode updates (ADR-0001 §5).
 *
 * A new service worker installs in the background and then waits. We never reload on our own:
 * `lib/updateStatus.ts` is the single source of truth for the waiting flag so `useUpdateAvailable()`
 * (Shell's "Update ready" toast) and `useUpdateWaiting()` (feature components) always agree.
 * `applyUpdate()` activates the waiting worker and reloads once it takes control. Without a tap, the
 * update is applied on the next launch. Never call `applyUpdate()` during an active workout.
 */

let applying = false;
let workbox: Workbox | undefined;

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

/** Registers `/sw.js`. Returns undefined where service workers are unsupported. */
export function registerServiceWorker(): Workbox | undefined {
  if (!('serviceWorker' in navigator)) return undefined;
  const wb = new Workbox('/sw.js');
  workbox = wb;
  wb.addEventListener('waiting', () => {
    setUpdateWaiting(true);
  });
  wb.addEventListener('controlling', () => {
    // Reload only for an update the user asked for, never because another tab applied one.
    if (applying) location.reload();
  });
  wb.register().catch((error: unknown) => {
    console.warn('service worker registration failed', error);
  });
  return wb;
}

/** Activates the waiting service worker; the page reloads when it takes control. */
export function applyUpdate(): void {
  if (!workbox || !getUpdateWaiting()) return;
  applying = true;
  workbox.messageSkipWaiting();
}

/** Test hook: resets module state and the underlying update-waiting store. */
export function resetUpdateStateForTests(): void {
  applying = false;
  workbox = undefined;
  resetUpdateWaitingForTests();
}
