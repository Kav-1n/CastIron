/** Loading and seeding the onboarding draft: the stored draft wins, else the stored settings, else the defaults. */
import { ageInYears } from '@castiron/core/nutrition';
import type { SettingsFields, TargetsFields } from '@castiron/core/schema';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { lbToKg } from '@castiron/core/units';
import { getSettings, getTargets, listByDayRange, put } from '@/db';
import { profileDraftFromSettings, type OnboardingMacroPreset } from '@/features/targets';
import { addDays, todayDay } from '@/lib/dates';
import { emptyDraft, readDraft, type OnboardingDraft, type UnitChoices } from './draft';

export interface LoadedOnboarding {
  readonly settings: SettingsFields;
  readonly draft: OnboardingDraft;
}

function goalWeightKgFrom(targets: TargetsFields): number | null {
  if (targets.goalWeight === null) return null;
  return targets.goalWeight.unit === 'lb'
    ? lbToKg(targets.goalWeight.value)
    : targets.goalWeight.value;
}

function macroPresetFrom(targets: TargetsFields): OnboardingMacroPreset {
  const preset = targets.macros.preset;
  return preset === 'custom' ? 'balanced' : preset;
}

/** A re-run ("Run setup again") starts from what is stored, so nothing the user answered before is lost. */
export function seedDraft(
  settings: SettingsFields,
  targets: TargetsFields,
  latestWeightKg: number | null = null,
  today: string = todayDay(),
): OnboardingDraft {
  const fresh = emptyDraft();
  if (settings.onboardingCompletedAt === null) return fresh;
  const { mass, length, volume, energy } = settings.units;
  const profile = profileDraftFromSettings(settings.profile);
  const age =
    settings.profile.birthYearMonth === null
      ? null
      : ageInYears(settings.profile.birthYearMonth, today);
  const under18 = age !== null && age < 18;
  return {
    ...fresh,
    units: { mass, length, volume, energy },
    numbersLight: settings.wellbeing.numbersLight,
    profile: latestWeightKg === null ? profile : { ...profile, weightKg: latestWeightKg },
    goal: targets.mode === 'off' ? 'track' : targets.goal,
    ratePctPerWeek: targets.ratePctPerWeek,
    goalWeightKg: goalWeightKgFrom(targets),
    macroPreset: under18 ? 'balanced' : macroPresetFrom(targets),
  };
}

export async function loadOnboarding(): Promise<LoadedOnboarding> {
  const today = todayDay();
  const [settings, targets] = await Promise.all([getSettings(), getTargets()]);
  const storedDraft = readDraft();
  if (storedDraft !== null) return { settings, draft: storedDraft };
  let latestWeightKg: number | null = null;
  if (settings.onboardingCompletedAt !== null) {
    const metrics = await listByDayRange('bodyMetrics', addDays(today, -120), today);
    const weights = metrics
      .filter((row) => row.kind === 'weight' && !row.excludeFromTrend)
      .sort((a, b) => a.day.localeCompare(b.day) || a.loggedAt - b.loggedAt);
    const latest = weights.at(-1);
    if (latest) {
      latestWeightKg =
        latest.measure.unit === 'lb' ? lbToKg(latest.measure.value) : latest.measure.value;
    }
  }
  return { settings, draft: seedDraft(settings, targets, latestWeightKg) };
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
