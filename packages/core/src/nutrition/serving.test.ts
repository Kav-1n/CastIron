import { describe, expect, it } from 'vitest';
import { DiaryEntryFields } from '../schema/tables/diaryEntries.ts';
import {
  buildSnapshot,
  catalogLoggable,
  customLoggable,
  defaultServing,
  macroEnergyKcal,
  recipeLoggable,
  rescaleSnapshot,
  servingOptionsFor,
  snapshotDensity,
  snapshotLoggable,
  upcLoggable,
  type LoggableFood,
} from './index.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const chicken: LoggableFood = catalogLoggable({
  key: 'usda:171477',
  fdcId: 171477,
  source: 'sr',
  name: 'Chicken breast, grilled',
  aliases: [],
  category: 'Poultry',
  basis: 'g',
  nutrients: { energyKcal: 165, proteinG: 31, fatG: 3.6 },
  portions: [
    { label: '1 breast', amount: 172 },
    { label: '1 breast', amount: 999 },
  ],
});

const milk = catalogLoggable({
  key: 'usda:746782',
  fdcId: 746782,
  source: 'foundation',
  name: 'Milk, whole',
  aliases: ['whole milk'],
  category: null,
  basis: 'ml',
  gPerMl: 1.03,
  nutrients: { energyKcal: 62, proteinG: 3.2 },
  portions: [{ label: '1 cup', amount: 244 }],
});

function entryOf(snapshot: NonNullable<ReturnType<typeof buildSnapshot>>) {
  return DiaryEntryFields.safeParse({
    ...snapshot,
    day: '2026-12-06',
    loggedAt: 1,
    sectionId: null,
    group: null,
    note: '',
    flags: { checkLabel: false, estimated: false },
  });
}

describe('servingOptionsFor', () => {
  it('lists measures of the basis, then unique portions', () => {
    expect(servingOptionsFor(chicken)).toEqual([
      { unit: 'g', portionLabel: null },
      { unit: 'oz', portionLabel: null },
      { unit: 'portion', portionLabel: '1 breast' },
    ]);
  });
  it('adds the other dimension when the density is known', () => {
    expect(servingOptionsFor(milk).map((o) => o.unit)).toEqual([
      'ml',
      'floz',
      'g',
      'oz',
      'portion',
    ]);
  });
  it('offers only servings for a per-serving food', () => {
    const recipe = recipeLoggable({
      id: uuid(2),
      name: 'Chili',
      servings: 4,
      cookedWeightG: null,
      ingredients: [],
    });
    expect(recipe && servingOptionsFor(recipe)).toEqual([{ unit: 'serving', portionLabel: null }]);
  });
});

