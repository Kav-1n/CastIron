/**
 * User-facing copy added in B8 fix rounds 1 and 2 (`docs/design/content.md` candidates).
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
  aboutLicenseTitle: 'Software licence',
  aboutCastironLicense:
    'Castiron is free software under the GNU Affero General Public License v3.0 only (AGPL-3.0-only).',
  aboutReadLicenseLabel: 'Read the licence',
  aboutReadLicenseHref: 'https://www.gnu.org/licenses/agpl-3.0.html',
  appearanceTitle: 'Appearance',
  appearanceLabel: 'Theme',
  appearanceDescription: 'Follows this device by default. Stored on this device only.',
  appearanceSystem: 'System',
  appearanceLight: 'Light',
  appearanceDark: 'Dark',
} as const;
