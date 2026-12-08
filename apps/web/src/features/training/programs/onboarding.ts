/**
 * Onboarding `program` step (`ON-3`, PG-8) pure state helpers, `settingsPatch`, and async `commit`.
 *
 * Kept free of React UI so `slots.ts` stays minimal and only loads lazily on `/onboarding/$step`.
 */
import type {
  Apparatus,
  GymEquipment,
  GymProfile,
  GymSettings,
  ProgramTemplate,
  SettingsFields,
} from '@castiron/core/schema';
import {
  activeGym,
  canonicalGym,
  GYM_PRESETS,
  gymFromPreset,
  presetOf,
  type GymPresetId,
} from '@castiron/core/training';
import { getSettings, type WriteOp } from '@/db';
import { todayDay } from '@/lib/dates';
import { GYM_PRESET_LABELS } from '../copy';
import { getSubstitutionLookup, prepareGyms } from '../gyms';
import { PROGRAM_COPY } from '../progression/copy';
import { programTemplateOps, type ExperienceLevel, type TrainingDaysChoice } from './adapt';
import { PROGRAM_TEMPLATE_SPECS } from './templates';

export interface OnboardingProgramDraft {
  readonly experience: ExperienceLevel;
  readonly daysPerWeek: TrainingDaysChoice;
  readonly presetId: GymPresetId | null;
  readonly equipment: readonly GymEquipment[];
  readonly apparatus: readonly Apparatus[];
  readonly templateId: ProgramTemplate;
  readonly decision?: 'use' | 'notNow';
}

const VALID_EXPERIENCE = new Set<string>(['beginner', 'intermediate', 'experienced']);
const VALID_DAYS = new Set<number>([3, 4, 6]);
const VALID_TEMPLATES = new Set<string>(['fullBody3', 'upperLower4', 'ppl6', '531', 'gzclp']);

export function defaultOnboardingProgramDraft(): OnboardingProgramDraft {
  return {
    experience: 'intermediate',
    daysPerWeek: 4,
    presetId: 'fullGym',
    equipment: [...GYM_PRESETS.fullGym.equipment],
    apparatus: [...GYM_PRESETS.fullGym.apparatus],
    templateId: 'upperLower4',
  };
}

/** Normalizes any unknown JSON slot value into a valid `OnboardingProgramDraft`. */
export function normalizeOnboardingProgramDraft(value: unknown): OnboardingProgramDraft {
  const def = defaultOnboardingProgramDraft();
  if (typeof value !== 'object' || value === null) return def;
  const rec = value as Record<string, unknown>;

  const experience: ExperienceLevel =
    typeof rec['experience'] === 'string' && VALID_EXPERIENCE.has(rec['experience'])
      ? (rec['experience'] as ExperienceLevel)
      : def.experience;
  const daysPerWeek: TrainingDaysChoice =
    typeof rec['daysPerWeek'] === 'number' && VALID_DAYS.has(rec['daysPerWeek'])
      ? (rec['daysPerWeek'] as TrainingDaysChoice)
      : def.daysPerWeek;
  const templateId: ProgramTemplate =
    typeof rec['templateId'] === 'string' && VALID_TEMPLATES.has(rec['templateId'])
      ? (rec['templateId'] as ProgramTemplate)
      : def.templateId;

  const rawEq = Array.isArray(rec['equipment'])
    ? (rec['equipment'] as GymEquipment[])
    : [...def.equipment];
  const rawApp = Array.isArray(rec['apparatus'])
    ? (rec['apparatus'] as Apparatus[])
    : [...def.apparatus];
  const canon = canonicalGym({ equipment: rawEq, apparatus: rawApp });
  const detectedPreset = presetOf(canon);

  const decision =
    rec['decision'] === 'use' || rec['decision'] === 'notNow' ? rec['decision'] : undefined;

  return {
    experience,
    daysPerWeek,
    presetId: detectedPreset,
    equipment: canon.equipment,
    apparatus: canon.apparatus,
    templateId,
    ...(decision ? { decision } : {}),
  };
}

