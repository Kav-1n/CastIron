import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable, type FoodUsage } from '@castiron/core/nutrition';
import type { CustomFood, SavedMeal } from '@castiron/core/schema';
import {
  defaultSettings,
  listCustomFoods,
  listRecipes,
  listSavedMeals,
  putMany,
  useCatalogStatus,
  useSettings,
  type SettingsValue,
} from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { announcePolite, pushToast } from '@/ui/Toast';
import { emitDiaryCommand } from '../commandChannel';
import {
  createSearchClient,
  setSearchClientForTests,
  type SearchClient,
  type SearchHit,
} from '../search/client';
import { useFoodUsage, useResolvedUsage, type ResolvedUsage } from '../usage';
import {
  AddFoodPage,
  AddFoodRoute,
  CATALOG_LOADING_TEXT,
  QUERY_URL_DELAY_MS,
  SEARCH_DEBOUNCE_MS,
  SEARCH_UNAVAILABLE_TEXT,
  USAGE_ERROR_TEXT,
  foundText,
  noMatchesText,
} from './AddFoodPage';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
/** The router location state `useLocation` returns. */
const routerState = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));

/** The `href` of the last `navigate({ href })` call, or an empty string. */
function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: routerState.current };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useCatalogStatus: vi.fn(),
  listCustomFoods: vi.fn(() => Promise.resolve([])),
  listRecipes: vi.fn(() => Promise.resolve([])),
  listSavedMeals: vi.fn(() => Promise.resolve([])),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

vi.mock('../usage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFoodUsage: vi.fn(),
  useResolvedUsage: vi.fn(),
}));

const DAY = todayDay();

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

const mealHit = {
  kind: 'meal',
  id: 'meal:m1',
  meal: {
    id: 'm1',
    name: 'Usual breakfast',
    items: [
      {
        foodKey: chicken.foodKey,
        source: 'usda',
        name: chicken.name,
        brand: null,
        qty: 100,
        unit: 'g',
        portionLabel: null,
        per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165 } },
        resolvedQty: 100,
        portions: [],
        totals: { energyKcal: 165 },
      },
    ],
    sectionHint: null,
  },
  score: 0.5,
} as unknown as SearchHit;

let settings: SettingsValue;
let resolved: ResolvedUsage[] | undefined;
let searchMock: ReturnType<typeof vi.fn>;
let matchMock: ReturnType<typeof vi.fn>;

function usageRow(count: number): FoodUsage {
  return {
    foodKey: chicken.foodKey,
    count,
    lastUsedAt: Date.now() - 86_400_000,
    usual: { qty: 150, unit: 'g', portionLabel: null },
    sections: {},
    hours: Array.from({ length: 24 }, (_, hour) => (hour === 12 ? count : 0)),
    latest: {
      foodKey: chicken.foodKey,
      source: 'usda',
      name: chicken.name,
      brand: null,
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165 } },
      portions: [],
    },
  } as unknown as FoodUsage;
}

async function expectAccessible(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    // jsdom has no layout, so colours can't be computed here; the Playwright axe suites check contrast.
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => v.id)).toEqual([]);
}

beforeEach(() => {
  settings = defaultSettings();
  resolved = [];
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'ready',
  } as unknown as ReturnType<typeof useCatalogStatus>);
  vi.mocked(useFoodUsage).mockReturnValue({ value: {} } as unknown as ReturnType<
    typeof useFoodUsage
  >);
  vi.mocked(useResolvedUsage).mockImplementation(() => resolved);
  searchMock = vi.fn((query: string) =>
    Promise.resolve(
      query === 'zzz'
        ? { query, hits: [], total: 0 }
        : { query, hits: [chickenHit, mealHit], total: 2 },
    ),
  );
  matchMock = vi.fn((queries: readonly string[]) =>
    Promise.resolve(queries.map((query) => (query.includes('chicken') ? chickenHit : null))),
  );
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: searchMock as unknown as SearchClient['search'],
    matchLines: matchMock as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => Promise.resolve(true),
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
  navigateMock.mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(pushToast).mockClear();
  vi.mocked(announcePolite).mockClear();
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  routerState.current = {};
});

