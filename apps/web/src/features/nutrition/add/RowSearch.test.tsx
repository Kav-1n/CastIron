import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { useCatalogStatus } from '@/db';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { noMatchText } from './multiAdd';
import { RowSearch } from './RowSearch';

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

const CANDIDATE = `Use ${chicken.name} for line 1`;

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
  row: 1,
  initialQuery: 'chicken',
  energyUnit: 'kcal' as const,
  numbersLight: false,
  onPick: vi.fn(),
  onCancel: vi.fn(),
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

describe('nutrition/RowSearch (K65)', () => {
  it('asks again when the catalog becomes ready, so a row typed while it loaded gets its candidates', async () => {
    const calls: string[] = [];
    setSearchClientForTests(fakeClient(calls));

    const { rerender } = render(<RowSearch {...props} />);
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(calls).toEqual(['search chicken']);

    // The catalog commits: the status turns ready with a release. Nothing is typed.
    vi.mocked(useCatalogStatus).mockReturnValue({
      status: 'ready',
      release: '2026.10',
      source: 'full',
      resolved: true,
    });
    rerender(<RowSearch {...props} />);

    expect(await screen.findByRole('button', { name: CANDIDATE })).toBeInTheDocument();
    expect(screen.queryByText(noMatchText('chicken'))).not.toBeInTheDocument();
    // The re-read comes before the second search.
    expect(calls).toEqual(['search chicken', 'refresh', 'search chicken']);
  });
});
