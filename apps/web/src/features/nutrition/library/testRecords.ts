/** Record factories shared by the library's component tests. Test-only: nothing in the app imports this file. */
import type {
  CustomFood,
  NutritionSnapshot,
  Recipe,
  SavedMeal,
  SnapshotItem,
} from '@castiron/core/schema';

export const ID = '11111111-1111-4111-8111-111111111111';
export const ID2 = '22222222-2222-4222-8222-222222222222';

export function envelope(id: string, v = 1) {
  return { id, v, fieldHlc: {}, hlc: 'h1', deleted: false as const, updatedAt: 1 };
}

export function testFood(overrides: Record<string, unknown> = {}): CustomFood {
  return {
    ...envelope(ID),
    name: 'Granola',
    brand: 'Home',
    barcode: null,
    category: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 450, proteinG: 10 } },
    gPerMl: null,
    portions: [],
    notes: '',
    archived: false,
    ...overrides,
  } as unknown as CustomFood;
}

/** A snapshot item; `nameLength` pads the name to grow the record. */
export function testSnapshotItem(n: number, nameLength = 0): SnapshotItem {
  const snap = {
    foodKey: `off:${String(n)}`,
    source: 'off',
    name: nameLength > 0 ? 'x'.repeat(nameLength) : `Oats ${String(n)}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 380, proteinG: 13 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 380, proteinG: 13 },
  } as NutritionSnapshot;
  return { ...snap, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` };
}

export function testRecipe(overrides: Record<string, unknown> = {}): Recipe {
  return {
    ...envelope(ID2),
    name: 'Porridge',
    servings: 2,
    cookedWeightG: null,
    ingredients: [testSnapshotItem(1)],
    notes: '',
    archived: false,
    ...overrides,
  };
}

export function testMeal(overrides: Record<string, unknown> = {}): SavedMeal {
  return {
    ...envelope(ID2),
    name: 'Usual breakfast',
    sectionHint: null,
    items: [testSnapshotItem(1), testSnapshotItem(2)],
    archived: false,
    ...overrides,
  };
}
