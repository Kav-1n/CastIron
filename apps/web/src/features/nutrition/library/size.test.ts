import { describe, expect, it } from 'vitest';
import { MAX_RECORD_BYTES, type SnapshotItem } from '@castiron/core/schema';
import { canonicalByteLength, initialClock, stamp } from '@castiron/core/sync';
import { fitsRecord } from './size';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const MEAL_ID = uuid(900);

function item(n: number, nameLength: number): SnapshotItem {
  return {
    id: uuid(n),
    foodKey: `usda:${String(n)}`,
    source: 'catalog',
    name: 'n'.repeat(nameLength),
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    resolvedQty: 100,
    portions: Array.from({ length: 20 }, (_, i) => ({
      label: `${String(i).padStart(2, '0')}${'p'.repeat(97)}`,
      amount: 10 + i,
    })),
    totals: { energyKcal: 100 },
  } as unknown as SnapshotItem;
}

function meal(items: readonly SnapshotItem[]) {
  return { id: MEAL_ID, name: 'Big meal', sectionHint: null, archived: false, items: [...items] };
}

/** The stamped size, measured the way the write path measures it. */
function sizeOf(items: readonly SnapshotItem[]): number {
  const fields = meal(items);
  const probe = { ...fields, items: [...fields.items] };
  const { record } = stamp(
    'savedMeals',
    null,
    probe as never,
    initialClock('0000000000000000'),
    '0000000000000000',
    Date.now(),
  );
  return canonicalByteLength(record);
}

/** Items (each with 20 long portions) whose stamped record is exactly `target` bytes, padded through the names. */
function itemsOfSize(target: number): SnapshotItem[] {
  let count = 1;
  while (sizeOf(Array.from({ length: count }, (_, i) => item(i + 1, 1))) < target - 2000)
    count += 1;
  const items = Array.from({ length: count }, (_, i) => item(i + 1, 1));
  let remaining = target - sizeOf(items);
  for (let i = 0; remaining > 0; i = (i + 1) % count) {
    const current = items.at(i);
    if (!current || current.name.length >= 200) continue;
    items[i] = { ...current, name: `${current.name}n` };
    remaining -= 1;
  }
  return items;
}

describe('fitsRecord', () => {
  it('allows exactly MAX_RECORD_BYTES and refuses one byte more', () => {
    expect(MAX_RECORD_BYTES).toBe(40_960);
    const exact = itemsOfSize(MAX_RECORD_BYTES);
    expect(sizeOf(exact)).toBe(40_960);
    expect(fitsRecord('savedMeals', meal(exact) as never)).toBe(true);

    const over = [...exact];
    const first = over[0];
    if (!first) throw new Error('no items');
    over[0] = { ...first, name: `${first.name}n` };
    expect(() => sizeOf(over)).toThrow(/too large|large|bytes/iu);
    expect(fitsRecord('savedMeals', meal(over) as never)).toBe(false);
  });

  it('fits an ordinary record', () => {
    expect(fitsRecord('savedMeals', meal([item(1, 10)]) as never)).toBe(true);
  });

  it('leaves other stamping problems to the write path', () => {
    expect(fitsRecord('savedMeals', { id: MEAL_ID } as never)).toBe(true);
  });
});
