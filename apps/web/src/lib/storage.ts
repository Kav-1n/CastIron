/**
 * Safe, typed device-local `localStorage` helpers (never synced across devices).
 * Every device-local key is enumerated in `DEVICE_KEYS` so a typo fails typecheck.
 */

export const DEVICE_KEYS = [
  'castiron.today.cards',
  'castiron.shortcuts.enabled',
  'castiron.toast.persist',
  'castiron.lowIntake.snoozedUntil',
  'castiron.targetsSetup.dismissed',
  'castiron.install.dismissedUntil',
  'castiron.askAi.noticeSeen',
  'castiron.kitCheck.snoozedUntil',
  'castiron.theme',
] as const;

export type DeviceKey = (typeof DEVICE_KEYS)[number];

type KeyListener = () => void;

const listenersByKey = new Map<DeviceKey, Set<KeyListener>>();
let windowStorageBound = false;

function isDeviceKey(value: string | null): value is DeviceKey {
  if (value === null) return false;
  return (DEVICE_KEYS as readonly string[]).includes(value);
}

function notifyKey(key: DeviceKey): void {
  const listeners = listenersByKey.get(key);
  if (!listeners) return;
  for (const listener of listeners) listener();
}

function ensureWindowStorageListener(): void {
  if (windowStorageBound || typeof window === 'undefined') return;
  windowStorageBound = true;
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === null) {
      for (const key of listenersByKey.keys()) notifyKey(key);
      return;
    }
    if (isDeviceKey(event.key)) {
      notifyKey(event.key);
    }
  });
}

/** Reads a raw string value from `localStorage`. Returns `null` if absent or unavailable. */
export function readStorage(key: DeviceKey): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Writes a raw string value to `localStorage` and notifies in-tab subscribers. */
export function writeStorage(key: DeviceKey, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    notifyKey(key);
    return true;
  } catch {
    return false;
  }
}

/** Removes a key from `localStorage` and notifies in-tab subscribers. */
export function removeStorage(key: DeviceKey): boolean {
  try {
    window.localStorage.removeItem(key);
    notifyKey(key);
    return true;
  } catch {
    return false;
  }
}

/** Reads a boolean stored as `'true' | 'false'`, falling back when absent or invalid. */
export function readBooleanStorage(key: DeviceKey, fallback: boolean): boolean {
  const raw = readStorage(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return fallback;
}

/** Writes a boolean as `'true' | 'false'`. */
export function writeBooleanStorage(key: DeviceKey, value: boolean): boolean {
  return writeStorage(key, value ? 'true' : 'false');
}

/** Reads and JSON-parses a stored value, returning `fallback` on absence or malformed JSON. */
export function readJsonStorage<T>(key: DeviceKey, fallback: T): T {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** JSON-serializes and writes a value to `localStorage`. */
export function writeJsonStorage(key: DeviceKey, value: unknown): boolean {
  try {
    return writeStorage(key, JSON.stringify(value));
  } catch {
    return false;
  }
}

/** Subscribes to changes for a device key (both same-tab writes and cross-tab `storage` events). */
export function subscribeDeviceKey(key: DeviceKey, listener: KeyListener): () => void {
  ensureWindowStorageListener();
  let set = listenersByKey.get(key);
  if (!set) {
    set = new Set();
    listenersByKey.set(key, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) {
      listenersByKey.delete(key);
    }
  };
}

// --- Per-tab session data ---------------------------------------------------------------------------------------

/**
 * Every `castiron.*` key the app keeps in `sessionStorage` (per tab, gone when the tab closes). Removing this
 * device's data removes them too ({@link removeDeviceSessionData}).
 */
export const SESSION_KEYS = [
  // The tab's navigation stack (`app/navStack.ts`): page titles, focus marks, scroll positions and page state.
  'castiron.navStack.v1',
] as const;

export type SessionKey = (typeof SESSION_KEYS)[number];

const sessionWipeListeners = new Set<() => void>();

/**
 * Runs `listener` when this device's data is removed, so a module that keeps a {@link SessionKey} in memory (and
 * would write it back) drops that copy too. `app/` registers here because `features/` may not import from `app/`.
 */
export function onDeviceSessionDataRemoved(listener: () => void): () => void {
  sessionWipeListeners.add(listener);
  return () => {
    sessionWipeListeners.delete(listener);
  };
}

/**
 * Removes every {@link SESSION_KEYS} entry from this tab's `sessionStorage` and tells the in-memory owners, as part
 * of "Sign out, remove data" and "Delete account" without a local copy.
 */
export function removeDeviceSessionData(): void {
  for (const listener of sessionWipeListeners) listener();
  for (const key of SESSION_KEYS) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Blocked storage: nothing was kept there.
    }
  }
}
