import { describe, expect, it } from 'vitest';
import {
  SAVED_MEAL_ITEMS_MAX,
  type NutritionSnapshot,
  type SnapshotItem,
} from '@castiron/core/schema';
import { LIBRARY_COPY } from '../copy';
import {
  draftFromMeal,
  effectiveHint,
  emptyMealDraft,
  validateMeal,
  type MealDraft,
} from './mealForm';

function item(n: number): SnapshotItem {
  const snap = {
    foodKey: `off:${String(n)}`,
    source: 'off',
    name: `Item ${String(n)}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 100 },
  } as NutritionSnapshot;
  return { ...snap, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` };
}

const items = (count: number): SnapshotItem[] =>
  Array.from({ length: count }, (_, i) => item(i + 1));
const draft = (overrides: Partial<MealDraft> = {}): MealDraft => ({
  ...emptyMealDraft(),
  name: 'Usual breakfast',
  items: items(2),
  ...overrides,
});

describe('validateMeal', () => {
  it('accepts a named meal with items', () => {
    const result = validateMeal(draft({ sectionHint: 'breakfast-id' }), null);
    expect(result.errors).toEqual({});
    expect(result.fields).toMatchObject({
      name: 'Usual breakfast',
      sectionHint: 'breakfast-id',
      archived: false,
    });
    expect(result.fields?.items).toHaveLength(2);
  });

  it('needs a name and an item', () => {
    const result = validateMeal(draft({ name: ' ', items: [] }), null);
    expect(result.fields).toBeNull();
    expect(result.errors['name']).toBe(LIBRARY_COPY.nameRequired);
    expect(result.errors['items']).toBe(LIBRARY_COPY.itemsNeeded);
  });

  it('allows 30 items and refuses the 31st with the copy', () => {
    expect(validateMeal(draft({ items: items(SAVED_MEAL_ITEMS_MAX) }), null).errors).toEqual({});
    const over = validateMeal(draft({ items: items(SAVED_MEAL_ITEMS_MAX + 1) }), null);
    expect(over.fields).toBeNull();
    expect(over.errors['items']).toBe(LIBRARY_COPY.mealFull);
  });

  it('round-trips a stored meal through the draft', () => {
    const first = validateMeal(draft(), null).fields;
    if (!first) throw new Error('expected fields');
    const stored = {
      ...first,
      id: 'x',
      v: 1,
      fieldHlc: {},
      hlc: 'h',
      deleted: false,
      updatedAt: 1,
    };
    const again = draftFromMeal(stored as never);
    expect(again).toEqual({ name: 'Usual breakfast', sectionHint: null, items: first.items });
  });
});

describe('effectiveHint', () => {
  const sections = [{ id: 'a' }, { id: 'b' }];
  it('keeps a hint that names a section', () => {
    expect(effectiveHint('b', sections)).toBe('b');
  });
  it('treats a removed section as no hint', () => {
    expect(effectiveHint('gone', sections)).toBeNull();
    expect(effectiveHint(null, sections)).toBeNull();
  });
});
