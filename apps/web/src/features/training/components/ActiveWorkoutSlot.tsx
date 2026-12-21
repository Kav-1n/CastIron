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
import { getDb, getMeta, setMeta } from '@/db';
import { retryableLazy } from '@/lib/quietLazy';
import { pushToast } from '@/ui/Toast';
import { publishWorkoutActive } from '../quickActionLabel';
import { subscribeTrainingCommands } from '../logger/commands';
import { ChunkCardBoundary } from './ChunkCardBoundary';

const LazyActiveWorkoutBar = retryableLazy(() =>
  import('./ActiveWorkoutBar').then((mod) => ({ default: mod.ActiveWorkoutBar })),
);

/**
 * The message for a failed bar chunk takes the bar's footprint (K57 M2): one line, a 44 px Try again target, the
 * bar's own surface and border, so it never covers more of the page than the bar would. The button keeps its label
 * on one line and the message wraps instead (Q3-1-14).
 */
/** Copy for the failed bar chunk (see `chunkCopy.ts`; kept here, in the lazy slot chunk, its only user). */
export const CHUNK_FAILED_WORKOUT_CONTROLS = "Couldn't load the workout controls.";

const BAR_FAILED_CLASS =
  'flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line-control bg-surface-overlay p-2 pl-3 shadow-[var(--shadow-md)] [&>button]:shrink-0 [&>button]:whitespace-nowrap';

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
  const restTimer = useLiveQuery(() => getMeta(getDb(), 'restTimer'), []);

  // Today's quick action reads this to say "Resume workout" while one is active (Q3-1-9).
  useEffect(() => {
    if (activeCount !== undefined) publishWorkoutActive(activeCount > 0);
  }, [activeCount]);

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
    // The bar's chunk loads only while a workout or rest timer is active; if it fails, say so (the slot's own chunk
    // failing is handled silently by its host).
    <ChunkCardBoundary
      widget="activeWorkoutBar"
      message={CHUNK_FAILED_WORKOUT_CONTROLS}
      className={BAR_FAILED_CLASS}
    >
      <Suspense fallback={null}>
        <LazyActiveWorkoutBar />
      </Suspense>
    </ChunkCardBoundary>
  );
}
