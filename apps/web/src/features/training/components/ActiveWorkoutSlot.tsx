/**
 * Lightweight shell-slot wrapper for ActiveWorkoutBar (keeps initial-route bundle tiny).
 *
 * When no workout is active and no rest timer exists in `meta.restTimer`, renders `null`
 * without loading the `ActiveWorkoutBar` chunk or any training feature module.
 *
 * Also handles the global `skip-rest` training command (`r` / Command Palette) so skipping
 * rest works on every page that displays the floating rest bar (B6a fix round, item 11).
 */
import { Suspense, useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDb, getMeta, setMeta, useMeta } from '@/db';
import { retryableLazy } from '@/lib/quietLazy';
import { pushToast } from '@/ui/Toast';
import { subscribeTrainingCommands } from '../logger/commands';

const LazyActiveWorkoutBar = retryableLazy(() =>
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

  useEffect(() => {
    return subscribeTrainingCommands((action) => {
      if (action === 'skip-rest') {
        void getMeta(getDb(), 'restTimer').then((timer) => {
          if (timer && timer.endsAt > Date.now()) {
            void setMeta(getDb(), 'restTimer', null);
          } else {
            if (timer) {
              void setMeta(getDb(), 'restTimer', null);
            }
            pushToast({ variant: 'neutral', message: 'No rest timer running' });
          }
        });
      }
    });
  }, []);

  if (!activeCount && !restTimer) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <LazyActiveWorkoutBar />
    </Suspense>
  );
}
