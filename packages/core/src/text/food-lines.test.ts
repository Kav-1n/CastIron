import { expect, it } from 'vitest';
import fc from 'fast-check';
import { parseFoodLines, type FoodLine } from './index.ts';

function rows(text: string, options?: Parameters<typeof parseFoodLines>[1]): FoodLine[] {
  const result = parseFoodLines(text, options);
  if (!result.ok) throw new Error(result.error);
  return result.items;
}

it('[FD-8] parses the PRD example in order and handles dictation separators', () => {
  expect(rows('200g chicken breast, 150 g cooked rice, 1 banana')).toEqual([
    {
      source: '200g chicken breast',
      amount: { kind: 'measure', quantity: 200, unit: 'g' },
      query: 'chicken breast',
    },
    {
      source: '150 g cooked rice',
      amount: { kind: 'measure', quantity: 150, unit: 'g' },
      query: 'cooked rice',
    },
    { source: '1 banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(rows('Two eggs and a banana')).toEqual([
    { source: 'Two eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
    { source: 'a banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(
    rows('mac and cheese; salt and vinegar chips\n1 pear plus 2g cinnamon & one peach').map(
      (item) => ('query' in item ? item.query : item.error),
    ),
  ).toEqual(['mac and cheese', 'salt and vinegar chips', 'pear', 'cinnamon', 'peach']);
});

it('[FD-8] preserves conjunctions inside food names while splitting real item lists', () => {
  expect(rows('2 tbsp half and half')).toEqual([
    {
      source: '2 tbsp half and half',
      amount: { kind: 'portion', label: 'tbsp', quantity: 2 },
      query: 'half and half',
    },
  ]);
  expect(rows('half and half')).toEqual([
    { source: 'half and half', amount: null, query: 'half and half' },
  ]);
  expect(rows('coffee with half & half')).toEqual([
    { source: 'coffee with half & half', amount: null, query: 'coffee with half & half' },
  ]);
  expect(rows('rice and half an avocado')).toEqual([
    { source: 'rice', amount: null, query: 'rice' },
    { source: 'half an avocado', amount: { kind: 'count', quantity: 0.5 }, query: 'avocado' },
  ]);
  expect(rows('rice and 2 eggs')).toEqual([
    { source: 'rice', amount: null, query: 'rice' },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(rows('fish and chips and 2 beers')).toEqual([
    { source: 'fish and chips', amount: null, query: 'fish and chips' },
    { source: '2 beers', amount: { kind: 'count', quantity: 2 }, query: 'beers' },
  ]);
  expect(rows('2 tbsp half and half and 2 eggs')).toEqual([
    {
      source: '2 tbsp half and half',
      amount: { kind: 'portion', label: 'tbsp', quantity: 2 },
      query: 'half and half',
    },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(rows('rice and one hundred and fifty g chicken')).toEqual([
    { source: 'rice', amount: null, query: 'rice' },
    {
      source: 'one hundred and fifty g chicken',
      amount: { kind: 'measure', unit: 'g', quantity: 150 },
      query: 'chicken',
    },
  ]);
  for (const unsplit of [
    'salt and pepper',
    'bread & butter',
    'peanut butter and jelly sandwich',
    '2 and 3 eggs',
    '1 cup and 2 tbsp milk',
    'oz and 2 eggs',
    'and 2 eggs',
  ]) {
    expect(rows(unsplit)).toEqual([{ source: unsplit, amount: null, query: unsplit }]);
  }
});

it('[FD-8] keeps percentages attached to the food name', () => {
  expect(rows('0% greek yogurt')).toEqual([
    { source: '0% greek yogurt', amount: null, query: '0% greek yogurt' },
  ]);
  expect(rows('2% milk')).toEqual([{ source: '2% milk', amount: null, query: '2% milk' }]);
  expect(rows('2 % milk')).toEqual([{ source: '2 % milk', amount: null, query: '2 % milk' }]);
  expect(rows('1 cup 2% milk')).toEqual([
    {
      source: '1 cup 2% milk',
      amount: { kind: 'portion', label: 'cup', quantity: 1 },
      query: '2% milk',
    },
  ]);
  expect(rows('200 g 0% greek yogurt')).toEqual([
    {
      source: '200 g 0% greek yogurt',
      amount: { kind: 'measure', unit: 'g', quantity: 200 },
      query: '0% greek yogurt',
    },
  ]);
});

it('[FD-8] splits dictation sentence punctuation while preserving unit and title periods', () => {
  expect(rows('200 g chicken breast. 150 g rice. 1 banana.')).toEqual([
    {
      source: '200 g chicken breast',
      amount: { kind: 'measure', unit: 'g', quantity: 200 },
      query: 'chicken breast',
    },
    {
      source: '150 g rice',
      amount: { kind: 'measure', unit: 'g', quantity: 150 },
      query: 'rice',
    },
    { source: '1 banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(rows('2 eggs.')).toEqual([
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(rows('Two eggs. Toast with butter.')).toEqual([
    { source: 'Two eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
    { source: 'Toast with butter', amount: null, query: 'Toast with butter' },
  ]);
  expect(rows('2 tsp. sugar')).toEqual([
    {
      source: '2 tsp. sugar',
      amount: { kind: 'portion', label: 'tsp', quantity: 2 },
      query: 'sugar',
    },
  ]);
  expect(rows('12 oz. steak; 1 lb. beef; 8 fl. oz juice; 12oz. pork')).toEqual([
    {
      source: '12 oz. steak',
      amount: { kind: 'measure', unit: 'oz', quantity: 12 },
      query: 'steak',
    },
    {
      source: '1 lb. beef',
      amount: { kind: 'measure', unit: 'oz', quantity: 16 },
      query: 'beef',
    },
    {
      source: '8 fl. oz juice',
      amount: { kind: 'measure', unit: 'floz', quantity: 8 },
      query: 'juice',
    },
    {
      source: '12oz. pork',
      amount: { kind: 'measure', unit: 'oz', quantity: 12 },
      query: 'pork',
    },
  ]);
  expect(rows('1 can Dr. Pepper')).toEqual([
    {
      source: '1 can Dr. Pepper',
      amount: { kind: 'portion', label: 'can', quantity: 1 },
      query: 'Dr. Pepper',
    },
  ]);
  for (const abbr of [
    'Dr',
    'Mr',
    'Mrs',
    'Ms',
    'St',
    'Mt',
    'Jr',
    'Sr',
    'vs',
    'approx',
    'No',
    'pkg',
    'pc',
    'pcs',
    'lg',
    'med',
    'sm',
    'fl',
  ]) {
    expect(rows(`${abbr}. item`)).toHaveLength(1);
  }
  expect(rows('1.5 kg potatoes. 2 eggs')).toEqual([
    {
      source: '1.5 kg potatoes',
      amount: { kind: 'measure', unit: 'g', quantity: 1500 },
      query: 'potatoes',
    },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(rows('200 g rice!')).toEqual([
    {
      source: '200 g rice',
      amount: { kind: 'measure', unit: 'g', quantity: 200 },
      query: 'rice',
    },
  ]);
  expect(rows('1 apple? 1 pear… 2 eggs!, 1 banana')).toEqual([
    { source: '1 apple', amount: { kind: 'count', quantity: 1 }, query: 'apple' },
    { source: '1 pear', amount: { kind: 'count', quantity: 1 }, query: 'pear' },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
    { source: '1 banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(rows('cafédr. 2 eggs')).toEqual([
    { source: 'cafédr', amount: null, query: 'cafédr' },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(parseFoodLines(Array.from({ length: 51 }, () => 'egg').join('. '))).toEqual({
    ok: false,
    error: 'tooManyItems',
  });
});

it('[FD-8] protects unit/portion periods only when directly preceded by a quantity', () => {
  expect(rows('1 protein bar. 2 eggs')).toEqual([
    { source: '1 protein bar', amount: { kind: 'count', quantity: 1 }, query: 'protein bar' },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);
  expect(rows('2 garlic cloves. 1 onion')).toEqual([
    { source: '2 garlic cloves', amount: { kind: 'count', quantity: 2 }, query: 'garlic cloves' },
    { source: '1 onion', amount: { kind: 'count', quantity: 1 }, query: 'onion' },
  ]);
  expect(rows('1 granola bar. 1 banana.')).toEqual([
    { source: '1 granola bar', amount: { kind: 'count', quantity: 1 }, query: 'granola bar' },
    { source: '1 banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(rows('a pizza slice. 1 apple')).toEqual([
    { source: 'a pizza slice', amount: { kind: 'count', quantity: 1 }, query: 'pizza slice' },
    { source: '1 apple', amount: { kind: 'count', quantity: 1 }, query: 'apple' },
  ]);
  expect(rows('1 cheese stick. 1 apple')).toEqual([
    { source: '1 cheese stick', amount: { kind: 'count', quantity: 1 }, query: 'cheese stick' },
    { source: '1 apple', amount: { kind: 'count', quantity: 1 }, query: 'apple' },
  ]);
  expect(rows('Water bottle. 1 banana')).toEqual([
    { source: 'Water bottle', amount: null, query: 'Water bottle' },
    { source: '1 banana', amount: { kind: 'count', quantity: 1 }, query: 'banana' },
  ]);
  expect(rows('coffee, large. 2 eggs')).toEqual([
    { source: 'coffee', amount: null, query: 'coffee' },
    { source: 'large', error: 'missingFood' },
    { source: '2 eggs', amount: { kind: 'count', quantity: 2 }, query: 'eggs' },
  ]);

  expect(rows('2 tsp. sugar')).toEqual([
    {
      source: '2 tsp. sugar',
      amount: { kind: 'portion', label: 'tsp', quantity: 2 },
      query: 'sugar',
    },
  ]);
  expect(rows('12 oz. steak')).toEqual([
    {
      source: '12 oz. steak',
      amount: { kind: 'measure', unit: 'oz', quantity: 12 },
      query: 'steak',
    },
  ]);
  expect(rows('12oz. steak')).toEqual([
    {
      source: '12oz. steak',
      amount: { kind: 'measure', unit: 'oz', quantity: 12 },
      query: 'steak',
    },
  ]);
  expect(rows('12 oz. 2% milk')).toEqual([
    {
      source: '12 oz. 2% milk',
      amount: { kind: 'measure', unit: 'oz', quantity: 12 },
      query: '2% milk',
    },
  ]);
  expect(rows('1 med. apple')).toEqual([
    { source: '1 med. apple', amount: { kind: 'count', quantity: 1 }, query: 'med. apple' },
  ]);
  expect(
    rows('8 fl. oz. juice; ½ tsp. salt; 1/2 lb. beef; a cup. milk; 2% bar. 1 egg').map((item) =>
      'query' in item ? item.query : item.error,
    ),
  ).toEqual(['juice', 'salt', 'beef', 'milk', '2% bar', 'egg']);
});

it('[FD-8] accepts vulgar, mixed, slash, extended number words, and dozen quantities', () => {
  expect(rows('1½ cups oats;1 1/2 cup milk;half an avocado;one and a half cups rice')).toEqual([
    {
      source: '1½ cups oats',
      amount: { kind: 'portion', quantity: 1.5, label: 'cup' },
      query: 'oats',
    },
    {
      source: '1 1/2 cup milk',
      amount: { kind: 'portion', quantity: 1.5, label: 'cup' },
      query: 'milk',
    },
    { source: 'half an avocado', amount: { kind: 'count', quantity: 0.5 }, query: 'avocado' },
    {
      source: 'one and a half cups rice',
      amount: { kind: 'portion', quantity: 1.5, label: 'cup' },
      query: 'rice',
    },
  ]);
  expect(
    rows(
      '½ melon;1 ⅔ cups yogurt;1/4 cup milk;a quarter pear;a half lemon;quarter lime;half a muffin;1 and a half tbsp honey',
    ).map((item) => ('amount' in item ? item.amount?.quantity : null)),
  ).toEqual([0.5, 1 + 2 / 3, 0.25, 0.25, 0.5, 0.25, 0.5, 1.5]);
  expect(
    rows(
      'two hundred grams chicken; one hundred and fifty g rice; a hundred g oats; twenty-five almonds; twenty five raisins; sixteen cherries; forty blueberries; dozen oysters; a dozen eggs; 2 dozen eggs; half a dozen eggs',
    ),
  ).toEqual([
    {
      source: 'two hundred grams chicken',
      amount: { kind: 'measure', unit: 'g', quantity: 200 },
      query: 'chicken',
    },
    {
      source: 'one hundred and fifty g rice',
      amount: { kind: 'measure', unit: 'g', quantity: 150 },
      query: 'rice',
    },
    {
      source: 'a hundred g oats',
      amount: { kind: 'measure', unit: 'g', quantity: 100 },
      query: 'oats',
    },
    {
      source: 'twenty-five almonds',
      amount: { kind: 'count', quantity: 25 },
      query: 'almonds',
    },
    {
      source: 'twenty five raisins',
      amount: { kind: 'count', quantity: 25 },
      query: 'raisins',
    },
    {
      source: 'sixteen cherries',
      amount: { kind: 'count', quantity: 16 },
      query: 'cherries',
    },
    {
      source: 'forty blueberries',
      amount: { kind: 'count', quantity: 40 },
      query: 'blueberries',
    },
    {
      source: 'dozen oysters',
      amount: { kind: 'count', quantity: 12 },
      query: 'oysters',
    },
    {
      source: 'a dozen eggs',
      amount: { kind: 'count', quantity: 12 },
      query: 'eggs',
    },
    {
      source: '2 dozen eggs',
      amount: { kind: 'count', quantity: 24 },
      query: 'eggs',
    },
    {
      source: 'half a dozen eggs',
      amount: { kind: 'count', quantity: 6 },
      query: 'eggs',
    },
  ]);
});

it('[FD-8] converts measures, compound lb/oz, attached units, and preserves brand names', () => {
  expect(
    rows(
      '1,5 kg potatoes; 1,500 g rice; 2 large eggs; 150 g of  rice; 2 gala apples; 2 lemons',
    ).map((item) => ('amount' in item ? [item.amount, item.query] : item.error)),
  ).toEqual([
    [{ kind: 'measure', quantity: 1500, unit: 'g' }, 'potatoes'],
    [{ kind: 'measure', quantity: 1500, unit: 'g' }, 'rice'],
    [{ kind: 'portion', quantity: 2, label: 'large' }, 'eggs'],
    [{ kind: 'measure', quantity: 150, unit: 'g' }, 'rice'],
    [{ kind: 'count', quantity: 2 }, 'gala apples'],
    [{ kind: 'count', quantity: 2 }, 'lemons'],
  ]);
  expect(rows('1,500 g rice', { decimalSeparator: ',' })).toMatchObject([
    { amount: { quantity: 1.5, unit: 'g' } },
  ]);
  expect(
    rows(
      '2 L water; 2 fluid ounces juice; 8 fl. ounces tea; 3 lb. apples; 2 Teaspoons oil; 1 extra large apple',
    ).map((item) => ('amount' in item ? item.amount : null)),
  ).toEqual([
    { kind: 'measure', quantity: 2000, unit: 'ml' },
    { kind: 'measure', quantity: 2, unit: 'floz' },
    { kind: 'measure', quantity: 8, unit: 'floz' },
    { kind: 'measure', quantity: 48, unit: 'oz' },
    { kind: 'portion', quantity: 2, label: 'tsp' },
    { kind: 'portion', quantity: 1, label: 'extra large' },
  ]);
  expect(
    rows('1 lb 2 oz steak; 2 lbs. 4 oz. ground beef; 1.5kg potatoes; 2tbsp honey; 7up; 1 can 7up'),
  ).toEqual([
    {
      source: '1 lb 2 oz steak',
      amount: { kind: 'measure', unit: 'oz', quantity: 18 },
      query: 'steak',
    },
    {
      source: '2 lbs. 4 oz. ground beef',
      amount: { kind: 'measure', unit: 'oz', quantity: 36 },
      query: 'ground beef',
    },
    {
      source: '1.5kg potatoes',
      amount: { kind: 'measure', unit: 'g', quantity: 1500 },
      query: 'potatoes',
    },
    {
      source: '2tbsp honey',
      amount: { kind: 'portion', label: 'tbsp', quantity: 2 },
      query: 'honey',
    },
    { source: '7up', amount: null, query: '7up' },
    {
      source: '1 can 7up',
      amount: { kind: 'portion', label: 'can', quantity: 1 },
      query: '7up',
    },
  ]);
  expect(rows('açaí')).toEqual([{ source: 'açaí', amount: null, query: 'açaí' }]);
});

it('[FD-8] reports line errors and document limits without losing the source', () => {
  expect(
    rows(
      '0 g rice; g; 12 oz.; 1/0 cup milk; -1 egg; -1½ cup oats; 2; twenty; one hundred; 1,0,000 g rice; 100 g of; 1 200 g rice; 1 200g rice; 2-3 eggs; 2−3 eggs; 1/2/3 eggs; 1 lb -2 oz steak; 1 lb 2 g steak',
    ),
  ).toEqual([
    { source: '0 g rice', error: 'invalidQuantity' },
    { source: 'g', error: 'missingFood' },
    { source: '12 oz.', error: 'missingFood' },
    { source: '1/0 cup milk', error: 'invalidQuantity' },
    { source: '-1 egg', error: 'invalidQuantity' },
    { source: '-1½ cup oats', error: 'invalidQuantity' },
    { source: '2', error: 'missingFood' },
    { source: 'twenty', error: 'missingFood' },
    { source: 'one hundred', error: 'missingFood' },
    { source: '1,0,000 g rice', error: 'invalidQuantity' },
    { source: '100 g of', error: 'missingFood' },
    { source: '1 200 g rice', error: 'invalidQuantity' },
    { source: '1 200g rice', error: 'invalidQuantity' },
    { source: '2-3 eggs', error: 'invalidQuantity' },
    { source: '2−3 eggs', error: 'invalidQuantity' },
    { source: '1/2/3 eggs', error: 'invalidQuantity' },
    { source: '1 lb -2 oz steak', error: 'invalidQuantity' },
    { source: '1 lb 2 g steak', error: 'invalidQuantity' },
  ]);
  expect(rows('\n,; . ! ? … \n')).toEqual([]);
  expect(parseFoodLines('a'.repeat(2001))).toEqual({ ok: false, error: 'tooLong' });
  expect(parseFoodLines(Array.from({ length: 51 }, () => 'egg').join(';'))).toEqual({
    ok: false,
    error: 'tooManyItems',
  });
});

it('[FD-8] never throws on arbitrary strings and emits only positive finite quantities', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'binary' }), (text) => {
      const result = parseFoodLines(text);
      if (!result.ok) return;
      for (const item of result.items) {
        if ('error' in item) continue;
        expect(item.query.length).toBeGreaterThan(0);
        if (item.amount) {
          expect(Number.isFinite(item.amount.quantity)).toBe(true);
          expect(item.amount.quantity).toBeGreaterThan(0);
        }
      }
    }),
  );
});

const SLOW_TEST_TIMEOUT_MS = 30_000;
const TIMING_RUNS = 5;

it(
  '[FD-8] stays deterministic and under 50 ms on 2,000-character adversarial inputs',
  () => {
    const adversarial = [
      'Dr. St. 1.5 tsp. 2% milk. '.repeat(80).slice(0, 2000),
      'half and half & salt plus pepper and '.repeat(60).slice(0, 2000),
      '1 g a & '.repeat(250).slice(0, 2000),
      '200g 0% 2 % 7up 99.9% '.repeat(100).slice(0, 2000),
      'nine hundred and ninety-nine and a half dozen 2 lbs. 4 oz. 8 fl. oz. '
        .repeat(30)
        .slice(0, 2000),
      'twenty-'.repeat(290).slice(0, 2000),
      'one hundred and '.repeat(130).slice(0, 2000),
      'a. '.repeat(670).slice(0, 2000),
      '.'.repeat(2000),
      '.'.repeat(1999) + 'x',
    ];
    // Warm up JIT once before measuring worst-case runtime.
    for (const input of adversarial) parseFoodLines(input);

    // The 50 ms ceiling applies to each parse. Each input is timed TIMING_RUNS times and its fastest run
    // counts: a real regression (such as catastrophic regex backtracking) is slow on every run, while a run
    // paused by other test workers is not. A single timing per input flaked when CI ran many workers at once.
    let worstMs = 0;
    for (const input of adversarial) {
      expect(input.length).toBe(2000);
      const first = parseFoodLines(input);
      let fastestMs = Number.POSITIVE_INFINITY;
      for (let run = 0; run < TIMING_RUNS; run += 1) {
        const t0 = Date.now();
        const again = parseFoodLines(input);
        fastestMs = Math.min(fastestMs, Date.now() - t0);
        expect(again).toEqual(first);
      }
      worstMs = Math.max(worstMs, fastestMs);
    }
    expect(worstMs).toBeLessThan(50);
  },
  SLOW_TEST_TIMEOUT_MS,
);
