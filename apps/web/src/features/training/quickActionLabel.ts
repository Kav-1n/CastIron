/**
 * Live label of Today's workout quick action (`screens/today.md`: "Start workout" switches to "Resume workout"
 * while a workout is active, Q3-1-9). The action's `run` already resumes the active workout, so only the label
 * changes.
 *
 * This module is in the initial route, so it must not import `@/db` (that pulls the schema into the first chunk).
 * The shell's lazy `ActiveWorkoutSlot`, which already watches for an active workout on every page, publishes the
 * answer here.
 */
import { useSyncExternalStore } from 'react';

export const START_WORKOUT_LABEL = 'Start workout';
export const RESUME_WORKOUT_LABEL = 'Resume workout';

let workoutActive = false;
const listeners = new Set<() => void>();

/** Called by `ActiveWorkoutSlot` whenever its live count of active workouts changes. */
export function publishWorkoutActive(active: boolean): void {
  if (active === workoutActive) return;
  workoutActive = active;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return workoutActive;
}

export function useWorkoutQuickActionLabel(): string {
  const active = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return active ? RESUME_WORKOUT_LABEL : START_WORKOUT_LABEL;
}
