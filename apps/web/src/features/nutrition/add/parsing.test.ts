import { describe, expect, it } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { NOTE_MAX } from '@castiron/core/schema';
import { FOOD_LINES_MAX } from '@castiron/core/text';
import {
  checkQuickAdd,
  derivedHelper,
  EMPTY_QUICK_ADD,
  LABEL_TOO_LONG_TEXT,
  noValueText,
} from './quickAdd';
import {
  choiceFor,
  lineError,
  MULTI_ADD_TEXT,
  noMatchText,
  parseMultiAdd,
  type ParsedFood,
} from './multiAdd';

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

function food(text: string, locale = 'en-US'): ParsedFood {
  const parsed = parseMultiAdd(text, locale);
  if (!parsed.ok) throw new Error(parsed.error);
  const [line] = parsed.lines;
  if (!line || 'error' in line) throw new Error(`not a food: ${text}`);
  return line;
}

function errorOf(text: string, locale = 'en-US'): string | null {
  const parsed = parseMultiAdd(text, locale);
  if (!parsed.ok) return parsed.error;
  const [line] = parsed.lines;
  return line ? lineError(line) : null;
}

describe('nutrition/add multiAdd (FD-8, core parseFoodLines)', () => {
  it('splits lines, commas, semicolons and "and", keeping decimal commas', () => {
    const parsed = parseMultiAdd(
      '200 g chicken, 1,5 cups rice\n\n2 large eggs; 1 apple and 2 bananas',
      'de-DE',
    );
    expect(parsed.ok && parsed.lines.map((line) => line.source)).toEqual([
      '200 g chicken',
      '1,5 cups rice',
      '2 large eggs',
      '1 apple',
      '2 bananas',
    ]);
  });

  it('reads decimals with the locale separator', () => {
    expect(food('1,500 kg potatoes', 'de-DE').amount).toEqual({
      kind: 'measure',
      unit: 'g',
      quantity: 1500,
    });
    expect(food('1,5 kg potatoes', 'de-DE').amount).toMatchObject({ quantity: 1500 });
    expect(food('1.5 kg potatoes', 'en-US').amount).toMatchObject({ quantity: 1500 });
    // en-US reads "1,500" as one thousand five hundred.
    expect(food('1,500 g potatoes', 'en-US').amount).toMatchObject({ quantity: 1500 });
  });

  it('blocks a list that is too long or has more than 50 items before parsing', () => {
    expect(parseMultiAdd('x'.repeat(NOTE_MAX + 1))).toEqual({ ok: false, error: 'tooLong' });
    const fifty = Array.from({ length: FOOD_LINES_MAX }, (_, i) => `food ${String(i)}`);
    expect(parseMultiAdd(fifty.join('\n')).ok).toBe(true);
    expect(parseMultiAdd([...fifty, 'one more'].join('\n'))).toEqual({
      ok: false,
      error: 'tooManyItems',
    });
    // Dictation sentences count toward the limit too.
    expect(parseMultiAdd([...fifty.slice(1), 'Toast. Jam.'].join('\n'))).toEqual({
      ok: false,
      error: 'tooManyItems',
    });
    expect(MULTI_ADD_TEXT.tooLong).toMatch(/2,000 characters/);
    expect(MULTI_ADD_TEXT.tooManyItems).toMatch(/50 foods/);
  });

  it('parses amounts, fractions and units', () => {
    expect(food('200 g chicken breast')).toMatchObject({
      query: 'chicken breast',
      amount: { kind: 'measure', unit: 'g', quantity: 200 },
    });
    expect(food('1 1/2 cups cooked rice')).toMatchObject({
      query: 'cooked rice',
      amount: { kind: 'portion', label: 'cup', quantity: 1.5 },
    });
    expect(food('1/2 cup of rice')).toMatchObject({ query: 'rice', amount: { quantity: 0.5 } });
    expect(food('½ cup rice').amount).toMatchObject({ quantity: 0.5 });
    expect(food('8 fl oz milk')).toMatchObject({
      query: 'milk',
      amount: { kind: 'measure', unit: 'floz', quantity: 8 },
    });
    expect(food('2 large eggs')).toMatchObject({
      query: 'eggs',
      amount: { kind: 'portion', label: 'large', quantity: 2 },
    });
    expect(food('banana')).toMatchObject({ query: 'banana', amount: null });
    expect(food('2% milk')).toMatchObject({ query: '2% milk', amount: null });
  });

  it('rejects zero, negative, range and mixed-unit amounts and lines without a food', () => {
    for (const text of ['0 g rice', '-1 egg', '2-3 eggs', '1 lb 2 g steak']) {
      expect(errorOf(text), text).toBe('invalidQuantity');
    }
    expect(errorOf('200 g')).toBe('missingFood');
    expect(MULTI_ADD_TEXT.invalidQuantity).toBe(
      'Amount must be greater than 0 (for example, 150 g or 1.5 cups).',
    );
    expect(MULTI_ADD_TEXT.missingFood).toBe('Add a food name for this line, or remove it.');
    expect(noMatchText('zzz')).toBe("No match found for 'zzz'");
  });

  it('turns a parsed amount into a serving of the matched food', () => {
    expect(choiceFor(chicken, food('200 g chicken').amount)).toEqual({
      qty: 200,
      unit: 'g',
      portionLabel: null,
    });
    expect(choiceFor(chicken, food('1 kg chicken').amount)).toMatchObject({ qty: 1000, unit: 'g' });
    expect(choiceFor(rice, food('1 1/2 cups rice').amount)).toEqual({
      qty: 1.5,
      unit: 'portion',
      portionLabel: '1 cup',
    });
    expect(choiceFor(eggs, food('2 large eggs').amount)).toEqual({
      qty: 2,
      unit: 'portion',
      portionLabel: '1 large',
    });
    expect(choiceFor(milk, food('1 cup milk').amount)).toEqual({
      qty: 240,
      unit: 'ml',
      portionLabel: null,
    });
    expect(choiceFor(milk, food('2 tablespoons milk').amount)).toEqual({
      qty: 30,
      unit: 'ml',
      portionLabel: null,
    });
    expect(choiceFor(chicken, food('chicken').amount)).not.toBeNull();
    expect(choiceFor(chicken, food('2 chicken').amount)?.qty).toBeGreaterThan(0);
    expect(choiceFor(chicken, food('2 servings chicken').amount)).not.toBeNull();
    expect(choiceFor(chicken, food('2 slices chicken').amount)).not.toBeNull();
    // A mass-only food can't be measured in millilitres or cups.
    expect(choiceFor(chicken, food('200 ml chicken').amount)).toBeNull();
    expect(choiceFor(chicken, food('1 cup chicken').amount)).toBeNull();
  });
});

