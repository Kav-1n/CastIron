/**
 * The singleton tables `settings` and `targets` (§4.1), with read-time defaults (§3.5, §4.7). Worker-safe.
 *
 * A missing or tombstoned singleton reads as the table's defaults, so a fresh install renders with sensible units,
 * sections and targets before onboarding writes anything.
 */
import type { TableFields, TableRecord } from '@castiron/core/schema';
import {
  applyDefaultsFrom,
  SETTINGS_DEFAULTS,
  SINGLETON_IDS,
  TARGETS_DEFAULTS,
} from '@castiron/core/schema/base';
import { getDb } from '../open.ts';
import type { CastironDb } from '../schema.ts';

/** What `useSettings()` returns: every settings field, defaults applied, plus the singleton id. */
export type SettingsValue = TableFields<'settings'> & { readonly id: string };
/** What `useTargets()` returns: every targets field, defaults applied, plus the singleton id. */
export type TargetsValue = TableFields<'targets'> & { readonly id: string };

/** The settings a fresh install reads (a deep copy). */
export function defaultSettings(): SettingsValue {
  return { id: SINGLETON_IDS.settings, ...structuredClone(SETTINGS_DEFAULTS) };
}

/** The targets a fresh install reads (a deep copy). */
export function defaultTargets(): TargetsValue {
  return { id: SINGLETON_IDS.targets, ...structuredClone(TARGETS_DEFAULTS) };
}

/** The settings view of a stored row (or of none). */
export function settingsFrom(row: TableRecord<'settings'> | undefined): SettingsValue {
  if (row === undefined || row.deleted) return defaultSettings();
  return applyDefaultsFrom(SETTINGS_DEFAULTS, row);
}

/** The targets view of a stored row (or of none). */
export function targetsFrom(row: TableRecord<'targets'> | undefined): TargetsValue {
  if (row === undefined || row.deleted) return defaultTargets();
  return applyDefaultsFrom(TARGETS_DEFAULTS, row);
}

export async function getSettings(db: CastironDb = getDb()): Promise<SettingsValue> {
  return settingsFrom(await db.settings.get(SINGLETON_IDS.settings));
}

export async function getTargets(db: CastironDb = getDb()): Promise<TargetsValue> {
  return targetsFrom(await db.targets.get(SINGLETON_IDS.targets));
}
