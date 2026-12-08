import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogLoggable } from '@castiron/core/nutrition';
import { defaultSettings, useCatalogStatus, useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { setSearchClientForTests, type SearchClient, type SearchHit } from '../search/client';
import { useFoodUsage, useResolvedUsage } from '../usage';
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

async function review(text: string): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
  await user.click(screen.getByRole('radio', { name: 'Multi-Add' }));
  await user.type(screen.getByRole('textbox', { name: 'Foods' }), text);
  await user.click(screen.getByRole('button', { name: 'Review' }));
  await screen.findAllByTestId('multi-add-line');
  return user;
}

describe('Multi-Add: Create food on a line with no match', () => {
  it('is offered only on the unmatched line and opens the creator with that name', async () => {
    const user = await review('150 g chicken{Enter}2 cups mystery');
    expect(screen.queryByRole('button', { name: 'Create food for line 1' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Create food for line 2' }));
    expect(lastHref()).toBe('/food/library/foods/new?name=mystery');
  });

  it('encodes the name and goes away while the line text is being changed', async () => {
    const user = await review('chicken{Enter}fish & chips');
    await user.click(screen.getByRole('button', { name: 'Create food for line 2' }));
    expect(lastHref()).toBe('/food/library/foods/new?name=fish%20%26%20chips');
    await user.type(screen.getByRole('textbox', { name: 'Line 2' }), 's');
    expect(screen.queryByRole('button', { name: 'Create food for line 2' })).toBeNull();
  });
});