describe('buildSnapshot', () => {
  it('scales grams and keeps the reference amount', () => {
    const snap = buildSnapshot(chicken, { qty: 180, unit: 'g', portionLabel: null });
    expect(snap?.resolvedQty).toBe(180);
    expect(snap?.totals.energyKcal).toBeCloseTo(297);
    expect(snap?.per).toEqual({ amount: 100, unit: 'g', nutrients: chicken.per.nutrients });
    expect(snap && entryOf(snap).success).toBe(true);
  });
  it('resolves ounces and portions', () => {
    expect(
      buildSnapshot(chicken, { qty: 1, unit: 'oz', portionLabel: null })?.resolvedQty,
    ).toBeCloseTo(28.3495, 3);
    const portion = buildSnapshot(chicken, { qty: 2, unit: 'portion', portionLabel: '1 breast' });
    expect(portion?.resolvedQty).toBe(344);
    expect(portion?.portionLabel).toBe('1 breast');
  });
  it('converts an ml food to grams with its density', () => {
    const snap = buildSnapshot(milk, { qty: 103, unit: 'g', portionLabel: null });
    expect(snap?.per?.unit).toBe('ml');
    expect(snap?.resolvedQty).toBeCloseTo(100);
    expect(snap?.totals.energyKcal).toBeCloseTo(62);
    expect(snap?.portions[0]?.amount).toBeCloseTo(244);
    expect(
      buildSnapshot(milk, { qty: 8, unit: 'floz', portionLabel: null })?.resolvedQty,
    ).toBeCloseTo(236.588, 2);
  });
  it('converts a g food to ml with its density', () => {
    const oil = customLoggable({
      id: uuid(3),
      name: 'Olive oil',
      brand: null,
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 884, fatG: 100 } },
      portions: [{ label: '1 tbsp', amount: 13.5 }],
      gPerMl: 0.9,
    });
    expect(oil.foodKey).toBe(`custom:${uuid(3)}`);
    const snap = buildSnapshot(oil, { qty: 15, unit: 'ml', portionLabel: null });
    expect(snap?.per).toEqual({
      amount: 100,
      unit: 'g',
      nutrients: { energyKcal: 884, fatG: 100 },
    });
    expect(snap?.resolvedQty).toBeCloseTo(13.5);
    expect(snap?.portions).toEqual([{ label: '1 tbsp', amount: 13.5 }]);
    expect(snap?.totals.fatG).toBeCloseTo(13.5);
  });
  it('rejects choices that cannot be resolved', () => {
    expect(buildSnapshot(chicken, { qty: 100, unit: 'ml', portionLabel: null })).toBeNull();
    expect(buildSnapshot(chicken, { qty: 1, unit: 'portion', portionLabel: null })).toBeNull();
    expect(buildSnapshot(chicken, { qty: 1, unit: 'portion', portionLabel: 'cup' })).toBeNull();
    expect(buildSnapshot(chicken, { qty: 0, unit: 'g', portionLabel: null })).toBeNull();
    expect(buildSnapshot(chicken, { qty: Number.NaN, unit: 'g', portionLabel: null })).toBeNull();
    expect(buildSnapshot(chicken, { qty: 1, unit: 'serving', portionLabel: null })).toBeNull();
    const perServing = recipeLoggable({
      id: uuid(2),
      name: 'Chili',
      servings: 2,
      cookedWeightG: null,
      ingredients: [],
    });
    expect(
      perServing && buildSnapshot(perServing, { qty: 1, unit: 'g', portionLabel: null }),
    ).toBeNull();
    expect(buildSnapshot(milk, { qty: 1, unit: 'g', portionLabel: null })).not.toBeNull();
    const noDensity = { ...milk, gPerMl: null };
    expect(buildSnapshot(noDensity, { qty: 1, unit: 'g', portionLabel: null })).toBeNull();
    expect(
      buildSnapshot({ ...chicken, gPerMl: null }, { qty: 1, unit: 'ml', portionLabel: null }),
    ).toBeNull();
  });
  it('rejects nutrients that cannot be scaled', () => {
    const broken = {
      ...chicken,
      per: { ...chicken.per, nutrients: { energyKcal: Number.MAX_VALUE } },
    };
    expect(buildSnapshot(broken, { qty: 1e10, unit: 'g', portionLabel: null })).toBeNull();
  });
});

describe('adapters', () => {
  it('maps a UPC food and its label serving', () => {
    const food = upcLoggable('00012345678905', {
      name: 'Greek yogurt',
      brand: 'Acme',
      basis: 'g',
      nutrients: { energyKcal: 59 },
      servingSize: 170,
      servingUnit: 'g',
      household: '1 container',
      discontinued: false,
      fdcId: 1,
    });
    expect(food.foodKey).toBe('upc:00012345678905');
    expect(food.portions).toEqual([
      { label: 'serving', amount: 170 },
      { label: '1 container', amount: 170 },
    ]);
    expect(defaultServing(food)).toEqual({ qty: 1, unit: 'portion', portionLabel: 'serving' });
    const bare = upcLoggable('00012345678905', {
      name: 'Bar',
      brand: null,
      basis: 'g',
      nutrients: { energyKcal: 1 },
      servingSize: null,
      servingUnit: null,
      household: null,
      discontinued: false,
      fdcId: 1,
    });
    expect(bare.portions).toEqual([]);
  });
  it('maps a recipe with a cooked weight per 100 g and a serving portion', () => {
    const ingredient = buildSnapshot(chicken, { qty: 400, unit: 'g', portionLabel: null });
    if (!ingredient) throw new Error('setup');
    const recipe = recipeLoggable({
      id: uuid(4),
      name: 'Chicken bowl',
      servings: 4,
      cookedWeightG: 800,
      ingredients: [{ ...ingredient, id: uuid(5) }],
    });
    expect(recipe?.per.unit).toBe('g');
    expect(recipe?.per.nutrients.energyKcal).toBeCloseTo(82.5);
    expect(recipe?.portions).toEqual([{ label: 'serving', amount: 200 }]);
    const snap =
      recipe && buildSnapshot(recipe, { qty: 1, unit: 'portion', portionLabel: 'serving' });
    expect(snap?.totals.energyKcal).toBeCloseTo(165);
    const perServing = recipeLoggable({
      id: uuid(4),
      name: 'Chicken bowl',
      servings: 4,
      cookedWeightG: null,
      ingredients: [{ ...ingredient, id: uuid(5) }],
    });
    expect(perServing?.per).toMatchObject({ amount: 1, unit: 'serving' });
    expect(perServing && defaultServing(perServing)).toEqual({
      qty: 1,
      unit: 'serving',
      portionLabel: null,
    });
    expect(
      recipeLoggable({ id: uuid(4), name: 'x', servings: 0, cookedWeightG: null, ingredients: [] }),
    ).toBeNull();
  });
  it('maps a snapshot back to its food, never for quick add', () => {
    const snap = buildSnapshot(chicken, { qty: 180, unit: 'g', portionLabel: null });
    if (!snap) throw new Error('setup');
    expect(snapshotLoggable(snap)?.foodKey).toBe('usda:171477');
    expect(
      snapshotLoggable({ ...snap, source: 'quick', foodKey: null, per: null, portions: [] }),
    ).toBeNull();
  });
});

