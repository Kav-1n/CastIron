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

it('[FD-8] accepts vulgar, mixed, slash and dictation fractions', () => {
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
      '½ melon;1 ⅔ cups yogurt;1/4 cup milk;a quarter pear;half a muffin;1 and a half tbsp honey',
    ).map((item) => ('amount' in item ? item.amount?.quantity : null)),
  ).toEqual([0.5, 1 + 2 / 3, 0.25, 0.25, 0.5, 1.5]);
});

it('[FD-8] converts measures and preserves locale commas, named portions and food prefixes', () => {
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
    rows('2 L water; 2 fluid ounces juice; 3 lb. apples; 2 Teaspoons oil; 1 extra large apple').map(
      (item) => ('amount' in item ? item.amount : null),
    ),
  ).toEqual([
    { kind: 'measure', quantity: 2000, unit: 'ml' },
    { kind: 'measure', quantity: 2, unit: 'floz' },
    { kind: 'measure', quantity: 48, unit: 'oz' },
    { kind: 'portion', quantity: 2, label: 'tsp' },
    { kind: 'portion', quantity: 1, label: 'extra large' },
  ]);
  expect(rows('açaí')).toEqual([{ source: 'açaí', amount: null, query: 'açaí' }]);
});

it('[FD-8] reports line errors and document limits without losing the source', () => {
  expect(rows('0 g rice; g; 1/0 cup milk; -1 egg; 2; 1,20,000 g rice; 100 g of')).toEqual([
    { source: '0 g rice', error: 'invalidQuantity' },
    { source: 'g', error: 'missingFood' },
    { source: '1/0 cup milk', error: 'invalidQuantity' },
    { source: '-1 egg', error: 'invalidQuantity' },
    { source: '2', error: 'missingFood' },
    { source: '1,20,000 g rice', error: 'invalidQuantity' },
    { source: '100 g of', error: 'missingFood' },
  ]);
  expect(rows('\n,; \n')).toEqual([]);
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
