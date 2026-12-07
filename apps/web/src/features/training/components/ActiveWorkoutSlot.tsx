/**
 * Lightweight shell-slot wrapper for ActiveWorkoutBar (keeps initial-route bundle tiny).
 *
 * When no workout is active and no rest timer exists in `meta.restTimer`, renders `null`
 * without loading the `ActiveWorkoutBar` chunk or any training feature module.
 */
import { Suspense, lazy } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb, useMeta } from '@/db';

const LazyActiveWorkoutBar = lazy(() =>
  import('./ActiveWorkoutBar').then((mod) => ({ default: mod.ActiveWorkoutBar })),
);

export function ActiveWorkoutSlot() {
  const activeCount = useLiveQuery(
    () =>
      getDb()
        .workouts.where('status')
        .equals('active')
        .filter((w) => !w.deleted)
        .count(),
    [],
  );
  const restTimer = useMeta('restTimer');

  if (!activeCount && !restTimer) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LazyActiveWorkoutBar />
    </Suspense>
  );
}
