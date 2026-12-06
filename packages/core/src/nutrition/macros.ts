import { bmi, bodyComposition } from '../body/composition.ts';

import { KCAL_PER_GRAM } from '../units/units.ts';

export { KCAL_PER_GRAM };
/** Macro prescription estimates (science.md §4). */
export const MACRO_RULE = {
  proteinFloor: 0.8,
  protein: 1.6,
  deficitProtein: 2,
  highProtein: 2.2,
  highDeficitProtein: 2.4,
  leanProtein: 2,
  leanDeficitProtein: 2.6,
  obesityBmi: 30,
  referenceBmi: 25,
  fat: 0.3,
  highProteinFat: 0.25,
  fatFloor: 0.2,
  carbsWarningG: 130,
  lowCarbFraction: 0.2,
  ketoCarbsG: 25,
  fiberPerKcal: 0.014,
} as const;

/**
 * Inclusive bounds for a custom macro split (science.md §4): 0.8 g/kg is the IOM RDA protein floor
 * and 20% of energy is the AMDR dietary fat floor. Matches the `targets` schema bounds in B1.
 */
export const CUSTOM_MACRO_LIMITS = Object.freeze({
  proteinGPerKg: Object.freeze({ min: 0.8, max: 4 } as const),
  fatPct: Object.freeze({ min: 20, max: 80 } as const),
} as const);

export type MacroPreset = 'balanced' | 'highProtein' | 'lowCarb' | 'keto' | 'custom';
export interface MacroTargets {
  energyKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
}
export interface MacroInput {
  energyKcal: number;
  weightKg: number;
  heightCm: number;
  bodyFatPct?: number | null;
  deficit: boolean;
  preset: MacroPreset;
  leanMassMode?: boolean;
  /** Protein in g/kg of protein basis weight and fat as % of energy; carbs take the remainder (science.md §4). */
  custom?: { proteinGPerKg: number; fatPct: number } | null;
}

function resolveProteinBasisKg(
  weightKg: number,
  heightCm: number,
  bodyFatPct: number | null | undefined,
  leanMassMode: boolean | undefined,
): { proteinBasisKg: number; composition: ReturnType<typeof bodyComposition> } | null {
  const currentBmi = bmi(weightKg, heightCm);
  if (currentBmi === null) return null;
  const composition = bodyFatPct == null ? null : bodyComposition(weightKg, bodyFatPct);
  if (bodyFatPct != null && !composition) return null;
  const referenceKg = composition
    ? weightKg
    : currentBmi >= MACRO_RULE.obesityBmi
      ? MACRO_RULE.referenceBmi * (heightCm / 100) ** 2
      : weightKg;
  const proteinBasisKg = leanMassMode && composition ? composition.leanMassKg : referenceKg;
  return { proteinBasisKg, composition };
}

function isValidCustomSplit(
  custom: MacroInput['custom'],
): custom is { proteinGPerKg: number; fatPct: number } {
  return Boolean(
    custom &&
    Number.isFinite(custom.proteinGPerKg) &&
    Number.isFinite(custom.fatPct) &&
    custom.proteinGPerKg >= CUSTOM_MACRO_LIMITS.proteinGPerKg.min &&
    custom.proteinGPerKg <= CUSTOM_MACRO_LIMITS.proteinGPerKg.max &&
    custom.fatPct >= CUSTOM_MACRO_LIMITS.fatPct.min &&
    custom.fatPct <= CUSTOM_MACRO_LIMITS.fatPct.max,
  );
}

function computeProteinGrams(
  proteinRate: number,
  proteinBasisKg: number,
  weightKg: number,
): { proteinFloorG: number; proteinG: number } {
  const proteinFloorG = Math.ceil(MACRO_RULE.proteinFloor * weightKg);
  const proteinG = Math.max(proteinFloorG, Math.round(proteinRate * proteinBasisKg));
  return { proteinFloorG, proteinG };
}

