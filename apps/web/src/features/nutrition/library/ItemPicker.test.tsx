import { Profiler } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { useCatalogStatus } from '@/db';
import { CATALOG_LOADING_SHORT_TEXT } from '../search/catalogBanner';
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

describe('nutrition/ItemPicker "Food database is loading…" (CATALOG-NOTICE)', () => {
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
  const notice = () => screen.queryByText(CATALOG_LOADING_SHORT_TEXT);
  const result = () => screen.queryByRole('button', { name: new RegExp(chicken.name, 'i') });

  /** Renders the picker; every commit checks that "No foods match" never shows without the notice. */
  function renderWatched() {
    const violations: string[] = [];
    const check = (): void => {
      const empty = screen.queryByText(LIBRARY_COPY.pickerNoResults) !== null;
      if (empty && notice() === null) violations.push('no results without the notice');
      if (result() !== null && notice() !== null) violations.push('results under the notice');
    };
    const view = () => (
      <Profiler id="picker" onRender={check}>
        <ItemPicker {...props} />
      </Profiler>
    );
    const utils = render(view());
    return {
      violations,
      rerender: () => {
        utils.rerender(view());
      },
    };
  }

  it('shows the notice between the box and the answer while the database loads', async () => {
    heldClient();
    render(<ItemPicker {...props} />);
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    const shown = screen.getByRole('status');
    expect(shown).toHaveTextContent(/^Food database is loading…$/);
    await userEvent.type(input, 'chicken');
    const empty = await screen.findByText(LIBRARY_COPY.pickerNoResults);
    expect(input.compareDocumentPosition(shown) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(shown.compareDocumentPosition(empty) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the notice once ready until the answer from the loaded database, then swaps both at once', async () => {
    const { calls, held } = heldClient();
    const { violations, rerender } = renderWatched();
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    await userEvent.type(input, 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();

    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender();
    expect(notice()).toBeInTheDocument();
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    expect(screen.getByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    expect(notice()).toBeInTheDocument();

    act(() => {
      held[0]?.({ query: 'chicken', hits: [chickenHit], total: 1 });
    });
    expect(
      await screen.findByRole('button', { name: new RegExp(chicken.name, 'i') }),
    ).toBeVisible();
    expect(notice()).not.toBeInTheDocument();
    expect(screen.queryByText(LIBRARY_COPY.pickerNoResults)).not.toBeInTheDocument();
    expect(violations).toEqual([]);
  });

  it('drops the notice when the box is cleared, and typing again does not bring it back', async () => {
    const user = userEvent.setup();
    const { calls } = heldClient();
    const { violations, rerender } = renderWatched();
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    await user.type(input, 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender();

    await user.clear(input);
    expect(notice()).not.toBeInTheDocument();
    await user.type(input, 'chicken');
    await waitFor(() => {
      expect(calls.at(-1)).toBe('search chicken');
    });
    expect(notice()).not.toBeInTheDocument();
    expect(screen.queryByText(LIBRARY_COPY.pickerNoResults)).not.toBeInTheDocument();
    expect(violations).toEqual([]);
  });

  it('drops the notice when the search fails, and shows the warning instead', async () => {
    const { calls, held, client } = heldClient();
    const { rerender } = renderWatched();
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    await userEvent.type(input, 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender();
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    client.failed = true;
    act(() => {
      held[0]?.({ query: 'chicken', hits: [], total: 0 });
    });
    expect(await screen.findByText(LIBRARY_COPY.pickerFailed)).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
  });

  it('drops the notice when the search is rejected, and shows the warning instead', async () => {
    const { calls, rejects } = heldClient();
    const { rerender } = renderWatched();
    const input = await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch });
    await userEvent.type(input, 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender();
    await waitFor(() => {
      expect(calls).toHaveLength(2);
    });
    expect(notice()).toBeInTheDocument();
    act(() => {
      rejects[0]?.(new Error('worker lost'));
    });
    expect(await screen.findByText(LIBRARY_COPY.pickerFailed)).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
  });

  it('shows no notice when the database is ready from the start, or before its status is known', async () => {
    vi.mocked(useCatalogStatus).mockReturnValue({ ...ready, status: 'loading', resolved: false });
    heldClient();
    const { rerender } = render(<ItemPicker {...props} />);
    expect(
      await screen.findByRole('searchbox', { name: LIBRARY_COPY.pickerSearch }),
    ).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();

    vi.mocked(useCatalogStatus).mockReturnValue(ready);
    rerender(<ItemPicker {...props} />);
    await userEvent.type(screen.getByRole('searchbox'), 'chicken');
    expect(await screen.findByText(LIBRARY_COPY.pickerNoResults)).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
  });
});
