/**
 * Reactive account identity queries, timestamp formatting (`content.md` §2.2), and full-device
 * cleanup helpers (`screens/account-settings-data.md` §3.8 & §3.9).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb, getSettings, onDbEvent, type SettingsValue, type SyncIdentity } from '@/db';
import { DEVICE_KEYS, removeDeviceSessionData, removeStorage } from '@/lib/storage';

let databaseRemovedInTab = false;

onDbEvent((event) => {
  if (event.type === 'ready') {
    databaseRemovedInTab = false;
  }
});

/**
 * Marks that `signOut({ removeData: true })` or `deleteAccount(..., { keepLocalCopy: false })`
 * has deleted IndexedDB in this tab so subsequent `/account` renders do not auto-reopen Dexie
 * and recreate an empty database before the next app boot (`B8.md` deliverable 6 & test spec).
 */
export function markDatabaseRemoved(): void {
  databaseRemovedInTab = true;
}

export function isDatabaseRemovedInTab(): boolean {
  return databaseRemovedInTab;
}

export function resetDatabaseRemovedForTests(): void {
  databaseRemovedInTab = false;
}

function parseStoredIdentity(raw: unknown): SyncIdentity | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const { userId, username, dekGen, deviceName, signedIn } = obj;
  if (
    typeof userId !== 'string' ||
    typeof username !== 'string' ||
    typeof dekGen !== 'number' ||
    !Number.isSafeInteger(dekGen) ||
    dekGen < 1 ||
    typeof deviceName !== 'string' ||
    typeof signedIn !== 'boolean'
  ) {
    return null;
  }
  return { userId, username, dekGen, deviceName, signedIn };
}

export async function readAccountIdentitySnapshot(): Promise<SyncIdentity | null> {
  if (databaseRemovedInTab) return null;
  try {
    const row = await getDb().syncState.get('identity');
    return parseStoredIdentity(row?.value);
  } catch {
    return null;
  }
}

/**
 * Live `SyncIdentity` from `syncState.identity`: `undefined` while the initial IndexedDB read is
 * resolving, `null` when no account has been linked on this device, or the `SyncIdentity` object.
 */
export function useAccountIdentity(): SyncIdentity | null | undefined {
  return useLiveQuery(
    async () => readAccountIdentitySnapshot(),
    [databaseRemovedInTab],
    databaseRemovedInTab ? null : undefined,
  );
}

/**
 * The stored settings, `undefined` until read. Not `useSettings()`: it starts from the boot snapshot, which can be
 * older than the row (a kit verified or a first sync since the boot), and what is drawn from it then changes.
 */
export function useStoredSettings(): SettingsValue | undefined {
  // A removed database is not opened again.
  return useLiveQuery(() => (databaseRemovedInTab ? undefined : getSettings()), []);
}

/**
 * Formats `lastSyncAt` per `content.md` §2.2:
 * `"Synced just now"` (< 1 min), `"Synced 4m ago"` (< 60 min), `"Synced at 14:20"` (today),
 * `"Synced Dec 5"` (older), or `"Waiting for first sync"` when `null`.
 */
export function formatLastSynced(lastSyncAt: number | null, nowMs: number = Date.now()): string {
  if (lastSyncAt === null || !Number.isFinite(lastSyncAt)) {
    return 'Waiting for first sync';
  }
  const diffMs = Math.max(0, nowMs - lastSyncAt);
  if (diffMs < 60_000) return 'Synced just now';
  if (diffMs < 3_600_000) {
    const mins = Math.max(1, Math.floor(diffMs / 60_000));
    return `Synced ${String(mins)}m ago`;
  }
  const syncedDate = new Date(lastSyncAt);
  const nowDate = new Date(nowMs);
  const sameLocalDay =
    syncedDate.getFullYear() === nowDate.getFullYear() &&
    syncedDate.getMonth() === nowDate.getMonth() &&
    syncedDate.getDate() === nowDate.getDate();
  if (sameLocalDay) {
    const timeStr = new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    }).format(syncedDate);
    return `Synced at ${timeStr}`;
  }
  const dateStr = new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(syncedDate);
  return `Synced ${dateStr}`;
}

/**
 * Clears all registered device-local `castiron.*` keys, this tab's navigation stack and runtime non-precache service
 * worker caches after B4b's `signOut({ removeData: true })` or `deleteAccount(..., { keepLocalCopy: false })`
 * has deleted IndexedDB (`screens/account-settings-data.md` §3.9).
 */
export async function clearDeviceAfterWipe(): Promise<void> {
  markDatabaseRemoved();
  for (const key of DEVICE_KEYS) {
    removeStorage(key);
  }
  // This tab's sessionStorage keys and their in-memory owners: the navigation stack holds page titles, button names and
  // page state, and would write them again on the next navigation or on pagehide.
  removeDeviceSessionData();
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys();
      for (const name of names) {
        if (name.startsWith('workbox-precache-')) continue;
        await window.caches.delete(name);
      }
    } catch {
      // Ignore cache cleanup errors after DB wipe.
    }
  }
}
