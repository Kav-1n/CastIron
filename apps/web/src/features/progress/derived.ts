/**
 * The two derived caches B7b owns (ARCHITECTURE §6): `strengthHistory` and `weeklyVolume`. Both read every input
 * table in its own parallel transaction (K25). Inputs include `catalogExercises`, so they recompute when B4a D6 bumps
 * its table version as the catalog loads, with no set write. The history tables are read through `listAllVersioned`,
 * so that recompute (a catalog-only change) joins the new catalog with the rows read for the same table versions
 * instead of reading the whole history again (PERF-K96d).
 */
import {
  getDb,
  getDerived,
  getSettings,
  listAllVersioned,
  listCatalogExercisesShared,
  useDerived,
  type CastironDb,
  type DerivedState,
} from '@/db';
import { CALC_VERSION as TRAINING_CALC_VERSION } from '@castiron/core/training';
import { computeStrengthHistory, type StrengthHistoryValue } from './strength/strengthHistory';
import { computeWeeklyVolume, type WeeklyVolumeValue } from './volume/weeklyVolumeCompute';

export const STRENGTH_HISTORY_KEY = 'strengthHistory';
export const WEEKLY_VOLUME_KEY = 'weeklyVolume';

export const STRENGTH_HISTORY_INPUTS = [
  'sets',
  'workouts',
  'settings',
  'bodyMetrics',
  'exercisePrefs',
  'customExercises',
  'catalogExercises',
] as const;

export const WEEKLY_VOLUME_INPUTS = [
  'sets',
  'workouts',
  'customExercises',
  'catalogExercises',
  'settings',
] as const;

/** Core training `CALC_VERSION` × 1000 + this module's mapping version. Bump with either. */
export const STRENGTH_HISTORY_CALC_VERSION = TRAINING_CALC_VERSION * 1000 + 1;
export const WEEKLY_VOLUME_CALC_VERSION = TRAINING_CALC_VERSION * 1000 + 1;

export async function readStrengthHistory(db: CastironDb = getDb()): Promise<StrengthHistoryValue> {
  const [sets, workouts, settings, bodyMetrics, prefs, custom, catalog] = await Promise.all([
    listAllVersioned('sets', db),
    listAllVersioned('workouts', db),
    getSettings(db),
    listAllVersioned('bodyMetrics', db),
    listAllVersioned('exercisePrefs', db),
    listAllVersioned('customExercises', db),
    listCatalogExercisesShared(db),
  ]);
  return computeStrengthHistory({ sets, workouts, settings, bodyMetrics, prefs, custom, catalog });
}

export async function readWeeklyVolume(db: CastironDb = getDb()): Promise<WeeklyVolumeValue> {
  const [sets, workouts, custom, catalog, settings] = await Promise.all([
    listAllVersioned('sets', db),
    listAllVersioned('workouts', db),
    listAllVersioned('customExercises', db),
    listCatalogExercisesShared(db),
    getSettings(db),
  ]);
  return computeWeeklyVolume({ sets, workouts, custom, catalog, settings });
}

export function getStrengthHistory(db: CastironDb = getDb()): Promise<StrengthHistoryValue> {
  return getDerived(
    STRENGTH_HISTORY_KEY,
    STRENGTH_HISTORY_INPUTS,
    STRENGTH_HISTORY_CALC_VERSION,
    (d) => readStrengthHistory(d),
    db,
  );
}

export function getWeeklyVolume(db: CastironDb = getDb()): Promise<WeeklyVolumeValue> {
  return getDerived(
    WEEKLY_VOLUME_KEY,
    WEEKLY_VOLUME_INPUTS,
    WEEKLY_VOLUME_CALC_VERSION,
    (d) => readWeeklyVolume(d),
    db,
  );
}

export function useStrengthHistory(): DerivedState<StrengthHistoryValue> {
  return useDerived(
    STRENGTH_HISTORY_KEY,
    STRENGTH_HISTORY_INPUTS,
    STRENGTH_HISTORY_CALC_VERSION,
    (db) => readStrengthHistory(db),
  );
}

export function useWeeklyVolume(): DerivedState<WeeklyVolumeValue> {
  return useDerived(WEEKLY_VOLUME_KEY, WEEKLY_VOLUME_INPUTS, WEEKLY_VOLUME_CALC_VERSION, (db) =>
    readWeeklyVolume(db),
  );
}
