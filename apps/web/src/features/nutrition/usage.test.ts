import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoodUsage } from '@castiron/core/nutrition';
import {
  getCatalogFoods,
  getMeta,
  getRecords,
  listByDayRange,
  useCatalogStatus,
  useDerived,
  type CastironDb,
} from '@/db';
import { getSearchClient } from './search/client';
import {
  FOOD_USAGE_CALC_VERSION,
  FOOD_USAGE_INPUTS,
  FOOD_USAGE_KEY,
  computeUsage,
  resolveUsage,
  useFoodUsage,
  useResolvedUsage,
} from './usage';

vi.mock('@castiron/core/nutrition', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  catalogLoggable: (food: { id: string }) => ({ name: `catalog ${food.id}` }),
  customLoggable: (food: { id: string }) => ({ name: `custom ${food.id}` }),
  recipeLoggable: (recipe: { id: string; empty?: boolean }) =>
    recipe.empty ? null : { name: `recipe ${recipe.id}` },
  snapshotLoggable: (latest: { name: string }) =>
    latest.name === 'unloggable' ? null : { name: `snapshot ${latest.name}` },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCatalogFoods: vi.fn(),
  getDb: () => ({}),
  getMeta: vi.fn(),
  getRecords: vi.fn(),
  listByDayRange: vi.fn(),
  useCatalogStatus: vi.fn(),
  useDerived: vi.fn(),
}));

const setUsage = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('./search/client', () => ({
  getSearchClient: () => ({ setUsage }),
}));

function row(foodKey: string, name = foodKey): FoodUsage {
  return {
    foodKey,
    count: 1,
    lastUsedAt: 0,
    usual: { unit: 'g', qty: 100 },
    sections: {},
    hours: [],
    latest: { foodKey, source: 'usda', name, brand: null, per: null, portions: [] },
  } as unknown as FoodUsage;
}

beforeEach(() => {
  vi.mocked(getCatalogFoods).mockReset();
  vi.mocked(getRecords).mockReset();
  vi.mocked(listByDayRange).mockReset();
  vi.mocked(useDerived).mockReset();
  vi.mocked(getMeta).mockReset();
  vi.mocked(getMeta).mockResolvedValue(undefined);
  vi.mocked(useCatalogStatus).mockReset();
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'loading',
    release: null,
    source: null,
    resolved: true,
  });
  setUsage.mockClear();
});

