/**
 * The boot snapshot (B4a deliverable 11, S1): a synchronous, boot-time copy of what the first render needs before
 * any live query resolves. U1's `initialRouteRedirect` reads it synchronously (B7a's first-run rule).
 *
 * It is filled once by `boot()` and not kept live: read `useSettings()` for live values.
 */
import type { TableName } from '@castiron/core/schema';
import { SINGLETON_IDS } from '@castiron/core/schema/base';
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
 * Reads the snapshot: the settings row and one keyed `limit(1)` read per other synced store, all issued at once,
 * each in its own read transaction. Not one transaction over every store: in WebKit, opening a read transaction
 * that spans the ~20 synced stores alone costs about 230 ms at boot, against about 15-45 ms for the same reads
 * done separately (measured on Playwright's iPhone WebKit, B4a phase 3). The reads need no common snapshot: the
 * result is one boolean, and a write between two reads could only make it true. Stores and returns it.
 */
export async function fillBootSnapshot(db: CastironDb): Promise<BootSnapshot> {
  const [row, ...counts] = await Promise.all([
    db.settings.get(SINGLETON_IDS.settings),
    ...BOOT_SNAPSHOT_TABLES.map(async (table) => {
      const keys = await syncedTable(db, table).toCollection().limit(1).primaryKeys();
      return keys.length;
    }),
  ]);
  const next: BootSnapshot = {
    settings: settingsFrom(row),
    hasSyncedRecords: counts.some((n) => n > 0),
  };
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
