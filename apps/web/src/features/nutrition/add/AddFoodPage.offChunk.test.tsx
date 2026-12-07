import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { defaultSettings, useCatalogStatus, useSettings, type SettingsValue } from '@/db';
import { todayDay } from '@/lib/dates';
import { CHUNK_FAILURE_GRACE_MS, resetQuietChunkForTests } from '../lazyChunk';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { useFoodUsage, useResolvedUsage } from '../usage';
import { OFF_SEARCH_UNAVAILABLE_TEXT } from '../scan/copy';
import { foundText, AddFoodPage } from './AddFoodPage';

vi.setConfig({ testTimeout: 20_000 });

/** Whether the next load of the Open Food Facts search chunk fails (the module factory throws, so `import()` rejects). */
const chunk = vi.hoisted(() => ({ fail: true, loads: 0 }));

vi.mock('../off/OffSearch', () => {
  chunk.loads += 1;
  if (chunk.fail) throw new TypeError('Failed to fetch dynamically imported module');
  return { default: () => <p>Open Food Facts search is here</p> };
});

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => vi.fn(),
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: {}, pathname: '/food/add', searchStr: '' };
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
}));

vi.mock('../usage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFoodUsage: vi.fn(),
  useResolvedUsage: vi.fn(),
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

let settings: SettingsValue;

beforeEach(() => {
  chunk.fail = true;
  chunk.loads = 0;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  // React logs the chunk error the boundary catches; this test expects it.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  settings = defaultSettings();
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'ready',
  } as unknown as ReturnType<typeof useCatalogStatus>);
  vi.mocked(useFoodUsage).mockReturnValue({ value: {} } as unknown as ReturnType<
    typeof useFoodUsage
  >);
  vi.mocked(useResolvedUsage).mockImplementation(() => []);
  const client: SearchClient = {
    ready: () => Promise.resolve(1),
    search: ((query: string) =>
      Promise.resolve({
        query,
        hits: [chickenHit],
        total: 1,
      })) as unknown as SearchClient['search'],
    matchLines: (() => Promise.resolve([])) as unknown as SearchClient['matchLines'],
    setUsage: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    failed: false,
    dispose: () => undefined,
  };
  setSearchClientForTests(client);
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetQuietChunkForTests();
});

describe('nutrition/AddFoodPage Open Food Facts chunk', () => {
  it('keeps local results and shows a calm Try again when the chunk fails, then recovers', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime.bind(vi) });
    render(<AddFoodPage day={todayDay()} search={{ q: 'chicken' }} />);
    expect(await screen.findByText(foundText(1))).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    // The page and its local search are still here; only the Open Food Facts corner says it couldn't load.
    expect(await screen.findByText(OFF_SEARCH_UNAVAILABLE_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Search foods' })).toHaveValue('chicken');
    expect(screen.getByRole('list', { name: 'Search results' })).toBeInTheDocument();
    expect(screen.queryByText("Couldn't show your diary")).not.toBeInTheDocument();
    expect(chunk.loads).toBe(1);

    chunk.fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Open Food Facts search is here')).toBeInTheDocument();
    expect(screen.queryByText(OFF_SEARCH_UNAVAILABLE_TEXT)).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Search results' })).toBeInTheDocument();
  });
});
