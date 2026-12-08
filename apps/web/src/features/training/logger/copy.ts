/**
 * User-visible copy for the workout logger screen (B6a, polish 2a). Sentence case, calm training-partner voice,
 * zero exclamation marks (`docs/design/content.md` §§1–3).
 */

export const LOGGER_COPY = {
  /** Toast after every other active workout was finished. */
  finishedOtherWorkout: 'Finished other workout',
  /** Toast after every other active workout was discarded. */
  discardedOtherWorkout: 'Discarded other workout',
  /** Error toast naming the workout that could not be finished. */
  finishOtherFailed: (workoutName: string): string => `Could not finish “${workoutName}”.`,
  /** Error toast naming the workout that could not be discarded. */
  discardOtherFailed: (workoutName: string): string => `Could not discard “${workoutName}”.`,
  /** Name used when the other workout has no name. */
  unnamedWorkout: 'Workout',
} as const;
