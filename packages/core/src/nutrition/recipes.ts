import type { NutritionSnapshot } from '../schema/common.ts';
import { dayTotals, scaleNutrients, snapshotTotals } from './totals.ts';

export function recipeTotals(recipe: {
  ingredients: readonly Pick<NutritionSnapshot, 'per' | 'resolvedQty' | 'totals' | 'source'>[];
  servings: number;
  cookedWeightG?: number | null;
}) {
  const { ingredients, servings, cookedWeightG } = recipe;
  if (
    !(servings > 0 && Number.isFinite(servings)) ||
    (cookedWeightG != null && !(cookedWeightG > 0 && Number.isFinite(cookedWeightG)))
  )
    return null;
  const entries = [];
  for (const ingredient of ingredients) {
    const totals = snapshotTotals(ingredient);
    if (!totals) return null;
    entries.push({ totals });
  }
  const aggregate = dayTotals(entries);
  const perServing = scaleNutrients(aggregate.totals, 1 / servings);
  const perCookedGram =
    cookedWeightG == null ? null : scaleNutrients(aggregate.totals, 1 / cookedWeightG);
  const per100CookedGrams =
    cookedWeightG == null ? null : scaleNutrients(aggregate.totals, 100 / cookedWeightG);
  return perServing && ((perCookedGram && per100CookedGrams) || cookedWeightG == null)
    ? { ...aggregate, perServing, perCookedGram, per100CookedGrams }
    : null;
}