describe('nutrition/usage', () => {
  it('reads the last 90 days plus a day of slack on each side', async () => {
    vi.mocked(listByDayRange).mockResolvedValue([]);
    const db = {} as CastironDb;
    const now = new Date(2026, 11, 6, 12).getTime();
    expect(await computeUsage(db, now)).toEqual({});
    expect(listByDayRange).toHaveBeenCalledWith('diaryEntries', '2026-09-06', '2026-12-07', {}, db);
  });

  it('resolves each kind of food and keeps the order', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([{ id: 'usda:1' }, undefined] as never);
    vi.mocked(getRecords).mockImplementation(((table: string) =>
      Promise.resolve(
        table === 'customFoods'
          ? [{ id: 'c1' }, { id: 'c2', archived: true }, undefined]
          : [{ id: 'r1' }, { id: 'r2', empty: true }],
      )) as unknown as typeof getRecords);

    const rows = [
      row('off:9', 'Granola'),
      row('usda:1'),
      row('usda:2', 'Pear'),
      row('custom:c1'),
      row('custom:c2'),
      row('custom:c3'),
      row('recipe:r1'),
      row('recipe:r2'),
      row('upc:123', 'unloggable'),
    ];
    const resolved = await resolveUsage(rows);
    expect(resolved.map((item) => item.food.name)).toEqual([
      'snapshot Granola',
      'catalog usda:1',
      'snapshot Pear',
      'custom c1',
      'recipe r1',
    ]);
    expect(getRecords).toHaveBeenCalledWith('customFoods', ['c1', 'c2', 'c3']);
    expect(getRecords).toHaveBeenCalledWith('recipes', ['r1', 'r2']);
  });

  it('drops catalog foods the stored release no longer has, and stands in snapshots until one is stored', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([{ id: 'usda:1' }, undefined] as never);
    const rows = [row('usda:1'), row('usda:2', 'Pear'), row('upc:5', 'Bar')];
    const names = async (ready?: boolean) =>
      (await resolveUsage(rows, ready)).map((item) => item.food.name);

    expect(await names(true)).toEqual(['catalog usda:1', 'snapshot Bar']);
    expect(await names(false)).toEqual(['catalog usda:1', 'snapshot Pear', 'snapshot Bar']);

    // Without a flag it reads `meta.catalog`.
    expect(await names()).toEqual(['catalog usda:1', 'snapshot Pear', 'snapshot Bar']);
    vi.mocked(getMeta).mockResolvedValue({ release: '2026-12', source: 'fixtures' } as never);
    expect(await names()).toEqual(['catalog usda:1', 'snapshot Bar']);
  });

  it('re-resolves when a catalog becomes stored', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([undefined] as never);
    const rows = [row('usda:2', 'Pear')];
    const { result, rerender } = renderHook(() => useResolvedUsage(rows));
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['snapshot Pear']);
    });
    vi.mocked(useCatalogStatus).mockReturnValue({
      status: 'ready',
      release: 'r',
      source: 'full',
      resolved: true,
    });
    rerender();
    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  it('skips lookups it does not need', async () => {
    expect(await resolveUsage([])).toEqual([]);
    expect(getCatalogFoods).not.toHaveBeenCalled();
    expect(getRecords).not.toHaveBeenCalled();
  });

  it('derives usage and hands the map to the search worker', async () => {
    const value = { 'usda:1': row('usda:1') };
    vi.mocked(useDerived).mockReturnValue({ value } as never);
    const { result } = renderHook(() => useFoodUsage());
    expect(result.current.value).toBe(value);
    expect(useDerived).toHaveBeenCalledWith(
      FOOD_USAGE_KEY,
      FOOD_USAGE_INPUTS,
      FOOD_USAGE_CALC_VERSION,
      expect.any(Function),
    );
    await waitFor(() => {
      expect(setUsage).toHaveBeenCalledWith(value);
    });
    expect(getSearchClient()).toBeDefined();
  });

  it('does not tell the worker before usage is known', () => {
    vi.mocked(useDerived).mockReturnValue({ value: undefined } as never);
    renderHook(() => useFoodUsage());
    expect(setUsage).not.toHaveBeenCalled();
  });

  it('resolves rows as they change, and an empty list when lookups fail', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([{ id: 'usda:1' }] as never);
    const rows = [row('usda:1')];
    const { result, rerender } = renderHook(
      ({ input }: { input: readonly FoodUsage[] | undefined }) => useResolvedUsage(input),
      { initialProps: { input: undefined as readonly FoodUsage[] | undefined } },
    );
    expect(result.current).toBeUndefined();
    rerender({ input: rows });
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:1']);
    });

    vi.mocked(getCatalogFoods).mockRejectedValue(new Error('closed'));
    rerender({ input: [row('usda:2')] });
    await waitFor(() => {
      expect(result.current).toEqual([]);
    });
  });

  // A logged food changes the usage rows. While they resolve again the list must stay on screen: swapping it for the
  // skeleton remounts every + button, and a tap in that moment is lost without a message.
  it('keeps the last list while changed rows resolve', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([{ id: 'usda:1' }] as never);
    const { result, rerender } = renderHook(
      ({ input }: { input: readonly FoodUsage[] }) => useResolvedUsage(input),
      { initialProps: { input: [row('usda:1')] as readonly FoodUsage[] } },
    );
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:1']);
    });

    let finish: (value: never) => void = () => {};
    vi.mocked(getCatalogFoods).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    rerender({ input: [row('usda:2')] });
    expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:1']);

    finish([{ id: 'usda:2' }] as never);
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:2']);
    });
  });

  // Rows go back to `undefined` when the derived cache is wiped. The list kept from before the wipe must not return
  // while the new rows resolve: a tap on it would log a wiped food.
  it('drops the kept list when the rows go away', async () => {
    vi.mocked(getCatalogFoods).mockResolvedValue([{ id: 'usda:1' }] as never);
    const { result, rerender } = renderHook(
      ({ input }: { input: readonly FoodUsage[] | undefined }) => useResolvedUsage(input),
      { initialProps: { input: [row('usda:1')] as readonly FoodUsage[] | undefined } },
    );
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:1']);
    });

    rerender({ input: undefined });
    expect(result.current).toBeUndefined();

    let finish: (value: never) => void = () => {};
    vi.mocked(getCatalogFoods).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    rerender({ input: [row('usda:2')] });
    expect(result.current).toBeUndefined();

    finish([{ id: 'usda:2' }] as never);
    await waitFor(() => {
      expect(result.current?.map((item) => item.food.name)).toEqual(['catalog usda:2']);
    });
  });
});