/** Published energyKcal is the energy sum of the macros rounded to whole grams. */
export function macroTargets(input: MacroInput, minimumKcal = 0, maximumKcal?: number) {
  const { energyKcal, weightKg, heightCm, bodyFatPct, deficit, preset, leanMassMode, custom } =
    input;
  if (
    !Number.isSafeInteger(Math.round(energyKcal)) ||
    energyKcal <= 0 ||
    !Number.isFinite(minimumKcal) ||
    minimumKcal < 0 ||
    (maximumKcal !== undefined && (!Number.isFinite(maximumKcal) || maximumKcal < minimumKcal))
  )
    return null;
  const resolved = resolveProteinBasisKg(weightKg, heightCm, bodyFatPct, leanMassMode);
  if (!resolved) return null;
  const { proteinBasisKg, composition } = resolved;
  const rule = MACRO_RULE;
  let proteinRate: number;
  let fat: number;
  if (preset === 'custom') {
    if (!isValidCustomSplit(custom)) return null;
    proteinRate = custom.proteinGPerKg;
    fat = (energyKcal * custom.fatPct) / 100 / KCAL_PER_GRAM.fatG;
  } else {
    proteinRate =
      leanMassMode && composition
        ? deficit
          ? rule.leanDeficitProtein
          : rule.leanProtein
        : preset === 'highProtein'
          ? deficit
            ? rule.highDeficitProtein
            : rule.highProtein
          : preset === 'lowCarb'
            ? rule.deficitProtein
            : preset === 'keto' || !deficit
              ? rule.protein
              : rule.deficitProtein;
    fat =
      (energyKcal * (preset === 'highProtein' ? rule.highProteinFat : rule.fat)) /
      KCAL_PER_GRAM.fatG;
  }
  const { proteinFloorG, proteinG } = computeProteinGrams(proteinRate, proteinBasisKg, weightKg);
  const fatFloorG = Math.ceil((energyKcal * rule.fatFloor) / KCAL_PER_GRAM.fatG);
  if (preset === 'lowCarb' || preset === 'keto') {
    const carbs =
      preset === 'lowCarb'
        ? Math.min(rule.carbsWarningG, (energyKcal * rule.lowCarbFraction) / KCAL_PER_GRAM.carbsG)
        : rule.ketoCarbsG;
    fat =
      (energyKcal - proteinG * KCAL_PER_GRAM.proteinG - carbs * KCAL_PER_GRAM.carbsG) /
      KCAL_PER_GRAM.fatG;
  }
  const actualFat = Math.max((energyKcal * rule.fatFloor) / KCAL_PER_GRAM.fatG, fat);
  const fatG = Math.max(fatFloorG, Math.round(actualFat));
  const nonCarbKcal = proteinG * KCAL_PER_GRAM.proteinG + fatG * KCAL_PER_GRAM.fatG;
  if (!Number.isSafeInteger(nonCarbKcal) || nonCarbKcal > energyKcal + KCAL_PER_GRAM.fatG / 2)
    return null;
  const unroundedCarbs =
    (energyKcal - proteinG * KCAL_PER_GRAM.proteinG - actualFat * KCAL_PER_GRAM.fatG) /
    KCAL_PER_GRAM.carbsG;
  const minCarbs = Math.max(0, Math.ceil((minimumKcal - nonCarbKcal) / KCAL_PER_GRAM.carbsG));
  const maxCarbs =
    maximumKcal === undefined
      ? Number.MAX_SAFE_INTEGER
      : Math.floor((maximumKcal - nonCarbKcal) / KCAL_PER_GRAM.carbsG);
  if (maxCarbs < minCarbs) return null;
  const carbsG = Math.min(maxCarbs, Math.max(minCarbs, Math.round(unroundedCarbs)));
  const roundedKcal = nonCarbKcal + carbsG * KCAL_PER_GRAM.carbsG;
  if (!Number.isSafeInteger(roundedKcal)) return null;
  const targets: MacroTargets = {
    energyKcal: roundedKcal,
    proteinG,
    carbsG,
    fatG,
    fiberG: Math.round(energyKcal * rule.fiberPerKcal),
  };
  return {
    targets,
    proteinBasisKg,
    proteinRate,
    proteinFloorG,
    fatFloorG,
    lowCarbs: carbsG < rule.carbsWarningG && preset !== 'lowCarb' && preset !== 'keto',
  };
}

/**
 * Smallest whole-kcal energy target at which macroTargets accepts this custom split; null when the split or
 * the body inputs are invalid at every energy, or when input.preset is not 'custom'; can exceed 20,000 kcal
 * for very large bodies; every integer energy at or above the result is accepted.
 */
export function customSplitMinimumKcal(input: Omit<MacroInput, 'energyKcal'>): number | null {
  if (input.preset !== 'custom' || !isValidCustomSplit(input.custom)) return null;
  const resolved = resolveProteinBasisKg(
    input.weightKg,
    input.heightCm,
    input.bodyFatPct,
    input.leanMassMode,
  );
  if (!resolved) return null;
  const { proteinG } = computeProteinGrams(
    input.custom.proteinGPerKg,
    resolved.proteinBasisKg,
    input.weightKg,
  );
  const proteinKcal = proteinG * KCAL_PER_GRAM.proteinG;
  const nonFatShare = 1 - input.custom.fatPct / 100;
  const eUpper = Math.max(1, Math.ceil((proteinKcal + KCAL_PER_GRAM.fatG) / nonFatShare));
  const eLower = Math.max(1, Math.floor((proteinKcal - KCAL_PER_GRAM.fatG) / nonFatShare));
  if (!Number.isSafeInteger(eUpper) || macroTargets({ ...input, energyKcal: eUpper }) === null) {
    return null;
  }
  let minKcal = eUpper;
  for (let e = eUpper - 1; e >= eLower; e--) {
    if (macroTargets({ ...input, energyKcal: e }) === null) break;
    minKcal = e;
  }
  return minKcal;
}
