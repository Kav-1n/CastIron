import { bmi, bodyComposition } from '../body/composition.ts';

export const KCAL_PER_GRAM = { proteinG: 4, carbsG: 4, fatG: 9, alcoholG: 7 } as const;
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
  fatWarning: 0.15,
  carbsWarningG: 130,
  lowCarbFraction: 0.2,
  ketoCarbsG: 25,
  fiberPerKcal: 0.014,
} as const;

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
  /** Percent of kcal; the three percentages must sum to 100. */
  custom?: { proteinPct: number; carbsPct: number; fatPct: number } | null;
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
  const currentBmi = bmi(weightKg, heightCm);
  if (currentBmi === null) return null;
  const rule = MACRO_RULE;
  const composition = bodyFatPct == null ? null : bodyComposition(weightKg, bodyFatPct);
  if (bodyFatPct != null && !composition) return null;
  const referenceKg = composition
    ? weightKg
    : currentBmi >= rule.obesityBmi
      ? rule.referenceBmi * (heightCm / 100) ** 2
      : weightKg;
  const proteinBasisKg = leanMassMode && composition ? composition.leanMassKg : referenceKg;
  const proteinRate =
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
  let protein = proteinRate * proteinBasisKg;
  let fat =
    (energyKcal * (preset === 'highProtein' ? rule.highProteinFat : rule.fat)) / KCAL_PER_GRAM.fatG;
  if (preset === 'custom') {
    if (
      !custom ||
      ![custom.proteinPct, custom.carbsPct, custom.fatPct].every((pct) => pct >= 0 && pct <= 100) ||
      Math.abs(custom.proteinPct + custom.carbsPct + custom.fatPct - 100) > 1e-6
    )
      return null;
    protein = (energyKcal * (custom.proteinPct / 100)) / KCAL_PER_GRAM.proteinG;
    fat = (energyKcal * (custom.fatPct / 100)) / KCAL_PER_GRAM.fatG;
  }
  const proteinFloorG = Math.ceil(rule.proteinFloor * weightKg);
  const proteinG = Math.max(proteinFloorG, Math.round(protein));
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
    lowFat: preset === 'custom' && custom != null && custom.fatPct / 100 < rule.fatWarning,
  };
}