describe('defaultServing', () => {
  it('prefers the usual serving when it still resolves', () => {
    expect(defaultServing(chicken, { qty: 150, unit: 'g', portionLabel: null })).toEqual({
      qty: 150,
      unit: 'g',
      portionLabel: null,
    });
    expect(defaultServing(chicken, { qty: 1, unit: 'portion', portionLabel: 'gone' })).toEqual({
      qty: 1,
      unit: 'portion',
      portionLabel: '1 breast',
    });
  });
  it('falls back to the reference amount', () => {
    expect(defaultServing({ ...chicken, portions: [] })).toEqual({
      qty: 100,
      unit: 'g',
      portionLabel: null,
    });
  });
});

describe('rescaleSnapshot', () => {
  it('rescales from the copied snapshot without changing the original', () => {
    const snap = buildSnapshot(chicken, { qty: 180, unit: 'g', portionLabel: null });
    if (!snap) throw new Error('setup');
    const frozen: unknown = JSON.parse(JSON.stringify(snap));
    const next = rescaleSnapshot(snap, { qty: 90, unit: 'g', portionLabel: null });
    expect(next?.totals.energyKcal).toBeCloseTo(148.5);
    expect(snap).toEqual(frozen);
    expect(
      rescaleSnapshot(
        { ...snap, source: 'quick', foodKey: null, per: null, resolvedQty: null, portions: [] },
        { qty: 1, unit: 'g', portionLabel: null },
      ),
    ).toBeNull();
  });

  it('re-edits an ml entry of a g-basis food offline, from the snapshot alone (NU-2)', () => {
    const oil = customLoggable({
      id: uuid(4),
      name: 'Olive oil',
      brand: null,
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 884, fatG: 100 } },
      portions: [{ label: '1 tbsp', amount: 13.5 }],
      gPerMl: 0.9,
    });
    const snap = buildSnapshot(oil, { qty: 15, unit: 'ml', portionLabel: null });
    if (!snap) throw new Error('setup');
    // Only the stored snapshot (a JSON copy, as read back from IndexedDB) is used: no food lookup.
    const stored = JSON.parse(JSON.stringify(snap)) as typeof snap;
    expect(snapshotDensity(stored)).toBeCloseTo(0.9);
    const food = snapshotLoggable(stored);
    expect(food && servingOptionsFor(food).map((o) => o.unit)).toEqual([
      'g',
      'oz',
      'ml',
      'floz',
      'portion',
    ]);
    expect(
      rescaleSnapshot(stored, { qty: 30, unit: 'ml', portionLabel: null })?.totals.fatG,
    ).toBeCloseTo(27);
    const grams = rescaleSnapshot(stored, { qty: 27, unit: 'g', portionLabel: null });
    expect(grams?.resolvedQty).toBeCloseTo(27);
    expect(grams?.totals.energyKcal).toBeCloseTo(238.68);
    const flOz = rescaleSnapshot(stored, { qty: 1, unit: 'floz', portionLabel: null });
    expect(flOz?.totals.fatG).toBeCloseTo(29.5735 * 0.9, 2);
    // A re-edited entry keeps its density for the next edit.
    expect(flOz && snapshotDensity(flOz)).toBeCloseTo(0.9);
    expect(
      rescaleSnapshot(stored, { qty: 1, unit: 'portion', portionLabel: '1 tbsp' })?.totals.fatG,
    ).toBeCloseTo(13.5);
  });

  it('re-edits a g entry of an ml-basis food offline in ml and fl oz', () => {
    const snap = buildSnapshot(milk, { qty: 206, unit: 'g', portionLabel: null });
    if (!snap) throw new Error('setup');
    expect(snapshotDensity(snap)).toBeCloseTo(1.03);
    expect(
      rescaleSnapshot(snap, { qty: 100, unit: 'ml', portionLabel: null })?.totals.energyKcal,
    ).toBeCloseTo(62);
    expect(
      rescaleSnapshot(snap, { qty: 2, unit: 'oz', portionLabel: null })?.resolvedQty,
    ).toBeCloseTo((2 * 28.349523125) / 1.03, 3);
  });

  it('finds no density in same-family or quick snapshots', () => {
    const snap = buildSnapshot(chicken, { qty: 180, unit: 'g', portionLabel: null });
    if (!snap) throw new Error('setup');
    expect(snapshotDensity(snap)).toBeNull();
    expect(snapshotDensity({ per: null, qty: 1, unit: 'ml', resolvedQty: null })).toBeNull();
    expect(snapshotDensity({ per: snap.per })).toBeNull();
  });
});

