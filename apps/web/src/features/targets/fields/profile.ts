/**
 * The profile answers onboarding and the targets editor collect (equation sex, birth month, height, weight,
 * activity, life stage). Pure and small: `features/targets/index.ts` exports these for onboarding.
 */
// Types only: a value import from `@castiron/core/nutrition` would pull the whole nutrition barrel into the initial
// route chunk (this file is reachable from `features/targets/index.ts`, which the registry loads eagerly).
import type { EquationSex, LifeStage } from '@castiron/core/nutrition';
import type { SettingsFields } from '@castiron/core/schema';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Whole years between a `YYYY-MM` birth month and a `YYYY-MM-DD` day, the same rule as core's `ageInYears` (a test
 * pins the two together); `null` for malformed input or a birth month after today.
 */
export function ageInYears(birthYearMonth: string, today: string): number | null {
  if (!MONTH.test(birthYearMonth) || !DAY.test(today)) return null;
  const age =
    Number(today.slice(0, 4)) -
    Number(birthYearMonth.slice(0, 4)) -
    Number(today.slice(5, 7) < birthYearMonth.slice(5, 7));
  return age >= 0 ? age : null;
}

export interface ProfileDraft {
  readonly equationSex: EquationSex | null;
  readonly birthYear: number | null;
  /** 1–12. */
  readonly birthMonth: number | null;
  readonly heightCm: number | null;
  readonly weightKg: number | null;
  readonly activityPal: number | null;
  readonly lifeStage: LifeStage;
  /** The out-of-range value the user confirmed with "Confirm" (`null` when none). */
  readonly confirmedHeightCm: number | null;
  readonly confirmedWeightKg: number | null;
}

/** The typical formula ranges (science.md §1). Values outside them ask "Is {value} right?" instead of blocking. */
export const HEIGHT_TYPICAL_CM = { min: 120, max: 230 } as const;
export const WEIGHT_TYPICAL_KG = { min: 30, max: 300 } as const;
/** The hard bounds: the schema's height range, and a weight no scale reports. */
export const HEIGHT_HARD_CM = { min: 50, max: 275 } as const;
export const WEIGHT_HARD_KG = { min: 10, max: 700 } as const;
export const MIN_AGE_YEARS = 13;
export const ADULT_AGE_YEARS = 18;

export function emptyProfileDraft(): ProfileDraft {
  return {
    equationSex: null,
    birthYear: null,
    birthMonth: null,
    heightCm: null,
    weightKg: null,
    // A calm default (Lightly active) the user can change; the radio group shows it selected.
    activityPal: 1.55,
    lifeStage: 'none',
    confirmedHeightCm: null,
    confirmedWeightKg: null,
  };
}

/** A draft seeded from the stored profile (a re-run of setup keeps the earlier answers). */
export function profileDraftFromSettings(
  profile: SettingsFields['profile'],
  weightKg: number | null = null,
): ProfileDraft {
  const [year, month] = profile.birthYearMonth?.split('-') ?? [];
  return {
    ...emptyProfileDraft(),
    equationSex: profile.equationSex,
    birthYear: year === undefined ? null : Number(year),
    birthMonth: month === undefined ? null : Number(month),
    heightCm: profile.heightCm,
    weightKg,
    activityPal: profile.activityPal ?? emptyProfileDraft().activityPal,
    lifeStage: profile.lifeStage,
  };
}

/** `YYYY-MM` once both parts are a real month, else `null`. */
export function birthYearMonth(
  draft: Pick<ProfileDraft, 'birthYear' | 'birthMonth'>,
): string | null {
  const { birthYear, birthMonth } = draft;
  if (
    birthYear === null ||
    birthMonth === null ||
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    birthYear < 1900 ||
    birthYear > 9999 ||
    birthMonth < 1 ||
    birthMonth > 12
  ) {
    return null;
  }
  return `${String(birthYear).padStart(4, '0')}-${String(birthMonth).padStart(2, '0')}`;
}

export interface ProfileAssessment {
  readonly age: number | null;
  readonly under13: boolean;
  readonly under18: boolean;
  /** The height is outside 120–230 cm and not yet confirmed. */
  readonly heightNeedsConfirm: boolean;
  readonly weightNeedsConfirm: boolean;
  /** Every required answer is present, in bounds and (when unusual) confirmed. */
  readonly valid: boolean;
}

/** Age from the birth month, the range checks and the overall verdict. `today` is a `YYYY-MM-DD` day. */
export function assessProfile(
  draft: ProfileDraft,
  today: string,
  { requireWeight = true }: { readonly requireWeight?: boolean } = {},
): ProfileAssessment {
  const ym = birthYearMonth(draft);
  const age = ym === null ? null : ageInYears(ym, today);
  const heightOut =
    draft.heightCm !== null &&
    (draft.heightCm < HEIGHT_TYPICAL_CM.min || draft.heightCm > HEIGHT_TYPICAL_CM.max);
  const weightOut =
    draft.weightKg !== null &&
    (draft.weightKg < WEIGHT_TYPICAL_KG.min || draft.weightKg > WEIGHT_TYPICAL_KG.max);
  const heightNeedsConfirm = heightOut && draft.confirmedHeightCm !== draft.heightCm;
  const weightNeedsConfirm = weightOut && draft.confirmedWeightKg !== draft.weightKg;
  const under13 = age !== null && age < MIN_AGE_YEARS;
  const hasHeight =
    draft.heightCm !== null &&
    draft.heightCm >= HEIGHT_HARD_CM.min &&
    draft.heightCm <= HEIGHT_HARD_CM.max;
  const hasWeight =
    draft.weightKg !== null &&
    draft.weightKg >= WEIGHT_HARD_KG.min &&
    draft.weightKg <= WEIGHT_HARD_KG.max;
  return {
    age,
    under13,
    under18: age !== null && age < ADULT_AGE_YEARS,
    heightNeedsConfirm,
    weightNeedsConfirm,
    valid:
      draft.equationSex !== null &&
      age !== null &&
      !under13 &&
      hasHeight &&
      (!requireWeight || (hasWeight && !weightNeedsConfirm)) &&
      !heightNeedsConfirm &&
      draft.activityPal !== null,
  };
}
