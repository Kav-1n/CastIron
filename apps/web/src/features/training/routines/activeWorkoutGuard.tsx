/**
 * One workout runs at a time (Q3-3-7). While a workout is active only the routine it came from offers "Resume";
 * every other routine still says "Start", and tapping it explains that the active workout has to be finished or
 * discarded first, with a way back to it, instead of silently opening the other workout.
 */
import { useState, type ReactNode } from 'react';
import type { TableRecord } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { AlertDialog } from '@/ui/Dialog';
import { ACTIVE_WORKOUT_GUARD_COPY } from './copy';

type ActiveWorkout = Pick<TableRecord<'workouts'>, 'id' | 'name' | 'routineId'>;

/** True when `routineId` is the routine the active workout was started from. */
export function isResumeFor(
  activeWorkout: ActiveWorkout | null | undefined,
  routineId: string,
): activeWorkout is ActiveWorkout {
  return activeWorkout != null && activeWorkout.routineId === routineId;
}

/** The label of a routine's start button: "Resume" only on the active workout's own routine. */
export function startLabelFor(
  activeWorkout: ActiveWorkout | null | undefined,
  routineId: string,
): 'Resume' | 'Start' {
  return isResumeFor(activeWorkout, routineId) ? 'Resume' : 'Start';
}

interface GuardState {
  readonly open: boolean;
  readonly routineName: string;
  readonly opener: HTMLElement | null;
}

export interface ActiveWorkoutStartGuard {
  /**
   * Call first in a routine's Start handler. Returns `true` when it handled the tap: it resumed the routine's own
   * workout, or opened the "Finish or discard … first" dialog. Returns `false` when no workout is active.
   */
  readonly intercept: (
    routine: Pick<TableRecord<'routines'>, 'id' | 'name'>,
    opener: HTMLElement | null,
  ) => boolean;
  /** The dialog; render it once in the page. */
  readonly dialog: ReactNode;
}

export function useActiveWorkoutStartGuard(
  activeWorkout: ActiveWorkout | null | undefined,
  onResume: (workoutId: string) => void,
): ActiveWorkoutStartGuard {
  const [state, setState] = useState<GuardState>({ open: false, routineName: '', opener: null });

  const intercept: ActiveWorkoutStartGuard['intercept'] = (routine, opener) => {
    if (activeWorkout == null) return false;
    if (activeWorkout.routineId === routine.id) {
      onResume(activeWorkout.id);
      return true;
    }
    setState({ open: true, routineName: routine.name, opener });
    return true;
  };

  // A blank name falls back to "Workout", as on the other training screens (Q3F-3b review m-2).
  const workoutName = activeWorkout?.name.trim() || 'Workout';
  const dialog =
    activeWorkout != null ? (
      <AlertDialog
        isOpen={state.open}
        onOpenChange={(open) => {
          setState((prev) => ({ ...prev, open }));
        }}
        title={ACTIVE_WORKOUT_GUARD_COPY.title(workoutName)}
        opener={state.opener}
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setState((prev) => ({ ...prev, open: false }));
              }}
            >
              {ACTIVE_WORKOUT_GUARD_COPY.close}
            </Button>
            <Button
              variant="primary"
              onPress={() => {
                setState((prev) => ({ ...prev, open: false }));
                onResume(activeWorkout.id);
              }}
            >
              {ACTIVE_WORKOUT_GUARD_COPY.resume(workoutName)}
            </Button>
          </>
        }
      >
        <p className="m-0">{ACTIVE_WORKOUT_GUARD_COPY.body(workoutName, state.routineName)}</p>
      </AlertDialog>
    ) : null;

  return { intercept, dialog };
}
