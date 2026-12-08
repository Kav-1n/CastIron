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
  /** Header status while the screen wake lock is held: sr-only text and tooltip of the sun glyph. */
  wakeLockOn: 'Wake lock on',
  /** Name used when the other workout has no name. */
  unnamedWorkout: 'Workout',
  /** Exercise card subtitle: primary muscle and equipment, e.g. "Chest · Barbell" (UI-refresh B1). */
  exerciseSubtitle: (parts: readonly string[]): string => parts.join(' · '),
  /** Set-list micro-header labels (UI-refresh B1). */
  setHeader: {
    set: 'Set',
    previous: 'Previous',
    reps: 'Reps',
    time: 'Time',
    done: '✓',
  },
} as const;

/** Copy for the sticky workout KPI strip under the logger header (UI-refresh B4). */
export const KPI_COPY = {
  /** Accessible name of the strip's description list. */
  label: 'Workout totals',
  duration: 'Duration',
  volume: 'Volume',
  sets: 'Sets',
  /** Visible "done / planned" working-set count. */
  setsVisible: (done: string, total: string): string => `${done} / ${total}`,
  /** Screen-reader form of the working-set count. */
  setsSpoken: (done: string, total: string): string => `${done} of ${total} working sets done`,
  /** Shown while no completed set has a load yet. */
  emptyValue: '—',
} as const;
