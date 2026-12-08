/**
 * Lazy-loaded active-workout update-deferral hook (`msg_9f62dcab0060`, B8 deliverable 11).
 *
 * Loaded only while `useUpdateWaiting()` is `true` so `@/features/training` and `@/db` stay
 * out of the initial route bundle. While the live IndexedDB query is still resolving (`undefined`),
 * returns `''` so `Shell` suppresses any Restart toast flash without firing a premature polite
 * announcement; once resolved, returns `'Update installs after your workout'` while a workout is
 * active, or `null` when restarting is safe.
 */
import { useActiveWorkout } from '@/features/training';

export const WORKOUT_UPDATE_DEFERRAL_MESSAGE = 'Update installs after your workout';

export function useWorkoutUpdateDeferral(): string | null {
  const activeWorkout = useActiveWorkout();
  if (activeWorkout === undefined) return '';
  return activeWorkout !== null ? WORKOUT_UPDATE_DEFERRAL_MESSAGE : null;
}
