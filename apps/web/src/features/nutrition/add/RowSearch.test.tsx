import { Profiler } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { useCatalogStatus } from '@/db';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { noMatchText } from './multiAdd';
import { ROW_SEARCH_UNAVAILABLE_TEXT, RowSearch } from './RowSearch';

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

describe('nutrition/RowSearch reports answers from loading (CATALOG-NOTICE)', () => {
  type Answer = { query: string; hits: SearchHit[]; total: number };
  /** A client whose first search answers empty and whose later searches wait for `held`. */
  function heldClient() {
    const calls: string[] = [];
    const held: ((answer: Answer) => void)[] = [];
    const rejects: ((error: Error) => void)[] = [];
    const client: { -readonly [K in keyof SearchClient]: SearchClient[K] } = {
      ready: () => Promise.resolve(1),
      search: vi.fn((query: string) => {
        calls.push(`search ${query}`);
        if (calls.length === 1) return Promise.resolve({ query, hits: [], total: 0 });
        return new Promise<Answer>((resolve, reject) => {
          held.push(resolve);
          rejects.push(reject);
        });
      }),
      matchLines: () => Promise.resolve([]),
      setUsage: () => Promise.resolve(),
      refresh: () => Promise.resolve(true),
      failed: false,
      dispose: () => undefined,
    };
    setSearchClientForTests(client);
    return { calls, held, rejects, client };
  }
  const ready = {
    status: 'ready' as const,
    release: '2026.10',
    source: 'full',
    resolved: true,
  };

  it('reports the answer from loading with it, and the answer from the loaded catalog with it', async () => {
    const { calls, held } = heldClient();
    const reports: boolean[] = [];
    // Every commit: the reports so far must match what is on screen (the parent's notice follows the last report).
    const violations: string[] = [];
    const onAnswerFromLoading = (fromLoading: boolean): void => {
      reports.push(fromLoading);
    };
    const check = (): void => {
      const noMatch = screen.queryByText(noMatchText('chicken')) !== null;
      const candidate = screen.queryByRole('button', { name: CANDIDATE }) !== null;
      if (noMatch && reports.at(-1) !== true) violations.push('no match without a report');
      if (candidate && reports.at(-1) !== false)
        violations.push('candidate under a loading report');
    };
    const view = () => (
      <Profiler id="row" onRender={check}>
        <RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />
      </Profiler>
    );
    const { rerender } = render(view());
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(reports).toEqual([true]);

    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender(view());
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    // Held: the old answer stays, and so does its report.
    expect(screen.getByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(reports).toEqual([true]);

    act(() => {
      held[0]?.({ query: 'chicken', hits: [chickenHit], total: 1 });
    });
    expect(await screen.findByRole('button', { name: CANDIDATE })).toBeInTheDocument();
    expect(reports).toEqual([true, false]);
    expect(violations).toEqual([]);
  });

  it('reports false when the box is emptied, and forgets the answer from loading', async () => {
    const user = userEvent.setup();
    const { calls } = heldClient();
    const onAnswerFromLoading = vi.fn();
    const { rerender } = render(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);

    await user.clear(screen.getByRole('searchbox', { name: 'Search for line 1' }));
    expect(onAnswerFromLoading).toHaveBeenLastCalledWith(false);
    await user.type(screen.getByRole('searchbox', { name: 'Search for line 1' }), 'chicken');
    await waitFor(() => {
      expect(calls.at(-1)).toBe('search chicken');
    });
    // The new search is held: the "No match" from loading does not come back on its own.
    expect(screen.queryByText(noMatchText('chicken'))).not.toBeInTheDocument();
    expect(onAnswerFromLoading).toHaveBeenLastCalledWith(false);
  });

  it('reports false when the search fails', async () => {
    const { calls, held, client } = heldClient();
    const onAnswerFromLoading = vi.fn();
    const { rerender } = render(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    client.failed = true;
    act(() => {
      held[0]?.({ query: 'chicken', hits: [], total: 0 });
    });
    expect(await screen.findByText(ROW_SEARCH_UNAVAILABLE_TEXT)).toBeInTheDocument();
    expect(onAnswerFromLoading).toHaveBeenLastCalledWith(false);
  });

  it('reports false when the search is rejected', async () => {
    const { calls, rejects } = heldClient();
    const onAnswerFromLoading = vi.fn();
    const { rerender } = render(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(onAnswerFromLoading).toHaveBeenLastCalledWith(true);
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    act(() => {
      rejects[0]?.(new Error('worker lost'));
    });
    expect(await screen.findByText(ROW_SEARCH_UNAVAILABLE_TEXT)).toBeInTheDocument();
    expect(onAnswerFromLoading).toHaveBeenLastCalledWith(false);
  });

  it('reports false for an answer asked under a loaded catalog, or before the status is known', async () => {
    vi.mocked(useCatalogStatus).mockReturnValue({ ...ready, status: 'loading', resolved: false });
    heldClient();
    const onAnswerFromLoading = vi.fn();
    render(<RowSearch {...props} onAnswerFromLoading={onAnswerFromLoading} />);
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(onAnswerFromLoading).toHaveBeenCalledExactlyOnceWith(false);
  });
});
