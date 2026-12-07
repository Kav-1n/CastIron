import { describe, expect, it } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import {
  checkQuickAdd,
  derivedHelper,
  EMPTY_QUICK_ADD,
  LABEL_TOO_LONG_TEXT,
  noValueText,
} from './quickAdd';
import { choiceFor, MULTI_ADD_TEXT_MAX, noMatchText, parseLine, splitMultiAdd } from './multiAdd';

const kcal = { energyUnit: 'kcal' as const, numbersLight: false, locale: 'en-US' };

describe('nutrition/add quickAdd (NU-4)', () => {
  it('needs energy or a macro', () => {
    const result = checkQuickAdd(EMPTY_QUICK_ADD, kcal);
    expect(result).toEqual({ ok: false, fieldErrors: {}, formError: noValueText(false) });
    expect(noValueText(true)).toMatch(/at least one macro/);
  });

  it('logs typed energy as typed', () => {
    const result = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '415', label: ' Lunch out ' }, kcal);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.energyDerived).toBe(false);
    expect(result.snapshot).toMatchObject({
      source: 'quick',
      name: 'Lunch out',
      totals: { energyKcal: 415 },
    });
    expect(result.warning).toBeNull();
  });

  it('derives energy from macros and says so', () => {
    const draft = { ...EMPTY_QUICK_ADD, proteinG: '30', carbsG: '40', fatG: '10' };
    expect(derivedHelper(draft, kcal)).toBe('About 370 kcal from macros');
    expect(derivedHelper(draft, { ...kcal, numbersLight: true })).toBeNull();
    const result = checkQuickAdd(draft, kcal);
    expect(result.ok && result.energyDerived).toBe(true);
    expect(result.ok && result.snapshot.totals['energyKcal']).toBe(370);
    expect(result.ok && result.snapshot.name).toBe('Quick add');
  });

  it('converts kilojoules and flags soft warnings without blocking', () => {
    const kj = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '4184' }, { ...kcal, energyUnit: 'kj' });
    expect(kj.ok && Math.round(kj.snapshot.totals['energyKcal'] ?? 0)).toBe(1000);
    const zero = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '0', proteinG: '20' }, kcal);
    expect(zero.ok && zero.warning).toBe('zeroEnergyWithMacros');
    const over = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '100', fatG: '50' }, kcal);
    expect(over.ok && over.warning).toBe('macrosExceedEnergy');
    expect(over.ok && over.warningText).toMatch(/more than 25% above the 100 kcal/);
  });

  it('reports field errors', () => {
    const bad = checkQuickAdd(
      { ...EMPTY_QUICK_ADD, energy: 'abc', proteinG: '-1', label: 'x'.repeat(201) },
      kcal,
    );
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(Object.keys(bad.fieldErrors).sort()).toEqual(['energy', 'label', 'proteinG']);
    expect(bad.fieldErrors.label).toBe(LABEL_TOO_LONG_TEXT);
  });

  it('ignores energy in numbers-light and derives it', () => {
    const result = checkQuickAdd(
      { ...EMPTY_QUICK_ADD, energy: '999', proteinG: '10' },
      { ...kcal, numbersLight: true },
    );
    expect(result.ok && result.snapshot.totals['energyKcal']).toBe(40);
  });
});

const chicken = catalogLoggable({
  key: 'usda:171477',
  fdcId: 171477,
  source: 'sr',
  name: 'Chicken breast, grilled',
  aliases: [],
  category: 'Poultry',
  basis: 'g',
  nutrients: { energyKcal: 165, proteinG: 31 },
  portions: [{ label: '1 breast', amount: 172 }],
});

const rice = catalogLoggable({
  key: 'usda:1',
  fdcId: 1,
  source: 'sr',
  name: 'Rice, cooked',
  aliases: [],
  category: null,
  basis: 'g',
  nutrients: { energyKcal: 130 },
  portions: [{ label: '1 cup', amount: 158 }],
});

const eggs = catalogLoggable({
  key: 'usda:2',
  fdcId: 2,
  source: 'sr',
  name: 'Egg, whole',
  aliases: [],
  category: null,
  basis: 'g',
  nutrients: { energyKcal: 143 },
  portions: [{ label: '1 large', amount: 50 }],
});

const milk = catalogLoggable({
  key: 'usda:3',
  fdcId: 3,
  source: 'foundation',
  name: 'Milk, whole',
  aliases: [],
  category: null,
  basis: 'ml',
  gPerMl: 1.03,
  nutrients: { energyKcal: 62 },
  portions: [],
});

describe('nutrition/add multiAdd', () => {
  it('splits lines and commas but keeps decimal commas', () => {
    expect(splitMultiAdd('200 g chicken, 1,5 cups rice\n\n2 large eggs').lines).toEqual([
      '200 g chicken',
      '1,5 cups rice',
      '2 large eggs',
    ]);
    expect(splitMultiAdd('x'.repeat(MULTI_ADD_TEXT_MAX + 1)).error).toBe('tooLong');
    expect(
      splitMultiAdd(Array.from({ length: 51 }, (_, i) => `food ${String(i)}`).join('\n')).error,
    ).toBe('tooManyItems');
  });

  it('parses amounts, fractions and units', () => {
    expect(parseLine('200 g chicken breast')).toMatchObject({
      qty: 200,
      query: 'chicken breast',
      error: null,
    });
    expect(parseLine('1 1/2 cups cooked rice')).toMatchObject({ qty: 1.5, query: 'cooked rice' });
    expect(parseLine('1/2 cup of rice')).toMatchObject({ qty: 0.5, query: 'rice' });
    expect(parseLine('½ cup rice').qty).toBe(0.5);
    expect(parseLine('8 fl oz milk')).toMatchObject({ qty: 8, query: 'milk' });
    expect(parseLine('2 large eggs')).toMatchObject({ qty: 2, query: 'eggs' });
    expect(parseLine('banana')).toMatchObject({ qty: null, unit: null, query: 'banana' });
    expect(parseLine('-2 eggs').error).toBe('invalidQuantity');
    expect(parseLine('0 g rice').error).toBe('invalidQuantity');
    expect(parseLine('200 g').error).toBe('missingFood');
    expect(noMatchText('zzz')).toBe("No match found for 'zzz'");
  });

  it('turns a parsed line into a serving of the matched food', () => {
    expect(choiceFor(chicken, parseLine('200 g chicken'))).toEqual({
      qty: 200,
      unit: 'g',
      portionLabel: null,
    });
    expect(choiceFor(chicken, parseLine('1 kg chicken'))).toMatchObject({ qty: 1000, unit: 'g' });
    expect(choiceFor(rice, parseLine('1 1/2 cups rice'))).toEqual({
      qty: 1.5,
      unit: 'portion',
      portionLabel: '1 cup',
    });
    expect(choiceFor(eggs, parseLine('2 large eggs'))).toEqual({
      qty: 2,
      unit: 'portion',
      portionLabel: '1 large',
    });
    expect(choiceFor(milk, parseLine('1 cup milk'))).toEqual({
      qty: 240,
      unit: 'ml',
      portionLabel: null,
    });
    expect(choiceFor(chicken, parseLine('chicken'))).not.toBeNull();
    expect(choiceFor(chicken, parseLine('2 chicken'))?.qty).toBeGreaterThan(0);
    expect(choiceFor(chicken, parseLine('2 servings chicken'))).not.toBeNull();
    expect(choiceFor(chicken, parseLine('2 slices chicken'))).not.toBeNull();
    // A mass-only food can't be measured in millilitres.
    expect(choiceFor(chicken, parseLine('200 ml chicken'))).toBeNull();
  });
});
