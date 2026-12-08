/**
 * User-facing copy added in B8 fix round 1 (`docs/design/content.md` candidates).
 */

export const SETTINGS_COPY = {
  csvDuplicatesSkipped: (count: number, formattedCount: string): string =>
    count === 1
      ? 'Skipping 1 workout already in your history (same start time and name).'
      : `Skipping ${formattedCount} workouts already in your history (same start time and name).`,
  csvAllDuplicates: (count: number, formattedCount: string): string =>
    count === 1
      ? 'This workout is already in your history (same start time and name). Nothing new to import.'
      : `All ${formattedCount} workouts in this CSV are already in your history (same start time and name). Nothing new to import.`,
} as const;
