import { bodyComposition } from '../body/composition.ts';
import { isDay } from '../schema/common.ts';
export { kcalToKj, kjToKcal } from '../units/units.ts';

export type EquationSex = 'female' | 'male' | 'neither';
/** PAL estimates by activity band (science.md §1). */
export const ACTIVITY_PAL = {
  seated: 1.4,
  lightlyActive: 1.55,
  active: 1.7,
  veryActive: 1.9,
  extremelyActive: 2.2,
} as const;
/** Population energy additions in kcal/day (science.md §13). */
export const LIFE_STAGE_KCAL = {
  none: 0,
  pregnancyT1: 0,
  pregnancyT2: 340,
  pregnancyT3: 452,
  lactation0to6: 330,
  lactation7to12: 400,
} as const;
export type LifeStage = keyof typeof LIFE_STAGE_KCAL;
/** Initial formula uncertainty estimate (science.md §§1–2). */
export const FORMULA_SD_FRACTION = 0.15;

export interface EnergyProfile {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  equationSex: EquationSex;
  bodyFatPct?: number | null;
}

export function ageInYears(birthYearMonth: string, today: string): number | null {
  if (!isDay(`${birthYearMonth}-01`) || !isDay(today)) return null;
  const age =
    Number(today.slice(0, 4)) -
    Number(birthYearMonth.slice(0, 4)) -
    Number(today.slice(5, 7) < birthYearMonth.slice(5, 7));
  return age >= 0 && Number.isFinite(age) ? age : null;
}

export function bmr(profile: EnergyProfile) {
  const { weightKg, heightCm, ageYears, equationSex, bodyFatPct } = profile;
  if (
    ![weightKg, heightCm, ageYears].every(Number.isFinite) ||
    weightKg <= 0 ||
    heightCm <= 0 ||
    ageYears < 18
  )
    return null;
  const lean = bodyFatPct == null ? null : bodyComposition(weightKg, bodyFatPct);
  if (bodyFatPct != null && !lean) return null;
  const kcal = lean
    ? 370 + 21.6 * lean.leanMassKg
    : 10 * weightKg +
      6.25 * heightCm -
      5 * ageYears +
      { male: 5, female: -161, neither: -78 }[equationSex];
  if (!Number.isFinite(kcal) || kcal <= 0) return null;
  return {
    kcal,
    equation: lean ? ('katchMcArdle' as const) : ('mifflinStJeor' as const),
    leanMassKg: lean?.leanMassKg ?? null,
    needsConfirmation:
      ageYears > 100 ||
      heightCm < 120 ||
      heightCm > 230 ||
      weightKg < 30 ||
      weightKg > 300 ||
      (bodyFatPct != null && (bodyFatPct < 3 || bodyFatPct > 60)),
  };
}

export function formulaTdee(bmrKcal: number, pal: number, lifeStage: LifeStage = 'none') {
  const estimateKcal = bmrKcal * pal + LIFE_STAGE_KCAL[lifeStage];
  if (
    !(bmrKcal > 0 && pal >= ACTIVITY_PAL.seated && pal <= ACTIVITY_PAL.extremelyActive) ||
    !Number.isFinite(estimateKcal)
  )
    return null;
  return { estimateKcal, sdKcal: estimateKcal * FORMULA_SD_FRACTION, source: 'formula' as const };
}