describe('nutrition/add quickAdd uses core quickAddEntry', () => {
  it('reads decimal commas in de-DE and normalizes the label', () => {
    const result = checkQuickAdd(
      { ...EMPTY_QUICK_ADD, energy: '412,5', proteinG: '20,5', label: '  Snack am Abend ' },
      { ...kcal, locale: 'de-DE' },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.totals).toEqual({ energyKcal: 412.5, proteinG: 20.5 });
    expect(result.snapshot.name).toBe('Snack am Abend');
    expect(result.energyDerived).toBe(false);
  });

  it('applies the 25% tolerance from core and keeps zero energy first', () => {
    // 100 kcal of fat over 100 kcal typed: exactly at the edge is fine, above it warns.
    const edge = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '100', proteinG: '31.25' }, kcal);
    expect(edge.ok && edge.warning).toBeNull();
    const above = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '100', proteinG: '32' }, kcal);
    expect(above.ok && above.warning).toBe('macrosExceedEnergy');
    const zero = checkQuickAdd({ ...EMPTY_QUICK_ADD, energy: '0', fatG: '10' }, kcal);
    expect(zero.ok && zero.warningText).toMatch(
      /^Energy is 0, while the macros add up to about 90 kcal/,
    );
  });

  it('stores typed kilojoules as kcal and says the warning in kJ', () => {
    const result = checkQuickAdd(
      { ...EMPTY_QUICK_ADD, energy: '418.4', fatG: '20' },
      { ...kcal, energyUnit: 'kj' },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot.totals['energyKcal']).toBeCloseTo(100, 5);
    expect(result.warning).toBe('macrosExceedEnergy');
    expect(result.warningText).toMatch(/kJ/);
  });

  it('accepts a single zero macro and derives zero energy', () => {
    const result = checkQuickAdd({ ...EMPTY_QUICK_ADD, carbsG: '0' }, kcal);
    expect(result.ok && result.snapshot.totals).toEqual({ energyKcal: 0, carbsG: 0 });
    expect(result.ok && result.energyDerived).toBe(true);
  });
});

describe('nutrition/add multiAdd whole-count portions (Q3-2-17)', () => {
  it('prefers a whole/medium portion over "1 cup, mashed" for bare counts like "1 banana"', () => {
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
        { label: '1 cup, sliced', amount: 150 },
        { label: '1 medium (7" to 7-7/8" long)', amount: 118 },
        { label: '1 large (8" to 8-7/8" long)', amount: 136 },
      ],
    });
    const parsed = food('1 banana');
    expect(choiceFor(banana, parsed.amount)).toEqual({
      qty: 1,
      unit: 'portion',
      portionLabel: '1 medium (7" to 7-7/8" long)',
    });
  });

  it('keeps count portions starting with unit letters such as "1 grape" and "1 large" (Q3F-2 N3)', () => {
    const grapes = catalogLoggable({
      key: 'usda:174683',
      fdcId: 174683,
      source: 'sr',
      name: 'Grapes, red or green, raw',
      aliases: [],
      category: 'Fruits',
      basis: 'g',
      nutrients: { energyKcal: 69 },
      portions: [
        { label: '1 cup', amount: 151 },
        { label: '1 grape', amount: 5 },
      ],
    });
    expect(choiceFor(grapes, food('1 grape').amount)).toEqual({
      qty: 1,
      unit: 'portion',
      portionLabel: '1 grape',
    });

    const egg = catalogLoggable({
      key: 'usda:171287',
      fdcId: 171287,
      source: 'sr',
      name: 'Egg, whole, raw',
      aliases: [],
      category: 'Dairy and Egg Products',
      basis: 'g',
      nutrients: { energyKcal: 143 },
      portions: [
        { label: '1 cup', amount: 243 },
        { label: '1 large', amount: 50 },
      ],
    });
    expect(choiceFor(egg, food('1 egg').amount)).toEqual({
      qty: 1,
      unit: 'portion',
      portionLabel: '1 large',
    });
  });
});