describe('macroEnergyKcal', () => {
  it('uses 4/4/9 and is null without macros', () => {
    expect(macroEnergyKcal({ proteinG: 10, carbsG: 20, fatG: 5 })).toBe(165);
    expect(macroEnergyKcal({ fatG: 1 })).toBe(9);
    expect(macroEnergyKcal({})).toBeNull();
  });
});

describe('portion-derived volume conversion (Q3-2-17)', () => {
  it('derives gPerMl from an unqualified volume portion on a g-basis food and logs in ml/floz', () => {
    const almondMilk = catalogLoggable({
      key: 'usda:174832',
      fdcId: 174832,
      source: 'sr',
      name: 'Beverages, almond milk, unsweetened, shelf stable',
      aliases: [],
      category: 'Beverages',
      basis: 'g',
      nutrients: { energyKcal: 15, proteinG: 0.4, carbsG: 1.31, fatG: 0.96 },
      portions: [{ label: '1 cup', amount: 262 }],
    });
    expect(almondMilk.gPerMl).toBeCloseTo(262 / 240, 5);
    expect(servingOptionsFor(almondMilk).map((o) => o.unit)).toContain('ml');
    const snap = buildSnapshot(almondMilk, { qty: 200, unit: 'ml', portionLabel: null });
    expect(snap).not.toBeNull();
    expect(snap?.resolvedQty).toBeCloseTo((200 * 262) / 240, 4);
    expect(snap?.totals.energyKcal).toBeCloseTo((((200 * 262) / 240) * 15) / 100, 3);
  });

  it('derives gPerMl from tablespoon or fluid-ounce portions, never from qualified solid portions or assumed density', () => {
    const oliveOil = catalogLoggable({
      key: 'usda:171413',
      fdcId: 171413,
      source: 'sr',
      name: 'Oil, olive',
      aliases: [],
      category: 'Fats and Oils',
      basis: 'g',
      nutrients: { energyKcal: 884, fatG: 100 },
      portions: [{ label: '1 tablespoon', amount: 13.5 }],
    });
    expect(oliveOil.gPerMl).toBeCloseTo(13.5 / 15, 5);

    // Solid foods with qualified portions ("1 cup, mashed") or no volume portions never assume a density.
    const banana = catalogLoggable({
      key: 'usda:173944',
      fdcId: 173944,
      source: 'sr',
      name: 'Bananas, raw',
      aliases: [],
      category: 'Fruits',
      basis: 'g',
      nutrients: { energyKcal: 89 },
      portions: [
        { label: '1 cup, mashed', amount: 225 },
        { label: '1 medium', amount: 118 },
      ],
    });
    expect(banana.gPerMl).toBeNull();
    expect(buildSnapshot(banana, { qty: 200, unit: 'ml', portionLabel: null })).toBeNull();

    const plainSoy = catalogLoggable({
      key: 'usda:999',
      fdcId: 999,
      source: 'foundation',
      name: 'Soy milk, plain',
      aliases: [],
      category: 'Beverages',
      basis: 'g',
      nutrients: { energyKcal: 33 },
      portions: [],
    });
    expect(plainSoy.gPerMl).toBeNull();
  });

  it('normalises "floz" without a space in unitToMl (Q3F-2 N2)', () => {
    const broth = catalogLoggable({
      key: 'usda:998',
      fdcId: 998,
      source: 'sr',
      name: 'Broth, chicken',
      aliases: [],
      category: 'Soups',
      basis: 'g',
      nutrients: { energyKcal: 15 },
      portions: [{ label: '8 floz', amount: 240 }],
    });
    expect(broth.gPerMl).toBeCloseTo(1, 5);
  });
});
