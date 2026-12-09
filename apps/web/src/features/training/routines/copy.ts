/**
 * User-visible copy for the per-exercise rest-timer control (`TR-14`) and routine estimated
 * duration (`PG-9`).
 *
 * Sentence case, calm training-partner voice, zero exclamation marks (`docs/design/content.md` §§1–3).
 * Keep every new HV-2 string here so it can be synced into `docs/design/content.md`.
 */

export const REST_PRESET_SECONDS = [60, 90, 120, 180] as const;

export const REST_CONTROL_COPY = {
  /** Field label above the control in the routine editor. */
  fieldLabel: 'Rest timer',
  /** Visible trigger label when effective rest is 0 (Off). */
  triggerOff: 'Rest off',
  /** Visible trigger label when effective rest is > 0 (e.g. "Rest 2:00"). */
  triggerDuration: (formatted: string) => `Rest ${formatted}`,
  /** Accessible name for the trigger when Off (includes visible text + exercise name per WCAG 2.5.3). */
  triggerOffAria: (exerciseName: string) => `Rest off, ${exerciseName}`,
  /** Accessible name for the trigger when > 0 (includes visible text + exercise name per WCAG 2.5.3). */
  triggerDurationAria: (formatted: string, exerciseName: string) =>
    `Rest ${formatted}, ${exerciseName}`,
  /** Menu item: disable rest timer (stores 0). */
  optionOff: 'Off',
  /** Menu item: open custom seconds editor. */
  optionCustom: 'Custom…',
  /** Menu item: clear override and fall back to exercise preference or rest-class default (stores null). */
  optionUseDefault: (defaultFormatted: string) => `Use default (${defaultFormatted})`,
  /** Fallback text inside Use default (…) when the fallback itself is 0. */
  defaultOffValue: 'off',
  /** Accessible label for the custom seconds dialog. */
  customDialogAria: (exerciseName: string) => `Custom rest timer for ${exerciseName}`,
  /** NumberField label inside the custom seconds editor. */
  customFieldLabel: 'Rest timer (seconds)',
  /** Helper preview when custom value is 0. */
  customOffHint: 'Off',
  /** Primary action inside the custom seconds editor. */
  customSave: 'Save',
  /** Secondary action inside the custom seconds editor. */
  customCancel: 'Cancel',
  /** Short calm note on non-last superset slots in the logger (fits on one line at 320 px). */
  supersetAfterRoundNote: 'Runs after round',
} as const;

export const ROUTINE_ESTIMATE_COPY = {
  /** Label for the estimated routine duration in the session volume preview panel. */
  label: 'Estimated time',
  /** Formatted estimate string (e.g. "about 45 min", "about 1 h 20 min"). */
  aboutDuration: (summary: string) => `about ${summary}`,
} as const;

/** Starting a routine while a workout from another routine (or none) is in progress (Q3-3-7). */
export const ACTIVE_WORKOUT_GUARD_COPY = {
  /** Dialog title, e.g. "Finish or discard Upper A first". */
  title: (workoutName: string) => `Finish or discard ${workoutName} first`,
  /** Dialog body, e.g. "One workout runs at a time. Resume Upper A to finish or discard it, then start Lower B." */
  body: (workoutName: string, routineName: string) =>
    `One workout runs at a time. Resume ${workoutName} to finish or discard it, then start ${routineName}.`,
  /** Primary action, e.g. "Resume Upper A". */
  resume: (workoutName: string) => `Resume ${workoutName}`,
  close: 'Not now',
} as const;
