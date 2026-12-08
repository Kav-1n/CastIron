/**
 * Gym profile state, canonical writer, and substitution lookup (PRD PG-8, B6a deliverable 21).
 *
 * B6b-1 reuses `useGyms`, `prepareGyms`, `writeGyms`, `getSubstitutionLookup`, and `useSubstitutionLookup`
 * through `features/training/index.ts`.
 */
import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { GymSettings, type GymProfile, type TableRecord } from '@castiron/core/schema';
import {
  activeGym,
  canonicalGym,
  customExerciseCandidate,
  type SubstitutionCandidate,
} from '@castiron/core/training';
import { listAll, listCatalogExercises, useCatalogStatus, useSettings } from '@/db';

export interface UseGymsResult {
  readonly gyms: GymSettings;
  readonly active: GymProfile;
}

/**
 * Live gym profiles and the active gym profile.
 * Total: a settings record without `gyms` reads the default profile via `activeGym`.
 */
export function useGyms(): UseGymsResult {
  const settings = useSettings();
  return useMemo(() => {
    const active = activeGym(settings.gyms);
    const gyms: GymSettings =
      settings.gyms.list.length > 0 ? settings.gyms : { activeId: active.id, list: [active] };
    return { gyms, active };
  }, [settings.gyms]);
}

/**
 * Pure canonicalizer and validator for `settings.gyms`.
 * Trims names, applies `canonicalGym` to every profile, validates with `GymSettings` schema,
 * and throws if invalid (for example >5 gyms, empty list, empty name, duplicate ids, or unknown `activeId`).
 */
export function prepareGyms(next: GymSettings): GymSettings {
  const normalized: GymSettings = {
    ...next,
    list: next.list.map((profile) =>
      canonicalGym({
        ...profile,
        name: profile.name.trim(),
      }),
    ),
  };
  return GymSettings.parse(normalized);
}

function buildLookupMap(
  catalog: readonly SubstitutionCandidate[],
  custom: readonly TableRecord<'customExercises'>[],
): ReadonlyMap<string, SubstitutionCandidate> {
  const map = new Map<string, SubstitutionCandidate>();
  for (const item of catalog) {
    map.set(item.id, item);
  }
  for (const row of custom) {
    if (row.archived) continue;
    const candidate = customExerciseCandidate(row.id, row);
    map.set(candidate.id, candidate);
  }
  return map;
}

/**
 * Builds the `SubstitutionCandidate` lookup map outside React from the loaded catalog exercises
 * plus live, non-archived custom exercises. Used by B6b-1's onboarding commit and by swap helpers.
 */
export async function getSubstitutionLookup(): Promise<ReadonlyMap<string, SubstitutionCandidate>> {
  const [catalog, custom] = await Promise.all([listCatalogExercises(), listAll('customExercises')]);
  return buildLookupMap(catalog, custom);
}

/**
 * Live `SubstitutionCandidate` lookup map rebuilt only when catalog or custom exercises change.
 * Separate transactions per store (K25) inside live queries.
 */
export function useSubstitutionLookup(): ReadonlyMap<string, SubstitutionCandidate> {
  const catalogStatus = useCatalogStatus();
  const catalog = useLiveQuery(() => listCatalogExercises(), [catalogStatus.status]);
  const custom = useLiveQuery(() => listAll('customExercises'), []);
  return useMemo(() => buildLookupMap(catalog ?? [], custom ?? []), [catalog, custom]);
}
