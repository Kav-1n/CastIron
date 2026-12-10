/**
 * CATALOG-NOTICE: the Multi-Add review's one "Food database is loading…" notice, and the re-match, once the database
 * is ready, of rows that found no match while it loaded.
 */
import { Profiler } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { defaultSettings, useCatalogStatus, useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { CATALOG_LOADING_SHORT_TEXT } from '../search/catalogBanner';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { useFoodUsage, useResolvedUsage } from '../usage';
import { AddFoodPage, CATALOG_LOADING_TEXT } from './AddFoodPage';
import { MultiAdd } from './MultiAddPanel';
import { noMatchText } from './multiAdd';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => vi.fn(),
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: {} };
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

function food(key: `usda:${number}`, name: string) {
  return catalogLoggable({
    key,
    fdcId: Number(key.split(':')[1]),
    source: 'sr',
    name,
    aliases: [],
    category: 'Test',
    basis: 'g',
    nutrients: { energyKcal: 150, proteinG: 10 },
    portions: [{ label: '1 serving', amount: 100 }],
  });
}

const CHICKEN = food('usda:171477', 'Chicken breast, grilled');
const RICE = food('usda:168878', 'Rice, white, cooked');

function hitFor(item: typeof CHICKEN): SearchHit {
  return { kind: 'catalog', id: item.foodKey, food: item, category: 'Test', score: 1 } as never;
}

type Hits = (SearchHit | null)[];

/**
 * While the catalog loads only rice is indexed; once it is ready chicken is too. `holdNext` makes the next
 * `matchLines` wait for `release` (or `fail`).
 */
function installClient() {
  const state = {
    indexed: false,
    holdNext: false,
    matchCalls: [] as string[][],
    held: [] as { resolve: (hits: Hits) => void; reject: (error: Error) => void }[],
  };
  const answer = (queries: readonly string[]): Hits =>
    queries.map((query) =>
      /rice/.test(query)
        ? hitFor(RICE)
        : state.indexed && /chicken/.test(query)
          ? hitFor(CHICKEN)
          : null,
    );
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: (query: string) => Promise.resolve({ query, hits: [hitFor(RICE)], total: 1 }),
    matchLines: ((queries: readonly string[]) => {
      state.matchCalls.push([...queries]);
      if (!state.holdNext) return Promise.resolve(answer(queries));
      state.holdNext = false;
      return new Promise<Hits>((resolve, reject) => {
        state.held.push({
          resolve: () => {
            resolve(answer(queries));
          },
          reject,
        });
      });
    }) as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => {
      state.indexed = true;
      return Promise.resolve(true);
    },
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
  return state;
}

const LOADING = { status: 'loading', release: null, source: null, resolved: true } as const;
const READY = { status: 'ready', release: '2026.10', source: 'full', resolved: true } as const;

let catalog: { status: string; release: string | null; source: string | null; resolved: boolean };

beforeEach(() => {
  catalog = { ...LOADING };
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useCatalogStatus).mockImplementation(
    () => catalog as unknown as ReturnType<typeof useCatalogStatus>,
  );
  vi.mocked(useFoodUsage).mockReturnValue({ value: {} } as unknown as ReturnType<
    typeof useFoodUsage
  >);
  vi.mocked(useResolvedUsage).mockImplementation(() => []);
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
});

