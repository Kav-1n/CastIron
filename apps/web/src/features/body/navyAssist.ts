import { navyBodyFatPct, NAVY_BODY_FAT } from '@castiron/core/body';
import type { EquationSex, LengthUnit } from '@castiron/core/schema';
import { ageInYears } from '@castiron/core/nutrition';
import { formatNumber } from '@/lib/format';
import { parseEntry, lengthToCm } from './entry';

export interface NavyProfile {
  readonly equationSex: EquationSex | null;
  readonly birthYearMonth: string | null;
  readonly heightCm: number | null;
}

export interface NavyEligibility {
  readonly eligible: boolean;
  /** The female equation needs hips; the male one ignores them. */
  readonly needsHips: boolean;
  readonly equationSex: 'female' | 'male' | null;
  readonly ageYears: number | null;
  readonly heightCm: number | null;
}

/**
 * Whether the Navy estimate may be offered: an equation sex of female or male, an age of 18 or more and a height
 * in the profile. Anything else hides the assist (a missing value is never guessed).
 */
export function navyEligibility(profile: NavyProfile, today: string): NavyEligibility {
  const none: NavyEligibility = {
    eligible: false,
    needsHips: false,
    equationSex: null,
    ageYears: null,
    heightCm: null,
  };
  const { equationSex, birthYearMonth, heightCm } = profile;
  if (equationSex !== 'female' && equationSex !== 'male') return none;
  if (birthYearMonth === null || heightCm === null) return none;
  // A profile height outside the equation's range (a typo such as 17 or 1800) is never fed to it.
  const { min, max } = NAVY_BODY_FAT.heightCm;
  if (!Number.isFinite(heightCm) || heightCm < min || heightCm > max) return none;
  const age = ageInYears(birthYearMonth, today);
  if (age === null || age < NAVY_BODY_FAT.minAgeYears) return none;
  return {
    eligible: true,
    needsHips: equationSex === 'female',
    equationSex,
    ageYears: age,
    heightCm,
  };
}

/** An estimate for display: always one decimal ("20.0"), in the device's number format. */
export function navyPctText(pct: number, locale?: string): string {
  return formatNumber(pct, {
    ...(locale ? { locale } : {}),
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export type NavyEstimate =
  | { readonly ok: true; readonly pct: number }
  | { readonly ok: false; readonly error: 'waist' | 'neck' | 'hips' | 'result' };

/** Reads the three typed circumferences (in the user's length unit) and runs the core estimate. */
export function estimateNavy(
  eligibility: NavyEligibility,
  fields: { readonly waist: string; readonly neck: string; readonly hips: string },
  unit: LengthUnit,
  locale?: string,
): NavyEstimate {
  if (!eligibility.eligible || eligibility.equationSex === null || eligibility.ageYears === null) {
    return { ok: false, error: 'result' };
  }
  if (eligibility.heightCm === null) return { ok: false, error: 'result' };
  const waist = parseEntry('waist', fields.waist, unit, locale);
  if (!waist.ok) return { ok: false, error: 'waist' };
  const neck = parseEntry('neck', fields.neck, unit, locale);
  if (!neck.ok) return { ok: false, error: 'neck' };
  let hipsCm: number | null = null;
  if (eligibility.needsHips) {
    const hips = parseEntry('hips', fields.hips, unit, locale);
    if (!hips.ok) return { ok: false, error: 'hips' };
    hipsCm = lengthToCm(hips.value, unit);
  }
  const pct = navyBodyFatPct({
    equationSex: eligibility.equationSex,
    ageYears: eligibility.ageYears,
    heightCm: eligibility.heightCm,
    waistCm: lengthToCm(waist.value, unit),
    neckCm: lengthToCm(neck.value, unit),
    hipsCm,
  });
  if (pct === null) return { ok: false, error: 'result' };
  return { ok: true, pct: Math.round(pct * 10) / 10 };
}
