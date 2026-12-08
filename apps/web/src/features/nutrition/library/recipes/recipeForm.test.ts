import { describe, expect, it } from 'vitest';
import { recipeTotals } from '@castiron/core/nutrition';
import {
  RECIPE_INGREDIENTS_MAX,
  type NutritionSnapshot,
  type SnapshotItem,
} from '@castiron/core/schema';
import { LIBRARY_COPY } from '../copy';
import { emptyRecipeDraft, previewRecipe, validateRecipe, type RecipeDraft } from './recipeForm';

function ingredient(n: number, kcal = 200): SnapshotItem {
  const snap = {
    foodKey: `off:${String(n)}`,
    source: 'off',
    name: `Item ${String(n)}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: kcal, proteinG: 10 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: kcal, proteinG: 10 },
  } as NutritionSnapshot;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return { ...snap, id };
}

function draft(overrides: Partial<RecipeDraft> = {}): RecipeDraft {
  return { ...emptyRecipeDraft(), name: 'Stew', ingredients: [ingredient(1)], ...overrides };
}

describe('validateRecipe', () => {
  it('accepts a minimal recipe with no cooked weight', () => {
    const result = validateRecipe(draft(), 'en-US', null);
    expect(result.errors).toEqual({});
    expect(result.fields).toMatchObject({
      name: 'Stew',
      servings: 1,
      cookedWeightG: null,
      archived: false,
    });
  });

  it('keeps a cooked weight', () => {
    expect(
      validateRecipe(draft({ cookedWeight: '1200' }), 'en-US', null).fields?.cookedWeightG,
    ).toBe(1200);
  });

  it('refuses zero servings and a zero cooked weight', () => {
    const result = validateRecipe(draft({ servings: '0', cookedWeight: '0' }), 'en-US', null);
    expect(result.fields).toBeNull();
    expect(result.errors['servings']).toBe(LIBRARY_COPY.servingsInvalid);
    expect(result.errors['cookedWeight']).toBe(LIBRARY_COPY.cookedWeightInvalid);
  });

  it('needs a name and at least one ingredient', () => {
    const result = validateRecipe(draft({ name: '  ', ingredients: [] }), 'en-US', null);
    expect(result.errors['name']).toBe(LIBRARY_COPY.nameRequired);
    expect(result.errors['ingredients']).toBe(LIBRARY_COPY.ingredientsNeeded);
  });

  it('accepts 50 ingredients and refuses the 51st with the copy', () => {
    const many = (count: number): SnapshotItem[] =>
      Array.from({ length: count }, (_, i) => ingredient(i + 1));
    expect(
      validateRecipe(draft({ ingredients: many(RECIPE_INGREDIENTS_MAX) }), 'en-US', null).errors,
    ).toEqual({});
    const over = validateRecipe(
      draft({ ingredients: many(RECIPE_INGREDIENTS_MAX + 1) }),
      'en-US',
      null,
    );
    expect(over.fields).toBeNull();
    expect(over.errors['ingredients']).toBe(LIBRARY_COPY.recipeFull);
  });

  it('trims the name and the end of the notes', () => {
    const fields = validateRecipe(
      draft({ name: '  Stew  ', notes: 'slow cook  \n' }),
      'en-US',
      null,
    ).fields;
    expect(fields?.name).toBe('Stew');
    expect(fields?.notes).toBe('slow cook');
  });
});

describe('previewRecipe', () => {
  it('matches core recipeTotals per serving, without a cooked weight', () => {
    const d = draft({ servings: '4', ingredients: [ingredient(1), ingredient(2, 400)] });
    const preview = previewRecipe(d, 'en-US');
    const totals = recipeTotals({ ingredients: d.ingredients, servings: 4, cookedWeightG: null });
    expect(preview?.perServing['energyKcal'].sum).toBe(totals?.perServing['energyKcal']);
    expect(preview?.per100Cooked).toBeNull();
  });

  it('adds per 100 g cooked when the weight is set', () => {
    const d = draft({ servings: '2', cookedWeight: '500', ingredients: [ingredient(1, 500)] });
    const preview = previewRecipe(d, 'en-US');
    expect(preview?.per100Cooked?.['energyKcal'].sum).toBeCloseTo(100, 5);
    expect(preview?.perServing['energyKcal'].sum).toBeCloseTo(250, 5);
  });

  it('is null while the servings or the cooked weight cannot be read', () => {
    expect(previewRecipe(draft({ servings: 'x' }), 'en-US')).toBeNull();
    expect(previewRecipe(draft({ cookedWeight: '-5' }), 'en-US')).toBeNull();
  });
});
