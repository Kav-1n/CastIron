import { NUTRIENT_KEYS, type NutritionSnapshot, type Nutrients } from '../schema/common.ts';
import { flOzToMl, lbToKg } from '../units/units.ts';

type FoodQuantity = Pick<NutritionSnapshot, 'qty' | 'unit' | 'portionLabel' | 'portions' | 'per'>;

export function nutrientAmount(nutrients: Readonly<Nutrients>, key: string): number | undefined {
  const value = Object.hasOwn(nutrients, key) ? nutrients[key] : undefined;
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Cross-dimensional conversions require a portion recorded in the food's basis unit. */
export function resolveQuantity({
  qty,
  unit,
  portionLabel,
  portions,
  per,
}: FoodQuantity): number | null {
  if (!per || !Number.isFinite(qty) || qty <= 0) return null;
  let amount: number | undefined;
  if (unit === 'portion' || (unit === 'serving' && per.unit !== 'serving')) {
    // A serving must be explicit. A serving can weigh anything and is not necessarily the basis amount.
    const label = portionLabel ?? 'serving';
    const portion = portions.find((candidate) => candidate.label === label);
    amount = portion ? qty * portion.amount : undefined;
  } else if (unit === per.unit) amount = qty;
  else if (unit === 'oz' && per.unit === 'g') amount = lbToKg(qty / 16) * 1000;
  else if (unit === 'floz' && per.unit === 'ml') amount = flOzToMl(qty);
  return amount !== undefined && amount > 0 && Number.isFinite(amount) ? amount : null;
}

export function scaleNutrients(nutrients: Readonly<Nutrients>, factor: number): Nutrients | null {
  if (factor < 0 || !Number.isFinite(factor)) return null;
  const entries = Object.entries(nutrients).map(([key, value]) => [key, value * factor] as const);
  return entries.every(([, value]) => Number.isFinite(value) && value >= 0)
    ? Object.fromEntries(entries)
    : null;
}

export function snapshotTotals(
  snapshot: Pick<NutritionSnapshot, 'per' | 'resolvedQty' | 'totals' | 'source'>,
): Nutrients | null {
  if (snapshot.source === 'quick') return scaleNutrients(snapshot.totals, 1);
  const { per, resolvedQty } = snapshot;
  if (
    !per ||
    !Number.isFinite(per.amount) ||
    per.amount <= 0 ||
    resolvedQty == null ||
    resolvedQty <= 0
  )
    return null;
  return scaleNutrients(per.nutrients, resolvedQty / per.amount);
}

export function dayTotals(entries: readonly { totals: Readonly<Nutrients> }[]) {
  const keys = new Set<string>(NUTRIENT_KEYS);
  const seen = new Map<string, { count: number; sum: number }>();
  for (const { totals } of entries) {
    for (const [key, value] of Object.entries(totals)) {
      keys.add(key);
      if (!Number.isFinite(value) || value < 0) continue;
      const prior = seen.get(key);
      seen.set(key, { count: (prior?.count ?? 0) + 1, sum: (prior?.sum ?? 0) + value });
    }
  }
  const totals: [string, number][] = [];
  const missing: [string, number][] = [];
  for (const key of keys) {
    const value = seen.get(key);
    missing.push([key, entries.length - (value?.count ?? 0)]);
    if (value?.count === entries.length && Number.isFinite(value.sum))
      totals.push([key, value.sum]);
  }
  return {
    totals: Object.fromEntries(totals),
    missing: Object.fromEntries(missing),
    entryCount: entries.length,
  };
}
