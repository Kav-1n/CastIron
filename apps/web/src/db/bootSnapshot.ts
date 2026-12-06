/**
 * The boot snapshot (B4a deliverable 11, S1): a synchronous, boot-time copy of what the first render needs before
 * any live query resolves. U1's `initialRouteRedirect` reads it synchronously (B7a's first-run rule).
 *
 * It is filled once by `boot()` and not kept live: read `useSettings()` for live values.
 */
import { SINGLETON_IDS, type TableName } from '@castiron/core/schema';
import { defaultSettings, settingsFrom, type SettingsValue } from './read/settings.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from './schema.ts';

export interface BootSnapshot {
  /** The settings row with defaults applied (what `useSettings()` returned at boot). */
  readonly settings: SettingsValue;
  /**
   * True when any synced store other than `settings` holds a row. Tombstones count: they mean the device was used.
   * `settings` is excluded because onboarding writes units there before it finishes.
   */
  readonly hasSyncedRecords: boolean;
}

/** The synced stores {@link BootSnapshot.hasSyncedRecords} looks at. */
export const BOOT_SNAPSHOT_TABLES: readonly TableName[] = SYNCED_TABLES.filter(
  (t) => t !== 'settings',
);

let snapshot: BootSnapshot | null = null;

/**
 * Reads the snapshot in one read transaction: the settings row, then one keyed `limit(1)` read per other synced
 * store, stopping at the first store with a row. Stores and returns it.
 */
export async function fillBootSnapshot(db: CastironDb): Promise<BootSnapshot> {
  const next = await db.transaction('r', [...SYNCED_TABLES], async () => {
    const settings = settingsFrom(await db.settings.get(SINGLETON_IDS.settings));
    let hasSyncedRecords = false;
    for (const table of BOOT_SNAPSHOT_TABLES) {
      const keys = await syncedTable(db, table).toCollection().limit(1).primaryKeys();
      if (keys.length > 0) {
        hasSyncedRecords = true;
        break;
      }
    }
    return { settings, hasSyncedRecords };
  });
  snapshot = next;
  return next;
}

/**
 * The boot snapshot. Synchronous. Before `boot()` filled it (tests, or a render outside the app), it returns the
 * defaults and `hasSyncedRecords: false`.
 */
export function getBootSnapshot(): BootSnapshot {
  return snapshot ?? { settings: defaultSettings(), hasSyncedRecords: false };
}

/** Forgets the snapshot (tests, and after the database is deleted). */
export function resetBootSnapshot(): void {
  snapshot = null;
}
