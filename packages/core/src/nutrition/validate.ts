import type { NutrientBasis, Nutrients } from '../schema/common.ts';
import { KCAL_PER_GRAM, LABEL_ENERGY_TOLERANCE } from '../units/units.ts';
import { nutrientAmount } from './totals.ts';

/** Approximate label plausibility tolerance (PRD nutrition label validation). */
export { LABEL_ENERGY_TOLERANCE };

export function labelPlausibility(nutrients: Readonly<Nutrients>) {
  const energy = nutrientAmount(nutrients, 'energyKcal');
  const protein = nutrientAmount(nutrients, 'proteinG');
  const carbs = nutrientAmount(nutrients, 'carbsG');
  const fat = nutrientAmount(nutrients, 'fatG');
  if (energy === undefined || protein === undefined || carbs === undefined || fat === undefined)
    return null;
  const computedKcal =
    KCAL_PER_GRAM.proteinG * protein +
    KCAL_PER_GRAM.carbsG * carbs +
    KCAL_PER_GRAM.fatG * fat +
    KCAL_PER_GRAM.alcoholG * (nutrientAmount(nutrients, 'alcoholG') ?? 0);
  if (!Number.isFinite(computedKcal)) return null;
  // Polyols included in total carbs yield variable energy. Keep a plausible interval when their grams are known.
  const polyolCarbs = Math.min(carbs, nutrientAmount(nutrients, 'polyolsG') ?? 0);
  const minimumKcal = Math.max(0, computedKcal - polyolCarbs * KCAL_PER_GRAM.carbsG);
  return {
    computedKcal,
    checkLabel:
      energy < minimumKcal * (1 - LABEL_ENERGY_TOLERANCE) ||
      energy > computedKcal * (1 + LABEL_ENERGY_TOLERANCE),
  };
}

/** ADR-0006 §3 mass-based label checks. Unknown nutrients remain unevaluated. */
export function foodLabelPlausibility(basis: NutrientBasis) {
  if (!(Number.isFinite(basis.amount) && basis.amount > 0)) return null;
  const result = labelPlausibility(basis.nutrients);
  const massLimitExceeded =
    basis.unit === 'g' &&
    ((['proteinG', 'carbsG', 'fatG'] as const).some(
      (key) => (nutrientAmount(basis.nutrients, key) ?? 0) > basis.amount,
    ) ||
      (nutrientAmount(basis.nutrients, 'sodiumMg') ?? 0) / 100 > basis.amount);
  return {
    computedKcal: result?.computedKcal ?? null,
    checkLabel: massLimitExceeded || result?.checkLabel === true,
  };
}
