import { useLiveQuery } from 'dexie-react-hooks';
import { listAll, listCatalogExercises } from '@/db';
import type { Day } from '@/lib/dates';
import { computeRecentPrs, type RecentPr } from './recentPrs';

/** Recent personal records, or `undefined` while loading and when `enabled` is false (nothing is read then). */
export function useRecentPrs(today: Day, enabled: boolean): readonly RecentPr[] | undefined {
  return useLiveQuery(async () => {
    if (!enabled) return undefined;
    const [sets, workouts, bodyMetrics, catalog, custom] = await Promise.all([
      listAll('sets'),
      listAll('workouts'),
      listAll('bodyMetrics'),
      listCatalogExercises(),
      listAll('customExercises'),
    ]);
    return computeRecentPrs({ sets, workouts, bodyMetrics, catalog, custom }, today);
  }, [today, enabled]);
}