describe('nutrition/AddFoodPage search', () => {
  it('logs from a row without rendering the page again before the write (PERF-START)', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{}} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'chicken');
    expect(await screen.findByText(foundText(2))).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Search results' });
    // A write that stays open, so only what the tap itself causes is counted. `useSettings` runs on every page render.
    const open = () => new Promise<never>(() => undefined);
    vi.mocked(putMany).mockImplementationOnce(open).mockImplementationOnce(open);

    for (const name of [/^Log 1 breast Chicken/, /^Log saved meal Usual breakfast/]) {
      const button = within(list).getByRole('button', { name });
      act(() => {
        button.focus();
      });
      const renders = vi.mocked(useSettings).mock.calls.length;
      await user.keyboard('{Enter}');
      expect(vi.mocked(useSettings).mock.calls.length).toBe(renders);
    }
    expect(putMany).toHaveBeenCalledTimes(2);
  });

  it('searches locally, announces the count and logs a food in one tap', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AddFoodPage day={DAY} search={{ section: settings.diary.sections[1]?.id ?? '' }} />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Add to Lunch');
    await user.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'chicken');
    expect(await screen.findByText(foundText(2))).toBeInTheDocument();
    expect(announcePolite).toHaveBeenCalledWith(foundText(2));
    const list = screen.getByRole('list', { name: 'Search results' });
    await expectAccessible(container);

    await user.click(within(list).getByRole('button', { name: /^Log 1 breast Chicken/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(putMany).mock.calls[0]?.[0]).toHaveLength(1);

    await user.click(within(list).getByRole('button', { name: /^Log saved meal Usual breakfast/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(2);
    });
  });

  it('sets flags.checkLabel per snapshot when logging a saved meal with an implausible Open Food Facts item', async () => {
    const implausibleMealHit = {
      kind: 'meal',
      id: 'meal:m-check',
      meal: {
        id: 'm-check',
        name: 'Shaky label meal',
        items: [
          {
            foodKey: 'off:0012345678905',
            source: 'off',
            name: 'Implausible snack',
            brand: 'SnackCo',
            qty: 100,
            unit: 'g',
            portionLabel: null,
            per: { amount: 100, unit: 'g', nutrients: { energyKcal: 1200 } },
            resolvedQty: 100,
            portions: [],
            totals: { energyKcal: 1200 },
          },
          {
            foodKey: chicken.foodKey,
            source: 'usda',
            name: chicken.name,
            brand: null,
            qty: 100,
            unit: 'g',
            portionLabel: null,
            per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165 } },
            resolvedQty: 100,
            portions: [],
            totals: { energyKcal: 165 },
          },
        ],
        sectionHint: null,
      },
      score: 1,
    } as unknown as SearchHit;

    searchMock.mockResolvedValue({ query: 'shaky', hits: [implausibleMealHit], total: 1 });
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ section: settings.diary.sections[1]?.id ?? '' }} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'shaky');
    const list = await screen.findByRole('list', { name: 'Search results' });
    await user.click(
      within(list).getByRole('button', { name: /^Log saved meal Shaky label meal/ }),
    );
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const writes = vi.mocked(putMany).mock.calls[0]?.[0] as
      | readonly { readonly record: { readonly flags?: { readonly checkLabel?: boolean } } }[]
      | undefined;
    expect(writes).toHaveLength(2);
    expect(writes?.[0]?.record.flags?.checkLabel).toBe(true);
    expect(writes?.[1]?.record.flags?.checkLabel).toBe(false);
  });

  it('shows no matches with a quick add way out, and the catalog-loading note', async () => {
    vi.mocked(useCatalogStatus).mockReturnValue({
      status: 'loading',
    } as unknown as ReturnType<typeof useCatalogStatus>);
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ q: 'zzz' }} />);
    expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
    expect(await screen.findByText(noMatchesText('zzz'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    expect(lastHref()).toContain('tab=quick');
  });

  it('asks again when the catalog becomes ready, so a query typed while it loaded gets its results (K65)', async () => {
    const calls: string[] = [];
    const catalog = { current: { status: 'loading', release: null } as Record<string, unknown> };
    vi.mocked(useCatalogStatus).mockImplementation(
      () => catalog.current as unknown as ReturnType<typeof useCatalogStatus>,
    );
    // The index is empty until the catalog's rows are in; the re-read is what fills it.
    let indexed = false;
    const answer = vi.fn((query: string) => {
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
    setSearchClientForTests({
      ready: () => Promise.resolve(1),
      search: answer as unknown as SearchClient['search'],
      matchLines: matchMock as unknown as SearchClient['matchLines'],
      setUsage: () => Promise.resolve(),
      refresh,
      failed: false,
      dispose: () => undefined,
    });

    const { rerender } = render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
    expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
    expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
    expect(calls).toEqual(['search chicken']);
    expect(announcePolite).toHaveBeenCalledTimes(1);
    expect(announcePolite).toHaveBeenLastCalledWith(noMatchesText('chicken'));

    // The catalog commits: the status turns ready with a release. Nothing is typed.
    catalog.current = { status: 'ready', release: '2026.10' };
    rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);

    const list = await screen.findByRole('list', { name: 'Search results' });
    expect(within(list).getByText(chicken.name)).toBeInTheDocument();
    expect(screen.queryByText(noMatchesText('chicken'))).not.toBeInTheDocument();
    expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
    // The re-read comes before the second search, and the new answer is announced once.
    expect(calls).toEqual(['search chicken', 'refresh', 'search chicken']);
    expect(announcePolite).toHaveBeenCalledTimes(2);
    expect(announcePolite).toHaveBeenLastCalledWith(foundText(1));

    // A rerender with the same catalog does not ask again.
    rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(calls).toHaveLength(3);
  });

  describe('FIX-SEARCH-STALE: the loading banner stays until the answer asked under the loaded catalog lands', () => {
    type Answer = { query: string; hits: SearchHit[]; total: number };
    /** A client whose first search answers empty and whose later searches wait for `release`. */
    function heldClient() {
      const calls: string[] = [];
      const held: ((answer: Answer) => void)[] = [];
      const client = {
        ready: () => Promise.resolve(1),
        search: vi.fn((query: string) => {
          calls.push(`search ${query}`);
          if (calls.filter((c) => c.startsWith('search')).length === 1) {
            return Promise.resolve({ query, hits: [], total: 0 });
          }
          return new Promise<Answer>((resolve) => {
            held.push(resolve);
          });
        }) as unknown as SearchClient['search'],
        matchLines: matchMock as unknown as SearchClient['matchLines'],
        setUsage: () => Promise.resolve(),
        refresh: vi.fn(() => {
          calls.push('refresh');
          return Promise.resolve(true);
        }),
        failed: false,
        dispose: () => undefined,
      };
      setSearchClientForTests(client);
      return { calls, held, client };
    }
    function catalogAt(status: 'loading' | 'ready') {
      const catalog = {
        current: { status, release: status === 'ready' ? '2026.10' : null } as Record<
          string,
          unknown
        >,
      };
      vi.mocked(useCatalogStatus).mockImplementation(
        () => catalog.current as unknown as ReturnType<typeof useCatalogStatus>,
      );
      return catalog;
    }
    const searches = (calls: readonly string[]) =>
      calls.filter((c) => c.startsWith('search')).length;

    it('keeps "No local matches" under the banner until the new answer, then swaps both at once', async () => {
      const { calls, held } = heldClient();
      const catalog = catalogAt('loading');
      const { rerender } = render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();

      catalog.current = { status: 'ready', release: '2026.10' };
      rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      // Ready, before and while the re-run is held: the old answer never shows without the banner.
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
      await waitFor(() => {
        expect(searches(calls)).toBe(2);
      });
      expect(calls).toEqual(['search chicken', 'refresh', 'search chicken']);
      expect(screen.getByText(noMatchesText('chicken'))).toBeInTheDocument();
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();

      act(() => {
        held[0]?.({ query: 'chicken', hits: [chickenHit], total: 1 });
      });
      const list = await screen.findByRole('list', { name: 'Search results' });
      expect(within(list).getByText(chicken.name)).toBeInTheDocument();
      expect(screen.queryByText(noMatchesText('chicken'))).not.toBeInTheDocument();
      expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
      expect(announcePolite).toHaveBeenLastCalledWith(foundText(1));
    });

    it('drops the banner when the re-run fails, and shows the search warning instead', async () => {
      const { calls, held, client } = heldClient();
      const catalog = catalogAt('loading');
      const { rerender } = render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
      catalog.current = { status: 'ready', release: '2026.10' };
      rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      await waitFor(() => {
        expect(searches(calls)).toBe(2);
      });
      client.failed = true;
      act(() => {
        held[0]?.({ query: 'chicken', hits: [], total: 0 });
      });
      expect(await screen.findByText(SEARCH_UNAVAILABLE_TEXT)).toBeInTheDocument();
      expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
    });

    it('drops the banner when the box is cleared, and typing again does not bring it back', async () => {
      const user = userEvent.setup();
      const { calls } = heldClient();
      const catalog = catalogAt('loading');
      const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
      const box = screen.getByRole('searchbox', { name: 'Search foods' });
      await user.type(box, 'chicken');
      expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
      catalog.current = { status: 'ready', release: '2026.10' };
      rerender(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();

      await user.clear(box);
      expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
      await user.type(box, 'rice');
      await waitFor(() => {
        expect(calls.at(-1)).toBe('search rice');
      });
      expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
    });

    it('changes nothing while the catalog is still loading', async () => {
      heldClient();
      catalogAt('loading');
      render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
      expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
      expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
    });

    describe('an answer from loading never outlives its query (fix round M1)', () => {
      /** After the catalog is ready and the same query is asked again (held): no banner, no old empty answer. */
      async function expectFreshAsk(calls: readonly string[]): Promise<void> {
        await waitFor(() => {
          expect(searches(calls)).toBe(2);
        });
        expect(calls.at(-1)).toBe('search chicken');
        expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
        expect(screen.queryByText(noMatchesText('chicken'))).not.toBeInTheDocument();
      }

      it('clearing the box while loading', async () => {
        const user = userEvent.setup();
        const { calls } = heldClient();
        const catalog = catalogAt('loading');
        const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
        const box = screen.getByRole('searchbox', { name: 'Search foods' });
        await user.type(box, 'chicken');
        expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();

        await user.clear(box);
        catalog.current = { status: 'ready', release: '2026.10' };
        rerender(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
        await user.type(box, 'chicken');
        await expectFreshAsk(calls);
      });

      it('tapping Quick add while loading', async () => {
        const user = userEvent.setup();
        const { calls } = heldClient();
        const catalog = catalogAt('loading');
        const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
        const box = screen.getByRole('searchbox', { name: 'Search foods' });
        await user.type(box, 'chicken');
        expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Quick add' }));
        expect(lastHref()).toContain('tab=quick');
        rerender(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
        catalog.current = { status: 'ready', release: '2026.10' };
        rerender(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
        await user.type(box, 'chicken');
        await expectFreshAsk(calls);
      });

      it('switching tabs while loading', async () => {
        const user = userEvent.setup();
        const { calls } = heldClient();
        const catalog = catalogAt('loading');
        const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
        const box = screen.getByRole('searchbox', { name: 'Search foods' });
        await user.type(box, 'chicken');
        expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();

        await user.click(screen.getByRole('tab', { name: 'Recent' }));
        expect(lastHref()).toContain('tab=recent');
        rerender(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
        catalog.current = { status: 'ready', release: '2026.10' };
        rerender(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
        await user.type(box, 'chicken');
        await expectFreshAsk(calls);
      });

      it('a URL query cleared by Back while loading, then restored by Forward', async () => {
        const { calls } = heldClient();
        const catalog = catalogAt('loading');
        const { rerender } = render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
        expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();

        rerender(<AddFoodPage day={DAY} search={{}} />);
        catalog.current = { status: 'ready', release: '2026.10' };
        rerender(<AddFoodPage day={DAY} search={{}} />);
        rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
        await expectFreshAsk(calls);
      });
    });

    it('does not ask again or announce again when the catalog fails to load (fix round N1)', async () => {
      const { calls } = heldClient();
      const catalog = catalogAt('loading');
      const { rerender } = render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      expect(await screen.findByText(noMatchesText('chicken'))).toBeInTheDocument();
      expect(announcePolite).toHaveBeenCalledTimes(1);

      catalog.current = { status: 'error', release: null };
      rerender(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
      // Longer than the search debounce, so a second run would have started.
      await act(async () => {
        await new Promise((resolve) => {
          window.setTimeout(resolve, 3 * SEARCH_DEBOUNCE_MS);
        });
      });
      expect(calls).toEqual(['search chicken']);
      expect(announcePolite).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
    });
  });

  it('does not re-read the catalog when it was ready for the first search', async () => {
    vi.mocked(useCatalogStatus).mockReturnValue({
      status: 'ready',
      release: '2026.10',
    } as unknown as ReturnType<typeof useCatalogStatus>);
    const refresh = vi.fn(() => Promise.resolve(true));
    setSearchClientForTests({
      ready: () => Promise.resolve(1),
      search: searchMock as unknown as SearchClient['search'],
      matchLines: matchMock as unknown as SearchClient['matchLines'],
      setUsage: () => Promise.resolve(),
      refresh,
      failed: false,
      dispose: () => undefined,
    });
    render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
    expect(await screen.findByRole('list', { name: 'Search results' })).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('warns when the search worker fails, instead of claiming no matches', async () => {
    // The real client: a worker that can't start makes it answer with an empty result and set `failed`.
    setSearchClientForTests(
      createSearchClient(() => {
        throw new Error('no worker');
      }),
    );
    render(<AddFoodPage day={DAY} search={{ q: 'oats' }} />);
    expect(await screen.findByText(SEARCH_UNAVAILABLE_TEXT)).toBeInTheDocument();
    expect(screen.queryByText(noMatchesText('oats'))).not.toBeInTheDocument();
  });

  it('stays quiet when a newer query replaced this one', async () => {
    searchMock.mockResolvedValue(null);
    render(<AddFoodPage day={DAY} search={{ q: 'oats' }} />);
    await waitFor(() => {
      expect(searchMock).toHaveBeenCalled();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(SEARCH_UNAVAILABLE_TEXT)).not.toBeInTheDocument();
    expect(screen.queryByText(noMatchesText('oats'))).not.toBeInTheDocument();
  });

  it('writes the typed query to the URL, keeps it across tabs and follows a new q', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
    await user.type(screen.getByRole('searchbox', { name: 'Search foods' }), 'rice ');
    await waitFor(
      () => {
        expect(lastHref()).toBe(`/food/${DAY}/add?q=rice&tab=search`);
      },
      { timeout: QUERY_URL_DELAY_MS * 5 },
    );
    // The router answers with the new q; the box keeps what was typed, trailing space included.
    rerender(<AddFoodPage day={DAY} search={{ tab: 'search', q: 'rice' }} />);
    expect(screen.getByRole('searchbox', { name: 'Search foods' })).toHaveValue('rice ');

    await user.click(screen.getByRole('tab', { name: 'Mine' }));
    expect(lastHref()).toBe(`/food/${DAY}/add?q=rice&tab=mine`);

    // Back/forward or a link brings another q: the box shows it.
    rerender(<AddFoodPage day={DAY} search={{ tab: 'search', q: 'oats' }} />);
    expect(screen.getByRole('searchbox', { name: 'Search foods' })).toHaveValue('oats');
  });

  it('follows a new section while it stays open, and closes a picker opened for the old one', async () => {
    const [breakfast, lunch, dinner] = settings.diary.sections;
    if (!breakfast || !lunch || !dinner) throw new Error('default sections missing');
    const user = userEvent.setup();
    const { rerender } = render(
      <AddFoodPage day={DAY} search={{ section: breakfast.id, q: 'chicken' }} />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Add to Breakfast');
    const list = await screen.findByRole('list', { name: 'Search results' });
    const [row] = within(list).getAllByRole('button', { name: /Chicken breast, grilled/ });
    if (!row) throw new Error('no Chicken breast row');
    await user.click(row);
    expect(await screen.findByRole('form', { name: /^Serving of/ })).toBeInTheDocument();

    rerender(<AddFoodPage day={DAY} search={{ section: dinner.id, q: 'chicken' }} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Add to Dinner');
    expect(screen.queryByRole('form', { name: /^Serving of/ })).not.toBeInTheDocument();
    const again = await screen.findByRole('list', { name: 'Search results' });
    await user.click(within(again).getByRole('button', { name: /^Log 1 breast Chicken/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(JSON.stringify(vi.mocked(putMany).mock.calls[0]?.[0])).toContain(dinner.id);
  });

  it('opens the serving picker from a row and adds the chosen amount', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ q: 'chicken' }} />);
    const list = await screen.findByRole('list', { name: 'Search results' });
    const [row] = within(list).getAllByRole('button', { name: /Chicken breast, grilled/ });
    if (!row) throw new Error('no Chicken breast row');
    await user.click(row);
    const form = await screen.findByRole('form', { name: 'Serving of Chicken breast, grilled' });
    await user.click(within(form).getByRole('button', { name: /^Add to / }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('form', { name: /^Serving of/ })).not.toBeInTheDocument();
    });
  });

  it('closes back to the diary or the return path, and the focus command focuses search', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
    act(() => {
      emitDiaryCommand('focusSearch');
    });
    expect(navigateMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ href: `/food/${DAY}/add?tab=search`, replace: true }),
    );
    await user.click(screen.getByRole('button', { name: 'Close Add food' }));
    expect(navigateMock).toHaveBeenLastCalledWith({ href: `/food/${DAY}` });
    unmount();
    render(<AddFoodPage day={addDays(DAY, -1)} search={{ returnTo: '/food/2026-12-01' }} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('·');
    await user.click(screen.getByRole('button', { name: 'Close Add food' }));
    expect(navigateMock).toHaveBeenLastCalledWith({ href: '/food/2026-12-01' });
  });
});

describe('nutrition/AddFoodPage tabs', () => {
  it('switches tabs through the URL', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{}} />);
    await user.click(screen.getByRole('tab', { name: 'Mine' }));
    expect(navigateMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ href: `/food/${DAY}/add?tab=mine`, replace: true }),
    );
  });

  it('lists recent foods with their usual time, and frequent foods with their count', async () => {
    resolved = [{ usage: usageRow(3), food: chicken }];
    const user = userEvent.setup();
    const { unmount } = render(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
    const recent = screen.getByRole('list', { name: 'Recent foods' });
    expect(within(recent).getByText(/Usual around/)).toBeInTheDocument();
    await user.click(within(recent).getByRole('button', { name: /^Log 150 grams Chicken/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    unmount();
    render(<AddFoodPage day={DAY} search={{ tab: 'frequent' }} />);
    expect(screen.getByText('Logged 3 times')).toBeInTheDocument();
  });

  it('shows the empty usage state and the loading state', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
    expect(screen.getByText('Nothing logged yet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search foods' }));
    expect(lastHref()).toContain('tab=search');
    unmount();
    resolved = undefined;
    render(<AddFoodPage day={DAY} search={{ tab: 'frequent' }} />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  it('shows an error when the first usage derive fails, and Try again derives again', async () => {
    let deriveOk = false;
    // Like useDerived: a first derive that fails keeps status 'error' with no value for the life of the component
    // that hit it; only a new mount derives again.
    vi.mocked(useFoodUsage).mockImplementation(function useUsageMock() {
      const [failed] = useState(() => !deriveOk);
      return (failed
        ? { value: undefined, status: 'error', stale: true }
        : {
            value: { [chicken.foodKey]: usageRow(3) },
            status: 'fresh',
            stale: false,
          }) as unknown as ReturnType<typeof useFoodUsage>;
    });
    resolved = [{ usage: usageRow(3), food: chicken }];
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't list your recent foods");
    expect(screen.getByText(USAGE_ERROR_TEXT)).toBeInTheDocument();
    deriveOk = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('list', { name: 'Recent foods' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('lists my custom foods and saved meals, filtered', async () => {
    vi.mocked(listCustomFoods).mockResolvedValue([
      {
        id: 'c1',
        name: 'Protein bar',
        brand: 'Acme',
        archived: false,
        per: { amount: 100, unit: 'g', nutrients: { energyKcal: 380 } },
        gPerMl: null,
        portions: [{ label: '1 bar', amount: 60 }],
      } as unknown as CustomFood,
    ]);
    vi.mocked(listSavedMeals).mockResolvedValue([
      { id: 'm1', name: 'Usual breakfast', archived: false, items: [] } as unknown as SavedMeal,
    ]);
    vi.mocked(listRecipes).mockResolvedValue([]);
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'mine' }} />);
    const list = await screen.findByRole('list', { name: 'Your foods' });
    expect(within(list).getByText('Protein bar')).toBeInTheDocument();
    expect(within(list).getByText('Usual breakfast')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Meals' }));
    expect(
      within(screen.getByRole('list', { name: 'Your foods' })).queryByText('Protein bar'),
    ).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Recipes' }));
    expect(screen.getByText('Nothing saved here yet')).toBeInTheDocument();
  });

  it('quick adds energy with Ctrl+Enter', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    await user.type(screen.getByRole('textbox', { name: 'Calories (kcal)' }), '250');
    await user.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
  });

  it('warns live under Energy and still adds on the first press', async () => {
    const user = userEvent.setup();
    const { container } = render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    const live = container.querySelector('[data-quick-add-warning]');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveTextContent('');
    await user.type(screen.getByRole('textbox', { name: 'Calories (kcal)' }), '0');
    await user.type(screen.getByRole('textbox', { name: 'Protein (g)' }), '25');
    // Both warnings fire for 0 energy with macros; only the zero-energy one shows (food.md precedence).
    expect(live).toHaveTextContent(/^Energy is 0, while the macros add up to about 100 kcal/);
    expect(screen.queryByText(/above the/)).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Add to / }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('button', { name: /as typed/ })).toBeNull();
  });
});

describe('nutrition/AddFoodPage multi-add', () => {
  /** Opens the Quick tab in Multi-Add mode with the toggle. */
  async function openMultiAdd(user: ReturnType<typeof userEvent.setup>) {
    const view = render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    await user.click(screen.getByRole('radio', { name: 'Multi-Add' }));
    return view;
  }

  it('opens from the Search shortcut with Multi-Add selected and its text box focused', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AddFoodPage day={DAY} search={{ q: 'eggs' }} />);
    await user.click(screen.getByRole('button', { name: 'Add several at once' }));
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/add?q=eggs&tab=quick`,
      replace: true,
      state: { quickMode: 'multi' },
    });
    unmount();

    routerState.current = { quickMode: 'multi', __TSR_key: 'k1' };
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    expect(screen.getByRole('radio', { name: 'Multi-Add' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Foods' })).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Quick Add' }));
    expect(screen.getByRole('textbox', { name: 'Calories (kcal)' })).toBeInTheDocument();
  });

  it('reviews a list, fixes a line and adds all valid lines in one write', async () => {
    const user = userEvent.setup();
    await openMultiAdd(user);
    await user.type(
      screen.getByRole('textbox', { name: 'Foods' }),
      '150 g chicken{Enter}2 cups mystery',
    );
    await user.click(screen.getByRole('button', { name: 'Review' }));
    const lines = await screen.findAllByTestId('multi-add-line');
    expect(lines).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Add all \(1\)/ })).toBeEnabled();

    const second = screen.getByRole('textbox', { name: 'Line 2' });
    await user.clear(second);
    await user.type(second, '100 g chicken');
    await user.tab();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /^Add all \(2\)/ })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: /^Add all \(2\)/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(putMany).mock.calls[0]?.[0]).toHaveLength(2);
  });

  it('searches again for a row with no match and keeps its amount', async () => {
    const user = userEvent.setup();
    const { container } = await openMultiAdd(user);
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), 'chicken{Enter}200 g mystery');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    expect(await screen.findByText("No match found for 'mystery'")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add all \(1\)/ })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Search again for line 2' }));
    const box = screen.getByRole('searchbox', { name: 'Search for line 2' });
    expect(box).toHaveValue('mystery');
    expect(box).toHaveFocus();
    await user.clear(box);
    await user.type(box, 'chicken');
    const matches = await screen.findByRole('list', { name: 'Matches for line 2' });
    // Saved meals are not offered as a row's food.
    expect(within(matches).getAllByRole('button')).toHaveLength(1);
    await expectAccessible(container);
    await user.click(
      within(matches).getByRole('button', { name: /^Use Chicken breast, grilled.* for line 2$/ }),
    );
    expect(announcePolite).toHaveBeenCalledWith('Matched Chicken breast, grilled');
    await user.click(screen.getByRole('button', { name: /^Add all \(2\)/ }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const written = vi.mocked(putMany).mock.calls[0]?.[0] ?? [];
    expect(written).toHaveLength(2);
    // The swapped food keeps the row's parsed amount (200 g).
    const swapped = JSON.stringify(written[1]);
    expect(swapped).toMatch(/"qty":200[,}]/);
    expect(swapped).toMatch(/"unit":"g"/);
  });

  it('removes a line, edits the list again and cancels back to Quick Add', async () => {
    const user = userEvent.setup();
    await openMultiAdd(user);
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), 'chicken{Enter}mystery');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findAllByTestId('multi-add-line');
    await user.click(screen.getByRole('button', { name: 'Remove line 2' }));
    expect(screen.getAllByTestId('multi-add-line')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Edit list' }));
    expect(screen.getByRole('textbox', { name: 'Foods' })).toHaveValue('chicken');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('textbox', { name: 'Calories (kcal)' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Quick Add' })).toBeChecked();
  });

  it('uses singular announcements for 1 food ready and 1 line needing a fix', async () => {
    const user = userEvent.setup();
    const { unmount } = await openMultiAdd(user);
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), '150 g chicken');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findAllByTestId('multi-add-line');
    expect(announcePolite).toHaveBeenCalledWith('1 food ready to add');
    unmount();

    vi.mocked(announcePolite).mockClear();
    const second = await openMultiAdd(user);
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), '150 g chicken{Enter}mystery');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findAllByTestId('multi-add-line');
    expect(announcePolite).toHaveBeenCalledWith('1 of 2 foods ready. 1 needs a fix.');
    second.unmount();

    vi.mocked(announcePolite).mockClear();
    await openMultiAdd(user);
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), 'mystery{Enter}other');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    await screen.findAllByTestId('multi-add-line');
    expect(announcePolite).toHaveBeenCalledWith('0 of 2 foods ready. 2 need a fix.');
  });
});

describe('nutrition/AddFoodRoute', () => {
  it('renders the page for the route day', () => {
    render(<AddFoodRoute />);
    expect(screen.getByTestId('add-food-page')).toBeInTheDocument();
  });

  it('parses the raw merged search, so a hand-edited returnTo or tab never reaches the page', async () => {
    const user = userEvent.setup();
    // What TanStack hands a strict: false read when a parent route keeps the raw URL values.
    vi.mocked(useSearch).mockReturnValue({ returnTo: 'https://evil.example', tab: 'x' });
    try {
      render(<AddFoodRoute />);
      expect(screen.getByRole('tab', { name: 'Search' })).toHaveAttribute('aria-selected', 'true');
      await user.click(screen.getByRole('button', { name: 'Close Add food' }));
      expect(lastHref()).toBe(`/food/${DAY}`);
    } finally {
      vi.mocked(useSearch).mockReturnValue({});
    }
  });
});

describe('AddFoodPage UX audit fixes (Q3-2-4, Q3-2-8, Q3-2-9, Q3-2-13, Q3-2-17)', () => {
  it('lays out Quick Add macros 3-across from 360 px so the submit button stays above the iPhone tab bar (Q3-2-4)', () => {
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    const protein = screen.getByRole('textbox', { name: 'Protein (g)' });
    const grid = protein.closest('.grid');
    expect(grid?.className).toContain('min-[360px]:grid-cols-3');
    expect(grid?.className).not.toContain('min-[420px]:grid-cols-3');
  });

  it('keeps the Add Food heading wrapping (not truncated) and lets users switch target meal section in the header (Q3-2-8, Q3-2-13)', () => {
    render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
    const heading = screen.getByRole('heading', { name: /^Add to / });
    expect(heading.className).not.toMatch(/\btruncate\b/);
    expect(screen.getByRole('button', { name: /Meal section/i })).toBeInTheDocument();
  });

  it('shows persistent Search and Scan above tabs on Recent, switches to results on type, and offers Create custom food on no-results (Q3-2-9)', async () => {
    const user = userEvent.setup();
    searchMock.mockResolvedValueOnce({ query: 'zzz_none', hits: [], total: 0 });
    render(<AddFoodPage day={DAY} search={{ tab: 'recent' }} />);
    const searchBox = screen.getByRole('searchbox', { name: 'Search foods' });
    expect(searchBox).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Scan a barcode' })).toBeInTheDocument();
    await user.type(searchBox, 'zzz_none');
    expect(await screen.findByText(noMatchesText('zzz_none'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create custom food' })).toBeInTheDocument();
  });

  it('pins Multi-Add "Add all" in a sticky bottom bar above --tabbar-h (Q3-2-17)', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    await user.click(screen.getByRole('radio', { name: 'Multi-Add' }));
    await user.type(screen.getByRole('textbox', { name: 'Foods' }), '150 g chicken');
    await user.click(screen.getByRole('button', { name: 'Review' }));
    const addAll = await screen.findByRole('button', { name: /^Add all \(1\)/ });
    const footer = addAll.closest('[data-multi-add-footer]');
    expect(footer?.className).toContain('sticky');
    expect(footer?.className).toContain('var(--tabbar-h)');
  });

  it('shows a single section select on Quick tab, preserves typed values across section changes, and unsticks header on small/short viewports (Q3F-2 F6)', async () => {
    const user = userEvent.setup();
    const { container, rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);

    // Only one section select on Quick tab (QuickAddForm's "Section", not a duplicate "Meal section" in header).
    expect(screen.queryByRole('button', { name: /Meal section/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Section/i })).toBeInTheDocument();

    // Header unsticks on mobile and short viewports.
    const header = container.querySelector('header');
    expect(header?.className).toContain('max-lg:static');
    expect(header?.className).toContain('[@media(max-height:700px)]:static');

    // Typed values survive changing the section prop without remounting QuickAddForm.
    const kcalInput = screen.getByRole('textbox', { name: 'Calories (kcal)' });
    const labelInput = screen.getByRole('textbox', { name: 'Label (optional)' });
    await user.type(kcalInput, '320');
    await user.type(labelInput, 'Afternoon snack');

    const altSection = defaultSettings().diary.sections[2]?.id;
    expect(altSection).toBeDefined();
    rerender(<AddFoodPage day={DAY} search={{ tab: 'quick', section: altSection }} />);
    expect(screen.getByRole('textbox', { name: 'Calories (kcal)' })).toHaveValue('320');
    expect(screen.getByRole('textbox', { name: 'Label (optional)' })).toHaveValue(
      'Afternoon snack',
    );
  });

  it('preserves typed Multi-Add lines across a section change without remounting (B16 N5)', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);

    await user.click(screen.getByRole('radio', { name: 'Multi-Add' }));
    const foodsBox = screen.getByRole('textbox', { name: 'Foods' });
    await user.type(foodsBox, '150 g chicken{Enter}2 bananas');

    const altSection = defaultSettings().diary.sections[2]?.id;
    expect(altSection).toBeDefined();
    rerender(<AddFoodPage day={DAY} search={{ tab: 'quick', section: altSection }} />);
    expect(screen.getByRole('radio', { name: 'Multi-Add' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Foods' })).toHaveValue('150 g chicken\n2 bananas');
  });

  it('keeps Ask AI centred when router state changes before pending rAF frames run (B16 M1)', () => {
    vi.useFakeTimers();
    const pending = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      const id = nextId++;
      pending.set(id, cb);
      return id;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      pending.delete(id);
    });
    const scrollSpy = vi.fn();
    const scrollDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });

    try {
      routerState.current = { focusAskAi: true, __TSR_key: 'k1' };
      const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);

      // Simulate cold-load hydration updating router state before any rAF fires.
      routerState.current = { __TSR_key: 'k2' };
      rerender(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);

      // Flush every pending animation frame and follow-up timer.
      act(() => {
        for (let pass = 0; pass < 4 && pending.size > 0; pass += 1) {
          const batch = [...pending.entries()];
          pending.clear();
          for (const [, cb] of batch) cb(performance.now());
        }
        vi.advanceTimersByTime(200);
      });

      expect(scrollSpy).toHaveBeenCalledWith({ block: 'center' });
    } finally {
      routerState.current = {};
      if (scrollDesc) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDesc);
      }
      rafSpy.mockRestore();
      cafSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('skips the 150 ms re-centre if the user scrolled away or blurred to document.body (B16 n1)', () => {
    vi.useFakeTimers();
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 1);
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const scrollSpy = vi.fn();
    const scrollDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollSpy,
    });
    let fakeScrollY = 200;
    const scrollYDesc = Object.getOwnPropertyDescriptor(window, 'scrollY');
    Object.defineProperty(window, 'scrollY', { configurable: true, get: () => fakeScrollY });

    try {
      // Case 1: user scrolls away before 150 ms -> follow-up must not re-centre.
      routerState.current = { focusAskAi: true, __TSR_key: 'scroll-case' };
      const { rerender } = render(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
      const link = screen.getByRole('link', { name: 'Ask AI about a meal photo' });
      expect(document.activeElement).toBe(link);
      scrollSpy.mockClear();

      fakeScrollY = 0;
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(scrollSpy).not.toHaveBeenCalled();

      // Case 2: user blurs to document.body before 150 ms -> follow-up must not refocus or re-centre.
      fakeScrollY = 200;
      routerState.current = { focusAskAi: true, __TSR_key: 'blur-case' };
      rerender(<AddFoodPage day={DAY} search={{ tab: 'search' }} />);
      expect(document.activeElement).toBe(link);
      scrollSpy.mockClear();

      link.blur();
      expect(document.activeElement).toBe(document.body);
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(document.activeElement).toBe(document.body);
      expect(scrollSpy).not.toHaveBeenCalled();
    } finally {
      routerState.current = {};
      if (scrollDesc) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDesc);
      }
      if (scrollYDesc) {
        Object.defineProperty(window, 'scrollY', scrollYDesc);
      } else {
        Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 });
      }
      rafSpy.mockRestore();
      cafSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
