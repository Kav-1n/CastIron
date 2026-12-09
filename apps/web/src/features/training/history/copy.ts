/**
 * User-visible copy for workout history repeat (`TR-12`), past-workout routine save,
 * and workout times editing (`TR-13`).
 *
 * Follows `docs/design/content.md` §§1–3: sentence case, calm training-partner voice,
 * zero exclamation marks, WB-1/WB-2 compliant.
 */

export const HISTORY_COPY = {
  // Repeat workout & active-workout guard (TR-12)
  repeatWorkout: 'Repeat workout',
  repeatActiveGuard: 'Finish or discard the workout in progress first.',
  resumeWorkout: 'Resume workout',
  couldNotRepeatWorkout: 'Could not repeat workout.',
  fallbackWorkoutName: 'Workout',

  // Save as new routine on past workouts (TR-9 / TR-12)
  saveAsNewRoutine: 'Save as new routine',
  routineSaved: 'Routine saved',
  savedRoutineToast: (name: string): string => `Saved routine "${name}"`,
  couldNotSaveRoutine: 'Could not save routine.',

  // Edit workout times dialog & validation (TR-13)
  editTimes: 'Edit times',
  dateLabel: 'Date',
  startTimeLabel: 'Start time',
  endTimeLabel: 'End time',
  durationLabel: 'Duration',
  durationPlaceholder: '—',
  endsNextDayHint: 'Ends the next day',
  startInFutureError: "The start can't be in the future.",
  endNotAfterStartError: 'The end must be after the start.',
  endInFutureError: "The end can't be in the future.",
  durationTooLongError: "A workout can't be longer than 24 hours.",
  invalidDateError: 'Enter a valid date.',
  invalidStartTimeError: 'Enter a start time.',
  invalidEndTimeError: 'Enter an end time.',
  cancelAction: 'Cancel',
  saveAction: 'Save',
  timesUpdatedToast: 'Workout times updated',
  undoAction: 'Undo',

  // History filters (Q3-3-14, `screens/train.md` Route 3)
  programFilter: 'Program',
  monthFilter: 'Month',
  allPrograms: 'All programs',
  noProgram: 'No program',
  untitledProgram: 'Untitled program',
  unknownProgram: 'Unknown program',
  allMonths: 'All months',
  clearFilters: 'Clear filters',
  noMatches: 'No matching workouts',
  noMatchesHint: 'Try another search, program or month.',
  matchCount: (count: number): string =>
    `${count.toLocaleString()} ${count === 1 ? 'workout' : 'workouts'}`,
} as const;
