import { describe, expect, it } from 'vitest';
import { listItems } from './useLibrary';

interface Row {
  readonly name: string;
  readonly archived: boolean;
  readonly brand?: string | null;
}

const rows: Row[] = [
  { name: 'Zucchini bread', archived: false, brand: null },
  { name: 'Apple pie', archived: false, brand: 'Grandma' },
  { name: 'Old chili', archived: true, brand: null },
  { name: 'banana loaf', archived: false },
];

describe('listItems', () => {
  it('hides archived items unless asked and sorts by name', () => {
    expect(listItems(rows, '', false).map((r) => r.name)).toEqual([
      'Apple pie',
      'banana loaf',
      'Zucchini bread',
    ]);
    expect(listItems(rows, '', true).map((r) => r.name)).toEqual([
      'Apple pie',
      'banana loaf',
      'Old chili',
      'Zucchini bread',
    ]);
  });

  it('matches name or brand, ignoring case and surrounding spaces', () => {
    expect(listItems(rows, '  BREAD ', false).map((r) => r.name)).toEqual(['Zucchini bread']);
    expect(listItems(rows, 'grand', false).map((r) => r.name)).toEqual(['Apple pie']);
  });

  it('applies the search to archived items only when they are shown', () => {
    expect(listItems(rows, 'chili', false)).toEqual([]);
    expect(listItems(rows, 'chili', true)).toHaveLength(1);
  });

  it('does not change its input', () => {
    const copy = [...rows];
    listItems(rows, '', true);
    expect(rows).toEqual(copy);
  });
});
