/**
 * US Navy circumference body-fat estimate (Hodgdon & Beckett, 1984), metric form with centimetres.
 *
 * Coefficients verified 2026-12-08 against Hodgdon & Beckett (1984), Naval Health Research Center
 * Reports No. 84-11 (men, DTIC ADA143173) and No. 84-29 (women, DTIC ADA143174) and DoD Instruction 1308.3.
 *
 * This is a rough population estimate, not a measurement. The UI shows it to 0.1 % and always asks the
 * user to confirm before saving.
 */

export type NavyEquationSex = 'female' | 'male' | 'neither';

export const NAVY_BODY_FAT = {
  male: { intercept: 1.0324, circumference: 0.19077, height: 0.15456 },
  female: { intercept: 1.29579, circumference: 0.35004, height: 0.221 },
  /** Below this age the equations are not offered. */
  minAgeYears: 18,
  heightCm: { min: 100, max: 275 },
  circumferenceCm: { min: 15, max: 300 },
  /** A result outside this band is treated as bad input, not an estimate. */
  resultPct: { min: 2, max: 70 },
} as const;

export interface NavyBodyFatInput {
  readonly equationSex: NavyEquationSex;
  readonly ageYears: number;
  readonly heightCm: number;
  readonly waistCm: number;
  readonly neckCm: number;
  /** Required for the female equation; ignored for the male one. */
  readonly hipsCm: number | null;
}

function inBand(value: number, band: { readonly min: number; readonly max: number }): boolean {
  return Number.isFinite(value) && value >= band.min && value <= band.max;
}

/** Body-fat percent from circumferences, or `null` when the inputs fall outside the rules above. */
export function navyBodyFatPct(input: NavyBodyFatInput): number | null {
  const { equationSex, ageYears, heightCm, waistCm, neckCm, hipsCm } = input;
  const limits = NAVY_BODY_FAT;
  if (equationSex === 'neither') return null;
  if (!Number.isFinite(ageYears) || ageYears < limits.minAgeYears) return null;
  if (!inBand(heightCm, limits.heightCm)) return null;
  if (!inBand(waistCm, limits.circumferenceCm) || !inBand(neckCm, limits.circumferenceCm)) {
    return null;
  }

  let pct: number;
  if (equationSex === 'male') {
    if (!(waistCm > neckCm)) return null;
    const c = limits.male;
    pct =
      495 /
        (c.intercept -
          c.circumference * Math.log10(waistCm - neckCm) +
          c.height * Math.log10(heightCm)) -
      450;
  } else {
    if (hipsCm === null || !inBand(hipsCm, limits.circumferenceCm)) return null;
    if (!(waistCm + hipsCm > neckCm)) return null;
    const c = limits.female;
    pct =
      495 /
        (c.intercept -
          c.circumference * Math.log10(waistCm + hipsCm - neckCm) +
          c.height * Math.log10(heightCm)) -
      450;
  }
  return Number.isFinite(pct) && inBand(pct, limits.resultPct) ? pct : null;
}
