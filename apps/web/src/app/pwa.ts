import { useSyncExternalStore } from 'react';
import { Workbox } from 'workbox-window';

/**
 * Service worker registration with prompt-mode updates (ADR-0001 §5).
 *
 * A new service worker installs in the background and then waits. We never reload on our own: the page
 * exposes `useUpdateAvailable()` so a later UI task can show an "Update ready" toast, and `applyUpdate()`
 * activates the waiting worker and reloads once it takes control. Without a tap, the update is applied on
 * the next launch. Never call `applyUpdate()` during an active workout.
 */

let updateAvailable = false;
let applying = false;
let workbox: Workbox | undefined;
const listeners = new Set<() => void>();

function setUpdateAvailable(value: boolean): void {
  if (updateAvailable === value) return;
  updateAvailable = value;
  for (const listener of listeners) listener();
}

export function subscribeToUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getUpdateAvailable(): boolean {
  return updateAvailable;
}

/** True once a new service worker has installed and is waiting to take over. */
export function useUpdateAvailable(): boolean {
  return useSyncExternalStore(subscribeToUpdate, getUpdateAvailable, () => false);
}

/** Registers `/sw.js`. Returns undefined where service workers are unsupported. */
export function registerServiceWorker(): Workbox | undefined {
  if (!('serviceWorker' in navigator)) return undefined;
  const wb = new Workbox('/sw.js');
  workbox = wb;
  wb.addEventListener('waiting', () => {
    setUpdateAvailable(true);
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
  if (!workbox || !updateAvailable) return;
  applying = true;
  workbox.messageSkipWaiting();
}

/** Test hook: resets module state. */
export function resetUpdateStateForTests(): void {
  updateAvailable = false;
  applying = false;
  workbox = undefined;
  listeners.clear();
}