const notices = () => screen.queryAllByText(/Food database is loading/);
const addAll = () => screen.getByRole('button', { name: /^Add all \(/ }).textContent;

/** Renders the Multi-Add panel; `check` runs after every commit. */
function renderMultiAdd(check: () => void = () => undefined) {
  const view = () => (
    <Profiler id="multi-add" onRender={check}>
      <MultiAdd
        sections={[]}
        sectionId={null}
        energyUnit="kcal"
        numbersLight={false}
        onSubmit={() => Promise.resolve(true)}
        onCancel={() => undefined}
      />
    </Profiler>
  );
  const utils = render(view());
  return {
    /** The catalog's status changes; the panel re-renders with it. */
    setCatalog(next: typeof catalog) {
      catalog = { ...next };
      utils.rerender(view());
    },
  };
}

async function review(user: ReturnType<typeof userEvent.setup>, text: string): Promise<void> {
  await user.type(screen.getByRole('textbox', { name: 'Foods' }), text);
  await user.click(screen.getByRole('button', { name: 'Review' }));
  await screen.findAllByTestId('multi-add-line');
}

describe('Multi-Add review: "Food database is loading…" (CATALOG-NOTICE)', () => {
  it('shows one notice for the whole list while loading, also over the open "Search again" box', async () => {
    const user = userEvent.setup();
    installClient();
    renderMultiAdd();
    await review(user, 'chicken{Enter}mystery');
    expect(screen.getByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(screen.getByText(noMatchText('mystery'))).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent(
      /^Food database is loading…$/,
    );
    expect(screen.getByText(CATALOG_LOADING_SHORT_TEXT)).toBeInTheDocument();
    // Above the list it qualifies.
    const list = screen.getByRole('list', { name: 'Foods to review' });
    const notice = screen.getByText(CATALOG_LOADING_SHORT_TEXT);
    expect(notice.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Search again for line 1' }));
    expect(await screen.findByRole('searchbox', { name: 'Search for line 1' })).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
  });

  it('re-matches only the rows still showing their "No match" from loading; matched, edited, swapped rows stay', async () => {
    const user = userEvent.setup();
    const state = installClient();
    const view = renderMultiAdd();
    await review(
      user,
      'chicken{Enter}rice{Enter}chicken soup{Enter}chicken wing{Enter}chicken thigh',
    );
    expect(state.matchCalls).toEqual([
      ['chicken', 'rice', 'chicken soup', 'chicken wing', 'chicken thigh'],
    ]);
    // Swapped (line 4, to rice), removed (line 5), edited and not yet left (line 3).
    await user.click(screen.getByRole('button', { name: 'Search again for line 4' }));
    await user.click(await screen.findByRole('button', { name: `Use ${RICE.name} for line 4` }));
    await user.click(screen.getByRole('button', { name: 'Remove line 5' }));
    await user.type(screen.getByRole('textbox', { name: 'Line 3' }), ' x');
    expect(addAll()).toBe('Add all (2)');

    view.setCatalog(READY);
    await waitFor(() => {
      expect(state.matchCalls).toHaveLength(2);
    });
    expect(state.matchCalls[1]).toEqual(['chicken']);
    await waitFor(() => {
      expect(notices()).toHaveLength(0);
    });
    expect(screen.getByRole('textbox', { name: 'Line 1' })).toHaveValue('chicken');
    expect(screen.getByText(CHICKEN.name)).toBeInTheDocument();
    expect(screen.queryByText(noMatchText('chicken'))).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Line 3' })).toHaveValue('chicken soup x');
    expect(screen.getByRole('textbox', { name: 'Line 3' })).toHaveFocus();
    expect(screen.getAllByText(RICE.name)).toHaveLength(2);
    expect(screen.getAllByTestId('multi-add-line')).toHaveLength(4);
    expect(addAll()).toBe('Add all (3)');
    // Once, not again on a later render.
    view.setCatalog(READY);
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.matchCalls).toHaveLength(2);
  });

  it('keeps the notice until the re-match lands, then the rows, the notice and "Add all" change at once', async () => {
    const user = userEvent.setup();
    const state = installClient();
    const violations: string[] = [];
    const view = renderMultiAdd(() => {
      const stale = screen.queryByText(noMatchText('chicken')) !== null;
      const matched = screen.queryByText(CHICKEN.name) !== null;
      const button = screen.queryByRole('button', { name: /^Add all \(/ });
      if (stale && notices().length !== 1)
        violations.push('"No match" from loading without the notice');
      if (matched && notices().length !== 0) violations.push('new match under the notice');
      if (matched && button?.textContent !== 'Add all (1)')
        violations.push('"Add all" behind the rows');
    });
    await review(user, 'chicken{Enter}mystery');

    state.holdNext = true;
    view.setCatalog(READY);
    await waitFor(() => {
      expect(state.held).toHaveLength(1);
    });
    expect(state.matchCalls[1]).toEqual(['chicken', 'mystery']);
    expect(screen.getByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
    expect(addAll()).toBe('Add all (0)');

    act(() => {
      state.held[0]?.resolve([]);
    });
    expect(await screen.findByText(CHICKEN.name)).toBeInTheDocument();
    expect(notices()).toHaveLength(0);
    // Still no match under the loaded database: the row keeps its "No match", without the notice.
    expect(screen.getByText(noMatchText('mystery'))).toBeInTheDocument();
    expect(addAll()).toBe('Add all (1)');
    expect(violations).toEqual([]);
  });

  it('drops the notice when the re-match fails; the rows keep their "No match"', async () => {
    const user = userEvent.setup();
    const state = installClient();
    const view = renderMultiAdd();
    await review(user, 'chicken');
    state.holdNext = true;
    view.setCatalog(READY);
    await waitFor(() => {
      expect(state.held).toHaveLength(1);
    });
    act(() => {
      state.held[0]?.reject(new Error('worker lost'));
    });
    await waitFor(() => {
      expect(notices()).toHaveLength(0);
    });
    expect(screen.getByText(noMatchText('chicken'))).toBeInTheDocument();
    expect(state.matchCalls).toHaveLength(2);
  });

  it('never re-matches, and shows no notice, when the database was ready from the start', async () => {
    const user = userEvent.setup();
    catalog = { ...READY };
    const state = installClient();
    renderMultiAdd();
    await review(user, 'mystery{Enter}rice');
    await act(async () => {
      await Promise.resolve();
    });
    expect(state.matchCalls).toEqual([['mystery', 'rice']]);
    expect(screen.getByText(noMatchText('mystery'))).toBeInTheDocument();
    expect(notices()).toHaveLength(0);
  });

  it('a row edited and left while loading is matched again once ready, from its new text', async () => {
    const user = userEvent.setup();
    const state = installClient();
    const view = renderMultiAdd();
    await review(user, 'mystery');
    const line = screen.getByRole('textbox', { name: 'Line 1' });
    await user.clear(line);
    await user.type(line, 'chicken');
    await user.tab();
    expect(await screen.findByText(noMatchText('chicken'))).toBeInTheDocument();
    view.setCatalog(READY);
    expect(await screen.findByText(CHICKEN.name)).toBeInTheDocument();
    expect(state.matchCalls.at(-1)).toEqual(['chicken']);
    expect(notices()).toHaveLength(0);
  });

  /** Opens "Search again" on line 1 and waits for its answer, asked while the database loads. */
  async function searchLineOneWhileLoading(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: 'Search again for line 1' }));
    expect(
      await screen.findByRole('button', { name: `Use ${RICE.name} for line 1` }),
    ).toBeInTheDocument();
  }

  /** Lets the ready catalog's renders and any search debounce run out. */
  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250));
    });
  }

  it('removing the row whose "Search again" box answered while loading drops the notice once ready', async () => {
    const user = userEvent.setup();
    installClient();
    const view = renderMultiAdd();
    await review(user, 'mystery{Enter}rice');
    await searchLineOneWhileLoading(user);
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }));
    expect(screen.getAllByTestId('multi-add-line')).toHaveLength(1);

    view.setCatalog(READY);
    await settle();
    expect(notices()).toHaveLength(0);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('editing that row to text the parser rejects closes its search for good; the notice goes once ready', async () => {
    const user = userEvent.setup();
    installClient();
    const view = renderMultiAdd();
    await review(user, 'mystery{Enter}rice');
    await searchLineOneWhileLoading(user);
    const line = screen.getByRole('textbox', { name: 'Line 1' });
    await user.clear(line);
    await user.type(line, '200');
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    view.setCatalog(READY);
    await settle();
    expect(notices()).toHaveLength(0);
    await user.tab();
    await settle();
    expect(notices()).toHaveLength(0);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });

  it('editing that row to a valid food re-matches it without reopening "Search again"', async () => {
    const user = userEvent.setup();
    installClient();
    const view = renderMultiAdd();
    await review(user, 'mystery{Enter}rice');
    await searchLineOneWhileLoading(user);
    const line = screen.getByRole('textbox', { name: 'Line 1' });
    await user.clear(line);
    await user.type(line, 'rice');
    await user.tab();
    await waitFor(() => {
      expect(screen.getAllByText(RICE.name)).toHaveLength(2);
    });
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Search again for line 1' })).toBeInTheDocument();

    view.setCatalog(READY);
    await settle();
    expect(notices()).toHaveLength(0);
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
  });
});

describe('Add Food Quick tab: never two loading notices (CATALOG-NOTICE)', () => {
  async function quickReview(search: { tab: 'quick'; q?: string }) {
    const user = userEvent.setup();
    installClient();
    render(<AddFoodPage day={DAY} search={search} />);
    await user.click(screen.getByRole('radio', { name: 'Multi-Add' }));
    await review(user, 'chicken');
  }

  it('shows only the page banner when the search box has text', async () => {
    await quickReview({ tab: 'quick', q: 'chicken' });
    expect(screen.getByText(CATALOG_LOADING_TEXT)).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
  });

  it('shows the review notice when the page banner is hidden', async () => {
    await quickReview({ tab: 'quick' });
    expect(screen.queryByText(CATALOG_LOADING_TEXT)).not.toBeInTheDocument();
    expect(screen.getByText(CATALOG_LOADING_SHORT_TEXT)).toBeInTheDocument();
    expect(notices()).toHaveLength(1);
  });

  it('keeps Add Food banner text byte for byte', () => {
    expect(CATALOG_LOADING_TEXT).toBe(
      'Food database is loading… You can still quick add or create custom foods.',
    );
  });
});
