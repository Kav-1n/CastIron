import { expect, it } from 'vitest';
import {
  dayTotals,
  foodLabelPlausibility,
  labelPlausibility,
  nutritionTrend,
  recipeTotals,
  resolveQuantity,
  scaleNutrients,
  snapshotTotals,
} from './index.ts';

const per = { amount: 100, unit: 'g', nutrients: { energyKcal: 200, proteinG: 5 } } as const;
const amount = {
  qty: 2,
  portionLabel: null,
  portions: [
    { label: 'serving', amount: 150 },
    { label: 'cup', amount: 120 },
  ],
  per,
} as const;
const ingredient = { per, resolvedQty: 50, source: 'custom', totals: { energyKcal: 1 } } as const;
const quick = {
  per: null,
  resolvedQty: null,
  source: 'quick',
  totals: { energyKcal: 100 },
} as const;

it('[NU-1] converts mass, volume and explicit portions to the saved basis', () => {
  const food = { ...amount, portions: [...amount.portions] };
  expect(resolveQuantity({ ...food, unit: 'g' })).toBe(2);
  expect(resolveQuantity({ ...food, unit: 'oz' })).toBeCloseTo(56.699, 3);
  expect(resolveQuantity({ ...food, unit: 'floz', per: { ...per, unit: 'ml' } })).toBeCloseTo(
    59.147,
    3,
  );
  expect(resolveQuantity({ ...food, unit: 'portion', portionLabel: 'cup' })).toBe(240);
  expect(resolveQuantity({ ...food, unit: 'serving' })).toBe(300);
  expect(resolveQuantity({ ...food, unit: 'serving', per: { ...per, unit: 'serving' } })).toBe(2);
  expect(resolveQuantity({ ...food, unit: 'ml' })).toBeNull();
  expect(resolveQuantity({ ...food, unit: 'portion', portionLabel: 'missing' })).toBeNull();
  expect(resolveQuantity({ ...food, unit: 'g', qty: 0 })).toBeNull();
  expect(resolveQuantity({ ...food, unit: 'g', per: null })).toBeNull();
});

it('[NU-4] uses typed quick-add totals and recalculates food snapshots', () => {
  expect(snapshotTotals(ingredient)).toEqual({ energyKcal: 100, proteinG: 2.5 });
  expect(snapshotTotals(quick)).toEqual({ energyKcal: 100 });
  expect(snapshotTotals({ ...ingredient, resolvedQty: null })).toBeNull();
  expect(scaleNutrients({ energyKcal: Number.MAX_VALUE }, 2)).toBeNull();
  expect(scaleNutrients({}, -1)).toBeNull();
});

it('[NU-1] preserves known zero, unknown keys, and counts of missing values', () => {
  const inherited = Object.create({ energyKcal: 99 }) as { proteinG: number };
  inherited.proteinG = 0;
  const sum = dayTotals([
    { totals: inherited },
    { totals: { energyKcal: 200, proteinG: 0, futureMg: 2 } },
  ]);
  expect(sum.totals).toEqual({ proteinG: 0 });
  expect(sum.missing).toMatchObject({ energyKcal: 1, proteinG: 0, futureMg: 1 });
  expect(dayTotals([{ totals: { futureMg: 2 } }, { totals: { futureMg: 3 } }]).totals).toEqual({
    futureMg: 5,
  });
  expect(dayTotals([]).totals).toEqual({});
});

it('[FD-6] uses cooked weight and propagates unknown ingredients', () => {
  const recipe = recipeTotals({
    ingredients: [ingredient, quick],
    servings: 2,
    cookedWeightG: 300,
  });
  expect(recipe).toMatchObject({
    totals: { energyKcal: 200 },
    perServing: { energyKcal: 100 },
    missing: { proteinG: 1 },
  });
  expect(recipe?.perCookedGram?.energyKcal).toBeCloseTo(2 / 3, 14);
  expect(recipe?.per100CookedGrams?.energyKcal).toBeCloseTo(200 / 3, 12);
  expect(recipeTotals({ ingredients: [ingredient], servings: 1 })?.perCookedGram).toBeNull();
  expect(recipeTotals({ ingredients: [ingredient], servings: 0 })).toBeNull();
  expect(recipeTotals({ ingredients: [{ ...ingredient, per: null }], servings: 1 })).toBeNull();
});

it('[PR-4] compares paired daily targets and preserves missing nutrient counts', () => {
  const days = [
    { day: '2026-01-01', entryCount: 1, totals: { proteinG: 10 }, targets: { proteinG: 15 } },
    { day: '2026-01-02', entryCount: 1, totals: { proteinG: 20 }, targets: null },
    { day: '2026-01-03', entryCount: 1, totals: { energyKcal: 100 }, targets: { proteinG: 50 } },
  ];
  expect(nutritionTrend('2026-01-03', days, 7)).toMatchObject({
    daysLogged: 3,
    missingDays: { proteinG: 1 },
    nutrients: {
      proteinG: {
        averageIntake: 15,
        knownDays: 2,
        comparison: { averageIntake: 10, averageTarget: 15, days: 1 },
      },
    },
  });
  expect(nutritionTrend('2026-01-03', days, 0)).toBeNull();
});

it('[FD-4] checks 4/4/9 plus alcohol, tolerating 25% deviation', () => {
  expect(labelPlausibility({ energyKcal: 100, proteinG: 20, carbsG: 0, fatG: 5 })).toEqual({
    computedKcal: 125,
    checkLabel: false,
  });
  expect(
    labelPlausibility({ energyKcal: 100, proteinG: 20, carbsG: 0, fatG: 5, alcoholG: 2 }),
  ).toEqual({ computedKcal: 139, checkLabel: true });
  expect(labelPlausibility({ energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 })).toEqual({
    computedKcal: 0,
    checkLabel: false,
  });
  expect(labelPlausibility({ energyKcal: 100 })).toBeNull();
  expect(
    labelPlausibility({ energyKcal: 100, proteinG: Number.MAX_VALUE, carbsG: 0, fatG: 0 }),
  ).toBeNull();
  expect(labelPlausibility({ energyKcal: 75, proteinG: 25, carbsG: 0, fatG: 0 })).toMatchObject({
    checkLabel: false,
  });
  expect(labelPlausibility({ energyKcal: 74, proteinG: 25, carbsG: 0, fatG: 0 })).toMatchObject({
    checkLabel: true,
  });
  expect(
    labelPlausibility({ energyKcal: 20, proteinG: 0, carbsG: 10, fatG: 0, polyolsG: 8 }),
  ).toMatchObject({ checkLabel: false });
  expect(
    foodLabelPlausibility({ amount: 50, unit: 'g', nutrients: { sodiumMg: 5100 } }),
  ).toMatchObject({ checkLabel: true });
  expect(foodLabelPlausibility({ amount: 50, unit: 'g', nutrients: { fatG: 51 } })).toMatchObject({
    checkLabel: true,
  });
  expect(foodLabelPlausibility({ amount: 50, unit: 'ml', nutrients: { fatG: 51 } })).toMatchObject({
    checkLabel: false,
  });
  expect(foodLabelPlausibility({ amount: 0, unit: 'g', nutrients: {} })).toBeNull();
});
