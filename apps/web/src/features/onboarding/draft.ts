/**
 * The onboarding draft: every answer so far, kept in `sessionStorage` (`castiron.onboarding.draft`) so a reload keeps it
 * and cleared on finish. Only the units choices reach IndexedDB before the finish (at the units step). It is a
 * `lib/storage` `SESSION_KEYS` entry, so removing this device's data removes it in every tab (WIPE-EPOCH).
 */
import { EquationSex, LifeStage, UnitPrefs, z, type SettingsFields } from '@castiron/core/schema';
import type { OnboardingMacroPreset, ProfileDraft } from '@/features/targets';
import { emptyProfileDraft } from '@/features/targets';
import type { SessionKey } from '@/lib/storage';

export const DRAFT_KEY: SessionKey = 'castiron.onboarding.draft';

export type Focus = 'both' | 'strength' | 'nutrition';
export type OnboardingGoal = 'lose' | 'maintain' | 'gain' | 'track';
export type UnitChoices = Pick<SettingsFields['units'], 'mass' | 'length' | 'volume' | 'energy'>;

export interface OnboardingDraft {
  readonly units: UnitChoices;
  readonly focus: Focus;
  readonly numbersLight: boolean;
  readonly profile: ProfileDraft;
  /** `null` until the user picks one (the goal step pre-selects by focus). */
  readonly goal: OnboardingGoal | null;
  readonly ratePctPerWeek: number;
  /** Optional goal weight in canonical kg (`null` for none). */
  readonly goalWeightKg: number | null;
  /** Macro preset chosen on `/onboarding/goal` (default `'balanced'`). */
  readonly macroPreset: OnboardingMacroPreset;
  /** Skipped steps leave their answers out of the finish (targets Off). */
  readonly skippedProfile: boolean;
  readonly skippedGoal: boolean;
  /** `slots[id]`: each registered step's own JSON value. */
  readonly slots: Readonly<Record<string, unknown>>;
}

export const DEFAULT_LOSE_RATE = 0.5;
export const DEFAULT_GAIN_RATE = 0.25;

const METRIC_UNITS: UnitChoices = { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' };
const US_UNITS: UnitChoices = { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' };

/** US → lb, in, fl oz and kcal; everywhere else metric with kcal. */
export function defaultUnitsForLanguage(language: string | undefined): UnitChoices {
  if (language === undefined) return METRIC_UNITS;
  const region = /^[a-z]{2,3}[-_](?:[A-Za-z]{4}[-_])?([A-Za-z]{2})\b/i.exec(language)?.[1];
  return region?.toUpperCase() === 'US' ? US_UNITS : METRIC_UNITS;
}

export function emptyDraft(language?: string): OnboardingDraft {
  const lang = language ?? (typeof navigator === 'undefined' ? undefined : navigator.language);
  return {
    units: defaultUnitsForLanguage(lang),
    focus: 'both',
    numbersLight: false,
    profile: emptyProfileDraft(),
    goal: null,
    ratePctPerWeek: DEFAULT_LOSE_RATE,
    goalWeightKg: null,
    macroPreset: 'balanced',
    skippedProfile: false,
    skippedGoal: false,
    slots: {},
  };
}

const finiteOrNull = z.number().nullable();

const DraftShape = z.object({
  units: UnitPrefs.pick({ mass: true, length: true, volume: true, energy: true }),
  focus: z.enum(['both', 'strength', 'nutrition']),
  numbersLight: z.boolean(),
  profile: z.object({
    equationSex: EquationSex.nullable(),
    birthYear: finiteOrNull,
    birthMonth: finiteOrNull,
    heightCm: finiteOrNull,
    weightKg: finiteOrNull,
    activityPal: finiteOrNull,
    lifeStage: LifeStage,
    confirmedHeightCm: finiteOrNull,
    confirmedWeightKg: finiteOrNull,
  }),
  goal: z.enum(['lose', 'maintain', 'gain', 'track']).nullable(),
  ratePctPerWeek: z.number(),
  goalWeightKg: finiteOrNull.default(null),
  macroPreset: z.enum(['balanced', 'highProtein', 'lowCarb', 'keto']).default('balanced'),
  skippedProfile: z.boolean(),
  skippedGoal: z.boolean(),
  slots: z.record(z.string(), z.unknown()),
});

/** The stored draft, or `null` when none is stored or it is damaged (a damaged draft starts over, never throws). */
export function readDraft(): OnboardingDraft | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (raw === null) return null;
    const parsed = DraftShape.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeDraft(draft: OnboardingDraft): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private mode or a full store: the draft then lives in memory for this visit.
  }
}

export function clearDraft(): void {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

/** The goal the goal step pre-selects: Strength-focused users start on "Just track". */
export function defaultGoalFor(focus: Focus): OnboardingGoal {
  return focus === 'strength' ? 'track' : 'maintain';
}

export function goalOf(draft: OnboardingDraft): OnboardingGoal {
  return draft.goal ?? defaultGoalFor(draft.focus);
}

/** Whether the finish writes targets: needs the profile and a goal other than "Just track". */
export function wantsTargets(draft: OnboardingDraft): boolean {
  return !draft.skippedProfile && !draft.skippedGoal && goalOf(draft) !== 'track';
}

export function rateFor(goal: OnboardingGoal, current: number): number {
  if (goal === 'gain') {
    return current > 0.5 || current < 0.1 ? DEFAULT_GAIN_RATE : current;
  }
  return current > 1 || current < 0.25 ? DEFAULT_LOSE_RATE : current;
}
