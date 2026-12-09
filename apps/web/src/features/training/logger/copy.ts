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
  /** Visible header status while the screen wake lock is held (Settings: "Screen wake lock"). */
  wakeLockOn: 'Screen awake',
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
  /** The docked number pad's field name (Q3-3-2). */
  keypadField: (
    field: 'weight' | 'reps' | 'effort' | 'duration' | 'distance',
    effort: 'rir' | 'rpe',
  ): string => {
    switch (field) {
      case 'weight':
        return 'Weight';
      case 'reps':
        return 'Reps';
      case 'effort':
        return effort === 'rpe' ? 'RPE' : 'RIR';
      case 'duration':
        return 'Time';
      case 'distance':
        return 'Distance';
    }
  },
  /** The number pad's summary: which set and which field is being typed into, e.g. "Set 1 · Weight". */
  keypadSummary: (setLabel: string, fieldLabel: string): string => `${setLabel} · ${fieldLabel}`,
  /** Confirmation before Finish when planned working sets are still undone (Q3-3-4). */
  finishGuard: {
    title: (undone: number): string =>
      `Finish with ${String(undone)} ${undone === 1 ? 'set' : 'sets'} undone?`,
    body: (done: string, total: string): string =>
      `${done} of ${total} working sets are done. Only done sets count toward your volume, records and progression.`,
    keepTraining: 'Keep training',
    finish: 'Finish workout',
  },
  /** Exercise history from the logger on any width (Q3-3-5). */
  history: {
    menuItem: 'History',
    dialogTitle: (exerciseName: string): string => `${exerciseName} history`,
    /** Screen-reader description of the exercise-name button; its name stays the exercise name. */
    nameHint: 'Opens the history of this exercise',
    /** Footer link in the history sheet to the exercise's detail page. */
    infoLink: 'Exercise info',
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
