/**
 * Safe, typed device-local `localStorage` helpers (never synced across devices).
 * Every device-local key is enumerated in `DEVICE_KEYS` so a typo fails typecheck.
 */
import { postDevice, subscribeDevice } from './broadcast';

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
  // The device's data epoch: a random value made at boot or on navigation after a local wipe and removed with this device's data. A tab keeps its session
  // data only while it was written under the current value ({@link checkSessionEpoch}). Holds nothing about the user.
  'castiron.dataEpoch',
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
  // The onboarding answers so far (`features/onboarding/draft.ts`): profile, goal and units; seeded from the database
  // on "Run setup again".
  'castiron.onboarding.draft',
  // A sign-out the user chose in this tab (`features/account/signOutIntent.ts`): `'1'` only.
  'castiron.signOutIntent',
  // The data epoch this tab's session data was written under ({@link checkSessionEpoch}).
  'castiron.dataEpoch.tab',
] as const;

export type SessionKey = (typeof SESSION_KEYS)[number];

const DATA_EPOCH_KEY: DeviceKey = 'castiron.dataEpoch';
const TAB_EPOCH_KEY: SessionKey = 'castiron.dataEpoch.tab';

// Only the document that actually wiped may resume persistence without reloading.
// No durable exception to the epoch check can survive a missed second wipe.
let localWipe: 'removing' | 'ready' | null = null;

const sessionWipeListeners = new Set<() => void>();
let unsubscribeSessionWipe: (() => void) | null = null;

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `t${crypto.randomUUID().replaceAll('-', '')}`;
  }
  return `t${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

/** Per-tab token sent with `sessionWipe` so this tab's own subscriber ignores its echo. */
const SESSION_WIPE_SOURCE = createTabId();

function readSession(key: SessionKey): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Runs registered owners and removes `SESSION_KEYS` in this tab only (never re-broadcasts). */
function clearLocalDeviceSessionData(): void {
  localWipe = null;
  for (const listener of sessionWipeListeners) listener();
  for (const key of SESSION_KEYS) {
    try {
      window.sessionStorage.removeItem(key);
    } catch {
      // Blocked storage: nothing was kept there.
    }
  }
}

function ensureSessionWipeSubscription(): void {
  if (unsubscribeSessionWipe !== null || typeof window === 'undefined') return;
  unsubscribeSessionWipe = subscribeDevice((message) => {
    if (message.source === SESSION_WIPE_SOURCE) return;
    clearLocalDeviceSessionData();
  });
}

/**
 * Runs `listener` when this device's data is removed (in this tab or another open tab of the app), so a module that
 * keeps a {@link SessionKey} in memory (and would write it back) drops that copy too. `app/` registers here because
 * `features/` may not import from `app/`.
 */
export function onDeviceSessionDataRemoved(listener: () => void): () => void {
  ensureSessionWipeSubscription();
  sessionWipeListeners.add(listener);
  return () => {
    sessionWipeListeners.delete(listener);
    if (sessionWipeListeners.size === 0 && unsubscribeSessionWipe !== null) {
      unsubscribeSessionWipe();
      unsubscribeSessionWipe = null;
    }
  };
}

/**
 * Removes every {@link SESSION_KEYS} entry from this tab's `sessionStorage`, tells the in-memory owners, and notifies
 * other open tabs on `castiron-device`, as part of "Sign out, remove data" and "Delete account" without a local copy.
 */
export function removeDeviceSessionData(): void {
  clearLocalDeviceSessionData();
  localWipe = 'removing';
  postDevice({ type: 'sessionWipe', source: SESSION_WIPE_SOURCE });
}

/** The account flow renders its destination only after device and cache cleanup finish. */
export function accountRenderedAfterWipe(): void {
  if (localWipe === 'removing') localWipe = 'ready';
}

/** First navigation away from the signed-out account. Forget the sign-out pages before saving new data. */
export function resumeAfterLocalWipe(): void {
  if (localWipe !== 'ready') return;
  clearLocalDeviceSessionData();
  try {
    // A failed read is not evidence that the device needs a new epoch.
    adoptEpoch(window.localStorage.getItem(DATA_EPOCH_KEY), true);
  } catch {
    // Leave the tab unmarked, so a reload or restore drops the session.
  }
  documentEpoch = readSession(TAB_EPOCH_KEY);
}

/**
 * Drops this tab's session data when it may predate a removal of this device's data, for the tabs the live
 * `sessionWipe` message cannot reach: a tab restored from the back/forward cache, a discarded tab that reloads, and a
 * tab that left the app and comes back with Back.
 *
 * Every removal deletes `castiron.dataEpoch` from `localStorage` (it is a {@link DEVICE_KEYS} entry) and every tab
 * records the value its session data was written under in `castiron.dataEpoch.tab`. Session data is kept only when
 * both are present and equal; otherwise this runs the in-memory owners and removes {@link SESSION_KEYS}. That also
 * drops, once, session data written by a build without the epoch and data a receiving tab wrote after a removal but before its
 * next load (such a tab shows the reload banner). Synchronous, so it runs before the first render and the stack or
 * the onboarding draft is never read from stale data.
 *
 * @param create At a page load (`true`) a missing epoch is created; a back/forward cache restore (`false`) only
 *   adopts an existing one, so an idle wiping tab leaves `localStorage` empty (SEC-15).
 * @returns Whether the session data was dropped.
 */
export function checkSessionEpoch(create: boolean, documentEpoch?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  const device = readStorage(DATA_EPOCH_KEY);
  if (device !== null && readSession(TAB_EPOCH_KEY) === device) {
    if (documentEpoch === undefined || documentEpoch === device) return false;
    // A newer document already cleared storage. Reset only the stale owners, keeping any new draft.
    localWipe = null;
    for (const listener of sessionWipeListeners) listener();
    return true;
  }
  clearLocalDeviceSessionData();
  adoptEpoch(device, create);
  return true;
}

function adoptEpoch(device: string | null, create: boolean): void {
  if (device === null && create) {
    const made = createTabId();
    if (writeStorage(DATA_EPOCH_KEY, made)) device = made;
  }
  if (device !== null) {
    try {
      window.sessionStorage.setItem(TAB_EPOCH_KEY, device);
    } catch {
      // Blocked storage: no session data is kept either.
    }
  }
}

// sessionStorage is shared with newer documents in the same tab. A cached document can still
// hold pre-wipe data even when a newer document has already updated both storage markers.
let documentEpoch: string | null | undefined;

/**
 * Runs {@link checkSessionEpoch} for this page load and again whenever the page is restored from the back/forward
 * cache. Called once, by the app's browser router (`app/navStack.ts` `attachNavStack`), before the stack is read.
 */
export function startSessionEpochGuard(
  commit: (work: () => void) => void = (work) => {
    work();
  },
): void {
  if (typeof window === 'undefined') return;
  checkSessionEpoch(true);
  const started = documentEpoch !== undefined;
  documentEpoch = readSession(TAB_EPOCH_KEY);
  if (started) return;
  // Keep the cached document hidden until the browser router has committed all owner resets.
  let opacity: string | undefined;
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) return;
    opacity = document.documentElement.style.opacity;
    document.documentElement.style.opacity = '0';
  });
  window.addEventListener('pageshow', (event: PageTransitionEvent) => {
    if (!event.persisted) return;
    try {
      commit(() => {
        checkSessionEpoch(false, documentEpoch);
        documentEpoch = readSession(TAB_EPOCH_KEY);
      });
    } finally {
      if (opacity !== undefined) {
        document.documentElement.style.opacity = opacity;
        opacity = undefined;
      }
    }
  });
}
