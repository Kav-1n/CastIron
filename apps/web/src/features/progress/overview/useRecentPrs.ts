import { useMemo } from 'react';
import { CALC_VERSION as TRAINING_CALC_VERSION } from '@castiron/core/training';
import { getDb, listAll, listCatalogExercises, useDerived, type CastironDb } from '@/db';
import type { Day } from '@/lib/dates';
import { computePrEvents, recentPrsSince, type RecentPr } from './recentPrs';

export const RECENT_PRS_KEY = 'recentPrs';
export const RECENT_PRS_INPUTS = [
  'sets',
  'workouts',
  'bodyMetrics',
  'customExercises',
  'catalogExercises',
] as const;
/** Core training `CALC_VERSION` × 1000 + this module's mapping version. Bump with either. */
export const RECENT_PRS_CALC_VERSION = TRAINING_CALC_VERSION * 1000 + 1;

/** Reads the input tables and computes the record list (the derived value's compute). */
export async function readPrEvents(db: CastironDb = getDb()): Promise<RecentPr[]> {
  const [sets, workouts, bodyMetrics, catalog, custom] = await Promise.all([
    listAll('sets', db),
    listAll('workouts', db),
    listAll('bodyMetrics', db),
    listCatalogExercises(db),
    listAll('customExercises', db),
  ]);
  return computePrEvents({ sets, workouts, bodyMetrics, catalog, custom });
}

export interface RecentPrsState {
  /** The records of the last 12 weeks, or `undefined` while there is nothing to show yet. */
  readonly prs: readonly RecentPr[] | undefined;
  /** The compute failed and there is no stored list. */
  readonly failed: boolean;
}

/**
 * Recent personal records from the `recentPrs` derived cache (Q3-3-13): the stored list renders at once and is
 * recomputed at most once per mount (`revalidateOnWrite: false`), so a set written while the Overview is open never
 * re-reads every set, workout and weigh-in (K68). Mount it once the exercise catalog is ready (the records need its
 * names and kinds), so a first launch never stores a list computed without it.
 */
export function useRecentPrs(today: Day): RecentPrsState {
  const state = useDerived(
    RECENT_PRS_KEY,
    RECENT_PRS_INPUTS,
    RECENT_PRS_CALC_VERSION,
    readPrEvents,
    { revalidateOnWrite: false },
  );
  const events = state.value;
  const prs = useMemo(
    () => (events === undefined ? undefined : recentPrsSince(events, today)),
    [events, today],
  );
  return { prs, failed: state.status === 'error' && events === undefined };
}
