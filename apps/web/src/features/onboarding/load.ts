/** Loading and seeding the onboarding draft: the stored draft wins, else the stored settings, else the defaults. */
import type { SettingsFields, TargetsFields } from '@castiron/core/schema';
import { getSettings, getTargets, put } from '@/db';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { profileDraftFromSettings } from '@/features/targets';
import { emptyDraft, readDraft, type OnboardingDraft, type UnitChoices } from './draft';

export interface LoadedOnboarding {
  readonly settings: SettingsFields;
  readonly draft: OnboardingDraft;
}

/** A re-run ("Run setup again") starts from what is stored, so nothing the user answered before is lost. */
export function seedDraft(settings: SettingsFields, targets: TargetsFields): OnboardingDraft {
  const fresh = emptyDraft();
  if (settings.onboardingCompletedAt === null) return fresh;
  const { mass, length, volume, energy } = settings.units;
  return {
    ...fresh,
    units: { mass, length, volume, energy },
    numbersLight: settings.wellbeing.numbersLight,
    profile: profileDraftFromSettings(settings.profile),
    goal: targets.mode === 'off' ? 'track' : targets.goal,
    ratePctPerWeek: targets.ratePctPerWeek,
  };
}

export async function loadOnboarding(): Promise<LoadedOnboarding> {
  const [settings, targets] = await Promise.all([getSettings(), getTargets()]);
  return { settings, draft: readDraft() ?? seedDraft(settings, targets) };
}

/** The units step's one write: `settings.units` merged over the current settings. Skips the write when nothing changed. */
export async function saveUnits(units: UnitChoices): Promise<void> {
  const settings = await getSettings();
  const same =
    settings.units.mass === units.mass &&
    settings.units.length === units.length &&
    settings.units.volume === units.volume &&
    settings.units.energy === units.energy;
  if (same) return;
  await put('settings', {
    ...settings,
    id: SINGLETON_IDS.settings,
    units: { ...settings.units, ...units },
  });
}
