import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { defaultSettings, putMany, useCatalogStatus, useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { useFoodUsage, useResolvedUsage } from '../usage';
import { LIBRARY_COPY } from '../library/copy';
import { AddFoodPage } from './AddFoodPage';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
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

let hits: SearchHit[];

beforeEach(() => {
  hits = [chickenHit];
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'ready',
  } as unknown as ReturnType<typeof useCatalogStatus>);
  vi.mocked(useFoodUsage).mockReturnValue({ value: {} } as unknown as ReturnType<
    typeof useFoodUsage
  >);
  vi.mocked(useResolvedUsage).mockImplementation(() => []);
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: (query: string) => Promise.resolve({ query, hits, total: hits.length }),
    matchLines: ((queries: readonly string[]) =>
      Promise.resolve(
        queries.map((query) => (query.includes('chicken') ? chickenHit : null)),
      )) as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => Promise.resolve(true),
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
  vi.mocked(putMany).mockClear();
  navigateMock.mockClear();
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
});

/** The `href` of the last `navigate({ href })` call. */
function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

/** A branded food whose protein is over its own weight: the plausibility check flags it. */
function flaggedHit(foodKey: string): SearchHit {
  return {
    kind: 'catalog',
    id: foodKey,
    food: {
      foodKey,
      source: foodKey.startsWith('upc:') ? 'usdaBranded' : 'off',
      name: 'Protein bar',
      brand: 'Maker',
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 400, proteinG: 150 } },
      portions: [],
      gPerMl: null,
    },
    category: null,
    score: 1,
  } as unknown as SearchHit;
}

async function openPickerFor(foodKey: string): Promise<void> {
  hits = [flaggedHit(foodKey)];
  const user = userEvent.setup();
  render(<AddFoodPage day={DAY} search={{ q: 'bar' }} />);
  const list = await screen.findByRole('list', { name: 'Search results' });
  const [row] = within(list).getAllByRole('button', { name: /Protein bar/u });
  if (!row) throw new Error('no Protein bar row');
  await user.click(row);
  await screen.findByRole('form', { name: /^Serving of/u });
}

function fixedHref(): URL {
  return new URL(lastHref(), 'http://app.test');
}

describe('Check the label in the serving picker', () => {
  it('keeps the barcode of a USDA Branded food when it is fixed', async () => {
    await openPickerFor('upc:00036000291452');
    expect(screen.getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    const href = fixedHref();
    expect(href.pathname).toBe('/food/library/foods/new');
    expect(href.searchParams.get('barcode')).toBe('00036000291452');
    expect(href.searchParams.has('fixEntryId')).toBe(false);
    const call = navigateMock.mock.calls.at(-1)?.[0] as {
      state: { prefillCustomFood: Record<string, unknown> };
    };
    expect(call.state.prefillCustomFood).toMatchObject({
      name: 'Protein bar',
      barcode: '00036000291452',
    });
  });

  it('keeps the barcode of an Open Food Facts food, padded to GTIN-14', async () => {
    await openPickerFor('off:4006381333931');
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    expect(fixedHref().searchParams.get('barcode')).toBe('04006381333931');
  });

  it('sends no barcode for a food that has none', async () => {
    await openPickerFor('usda:170000');
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    expect(fixedHref().searchParams.has('barcode')).toBe(false);
  });

  it('does not show the banner for a plausible food or a custom food', async () => {
    const user = userEvent.setup();
    hits = [
      chickenHit,
      {
        kind: 'custom',
        id: 'custom:1',
        food: {
          foodKey: 'custom:1',
          source: 'custom',
          name: 'My protein bar',
          brand: null,
          per: { amount: 100, unit: 'g', nutrients: { energyKcal: 400, proteinG: 150 } },
          portions: [],
          gPerMl: null,
        },
        category: null,
        score: 1,
      } as unknown as SearchHit,
    ];
    render(<AddFoodPage day={DAY} search={{ q: 'bar' }} />);
    const list = await screen.findByRole('list', { name: 'Search results' });
    const [customRow] = within(list).getAllByRole('button', { name: /My protein bar/u });
    if (!customRow) throw new Error('no custom row');
    await user.click(customRow);
    await screen.findByRole('form', { name: /^Serving of My protein bar/u });
    expect(screen.queryByText(LIBRARY_COPY.checkLabelBanner)).toBeNull();
  });

  it('stores flags.checkLabel when logging a flagged search result via + or the serving picker', async () => {
    const user = userEvent.setup();
    hits = [flaggedHit('off:4006381333931')];
    render(<AddFoodPage day={DAY} search={{ q: 'bar' }} />);
    const list = await screen.findByRole('list', { name: 'Search results' });
    await user.click(within(list).getByRole('button', { name: /^Log /u }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const firstWrite = vi.mocked(putMany).mock.calls[0]?.[0]?.[0] as
      { readonly record?: { readonly flags?: { readonly checkLabel?: boolean } } } | undefined;
    expect(firstWrite?.record?.flags?.checkLabel).toBe(true);

    vi.mocked(putMany).mockClear();
    const [row] = within(list).getAllByRole('button', { name: /Protein bar/u });
    if (!row) throw new Error('no Protein bar row');
    await user.click(row);
    const form = await screen.findByRole('form', { name: /^Serving of Protein bar/u });
    await user.click(within(form).getByRole('button', { name: /^Add to /u }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const secondWrite = vi.mocked(putMany).mock.calls[0]?.[0]?.[0] as
      { readonly record?: { readonly flags?: { readonly checkLabel?: boolean } } } | undefined;
    expect(secondWrite?.record?.flags?.checkLabel).toBe(true);
  });
});

describe('Mine tab library links', () => {
  it('opens the creator and the library of the chosen kind', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'mine' }} />);
    const kinds = [
      ['All', LIBRARY_COPY.newByFilter.all, '/food/library/foods'],
      ['Recipes', LIBRARY_COPY.newByFilter.recipes, '/food/library/recipes'],
      ['Saved meals', LIBRARY_COPY.newByFilter.meals, '/food/library/meals'],
      ['Custom foods', LIBRARY_COPY.newByFilter.custom, '/food/library/foods'],
    ] as const;
    for (const [radio, create, path] of kinds) {
      await user.click(screen.getByRole('radio', { name: radio }));
      await user.click(screen.getByRole('button', { name: create }));
      expect(lastHref()).toBe(`${path}/new`);
      await user.click(screen.getByRole('button', { name: LIBRARY_COPY.openLibrary }));
      expect(lastHref()).toBe(path);
    }
    await waitFor(() => {
      expect(screen.getByText('Nothing saved here yet')).toBeInTheDocument();
    });
  });
});