export function isOnboardingProgramCommitted(
  value: unknown,
): value is OnboardingProgramDraft & { readonly decision: 'use' | 'notNow' } {
  if (typeof value !== 'object' || value === null) return false;
  const rec = value as Record<string, unknown>;
  return rec['decision'] === 'use' || rec['decision'] === 'notNow';
}

export function applyOnboardingProgramPrimary(value: unknown): OnboardingProgramDraft {
  return { ...normalizeOnboardingProgramDraft(value), decision: 'use' };
}

export function applyOnboardingProgramSecondary(value: unknown): OnboardingProgramDraft {
  return { ...normalizeOnboardingProgramDraft(value), decision: 'notNow' };
}

/** Summary line rendered under `SummaryStep` when the user chose `Use this program`. */
export function onboardingProgramSummaryLine(value: unknown): string | null {
  if (!isOnboardingProgramCommitted(value) || value.decision !== 'use') return null;
  const draft = normalizeOnboardingProgramDraft(value);
  const spec = PROGRAM_TEMPLATE_SPECS[draft.templateId];
  return PROGRAM_COPY.onboardingSummaryLine(spec.name);
}

/** Builds the updated active gym profile from an onboarding program draft over current settings. */
export function buildOnboardingGymProfile(
  draft: OnboardingProgramDraft,
  currentGyms: SettingsFields['gyms'],
): { readonly nextGyms: GymSettings; readonly updatedProfile: GymProfile } {
  const currentActive = activeGym(currentGyms);
  const matchedPreset = presetOf({
    equipment: draft.equipment,
    apparatus: draft.apparatus,
  });

  const updatedProfile: GymProfile = matchedPreset
    ? {
        ...gymFromPreset(matchedPreset, {
          id: currentActive.id,
          name: GYM_PRESET_LABELS[matchedPreset],
          extras: draft.apparatus,
        }),
      }
    : canonicalGym({
        id: currentActive.id,
        name: currentActive.name,
        equipment: [...draft.equipment],
        apparatus: [...draft.apparatus],
      });

  const existingList = currentGyms.list.length > 0 ? currentGyms.list : [currentActive];
  const replaced = existingList.map((profile) =>
    profile.id === updatedProfile.id ? updatedProfile : profile,
  );
  const list = replaced.some((p) => p.id === updatedProfile.id)
    ? replaced
    : [updatedProfile, ...replaced];

  const nextGyms = prepareGyms({
    activeId: updatedProfile.id,
    list,
  });
  return { nextGyms, updatedProfile };
}

/**
 * `OnboardingStepSlot.settingsPatch` for the `program` step.
 * Both `Use this program` and `Not now` save the chosen equipment to the active gym profile
 * via B6a's `prepareGyms`; top-bar `Skip` (`value === undefined`) returns `undefined`.
 */
export function patchOnboardingProgramSettings(
  value: unknown,
  current: SettingsFields,
): Partial<SettingsFields> | undefined {
  if (!isOnboardingProgramCommitted(value)) return undefined;
  const draft = normalizeOnboardingProgramDraft(value);
  const { nextGyms } = buildOnboardingGymProfile(draft, current.gyms);
  return { gyms: nextGyms };
}

/**
 * `OnboardingStepSlot.commit` for the `program` step.
 * Returns `programTemplateOps(...)` ops only when `decision === 'use'`; returns `[]` for `Not now`
 * and `Skip`. Performs all reads before returning and never writes `settings` or `targets`.
 */
export async function commitOnboardingProgram(
  value: unknown,
  context?: { readonly units?: SettingsFields['units'] },
): Promise<readonly WriteOp[]> {
  if (!isOnboardingProgramCommitted(value) || value.decision !== 'use') {
    return [];
  }
  const draft = normalizeOnboardingProgramDraft(value);
  const { getActiveProgram } = await import('../routines/data');
  const [settings, lookup, activeProgram] = await Promise.all([
    getSettings(),
    getSubstitutionLookup(),
    getActiveProgram(),
  ]);

  const { updatedProfile } = buildOnboardingGymProfile(draft, settings.gyms);
  const massUnit = context?.units?.mass ?? settings.units.mass;
  const built = programTemplateOps({
    templateId: draft.templateId,
    startDay: todayDay(),
    gym: updatedProfile,
    lookup,
    activeProgram,
    massUnit,
  });
  return built.ops;
}
