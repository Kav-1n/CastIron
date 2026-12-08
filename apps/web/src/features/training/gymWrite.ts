/**
 * Persists canonicalized gym profiles to `settings.gyms` via `@/db` `put`.
 * Kept separate from `gyms.ts` so read-only gym exports in `index.ts` do not pull
 * `db/write.ts` into the initial route bundle.
 */
import type { GymSettings, TableRecord } from '@castiron/core/schema';
import { getSettings, put } from '@/db';
import { prepareGyms } from './gyms';

/**
 * The sole writer of `settings.gyms` outside onboarding.
 * Validates and canonicalizes `next` with `prepareGyms`, then writes the `gyms` merge unit over current settings.
 */
export async function writeGyms(next: GymSettings): Promise<TableRecord<'settings'>> {
  const validated = prepareGyms(next);
  const current = await getSettings();
  return put('settings', {
    ...current,
    gyms: validated,
  });
}
