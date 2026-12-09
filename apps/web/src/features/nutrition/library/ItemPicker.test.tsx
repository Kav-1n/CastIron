import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { useCatalogStatus } from '@/db';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { LIBRARY_COPY } from './copy';
import { ItemPicker } from './ItemPicker';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCatalogStatus: vi.fn(),
}));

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

const chickenHit = {
  kind: 'catalog',
  id: chicken.foodKey,
  food: chicken,
  category: 'Poultry',
  score: 1,
} as unknown as SearchHit;

function fakeClient(calls: string[]): SearchClient {
  // The index is empty until the catalog's rows are re-read; the refresh is what fills it.
  let indexed = false;
  const search = vi.fn((query: string) => {
    calls.push(`search ${query}`);
    return Promise.resolve(
      indexed ? { query, hits: [chickenHit], total: 1 } : { query, hits: [], total: 0 },
    );
  });
  const refresh = vi.fn(() => {
    calls.push('refresh');
    indexed = true;
    return Promise.resolve(true);
  });
  return {
    ready: () => Promise.resolve(1),
    search,
    matchLines: () => Promise.resolve([]),
    setUsage: () => Promise.resolve(),
    refresh,
    failed: false,
    dispose: () => undefined,
  };
}

const props = {
  isOpen: true,
  onOpenChange: vi.fn(),
  title: LIBRARY_COPY.pickerTitleIngredient,
  energyUnit: 'kcal' as const,
  numbersLight: false,
  editing: null,
  onSubmit: vi.fn(),
};

beforeEach(() => {
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'loading',
    release: null,
    source: null,
    resolved: true,
  });
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
});

describe('nutrition/ItemPicker (K65 r-4)', () => {
  it('asks again when the catalog becomes ready, so a query typed while it loaded gets its candidates', async () => {
    const calls: string[] = [];
    setSearchClientForTests(fakeClient(calls));

    const { rerender } = render(<ItemPicker {...props} />);
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    await userEvent.type(input, 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    expect(calls).toEqual(['search chicken']);

    // The catalog commits: the status turns ready with a release. Nothing is typed.
    vi.mocked(useCatalogStatus).mockReturnValue({
      status: 'ready',
      release: '2026.10',
      source: 'full',
      resolved: true,
    });
    rerender(<ItemPicker {...props} />);

    expect(
      await screen.findByRole('button', { name: new RegExp(chicken.name, 'i') }),
    ).toBeInTheDocument();
    expect(screen.queryByText(LIBRARY_COPY.pickerNoResults)).not.toBeInTheDocument();
    // The re-read comes before the second search.
    expect(calls).toEqual(['search chicken', 'refresh', 'search chicken']);
  });
});
