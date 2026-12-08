import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recipe, SavedMeal, SnapshotItem } from '@castiron/core/schema';
import { defaultSettings, put, putMany, useByIndex, useRecord, useSettings } from '@/db';
import { LIBRARY_COPY } from './copy';
import { MealsRoute, RecipesRoute } from './LibraryPage';
import { fitsRecord } from './size';
import { ID2, testMeal, testRecipe, testSnapshotItem } from './testRecords';

vi.setConfig({ testTimeout: 30_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted(
  (): { params: Record<string, string>; search: Record<string, unknown> } => ({
    params: {},
    search: {},
  }),
);

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: () => routerState.params,
  useSearch: () => routerState.search,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: {} };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useByIndex: vi.fn(),
  useRecord: vi.fn(),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve([])),
  getRecord: vi.fn(() => Promise.resolve(undefined)),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

vi.mock('../useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaQuery: vi.fn(() => false),
}));

/** An ingredient carrying 20 long portions (about 2.7 KB once stored), so a few of them fill a record. */
function bigItem(n: number, nameLength: number): SnapshotItem {
  return {
    ...testSnapshotItem(n),
    name: 'n'.repeat(nameLength),
    portions: Array.from({ length: 20 }, (_, i) => ({
      label: `${String(i).padStart(2, '0')}${'p'.repeat(97)}`,
      amount: 10 + i,
    })),
  };
}

const bigItems = (count: number): SnapshotItem[] =>
  Array.from({ length: count }, (_, i) => bigItem(i + 1, 1));

const recipeFits = (ingredients: readonly SnapshotItem[]): boolean =>
  fitsRecord('recipes', {
    id: ID2,
    name: 'Soup',
    servings: 1,
    cookedWeightG: null,
    ingredients: [...ingredients],
    notes: '',
    archived: false,
  });

/** Ingredients whose recipe (servings 1, no cooked weight) is as large as can be and still fits: the next byte does not. */
function ingredientsJustUnderTheLimit(): SnapshotItem[] {
  let count = 1;
  while (recipeFits(bigItems(count + 1))) count += 1;
  const items = bigItems(count);
  for (let i = 0; ; i = (i + 1) % count) {
    const current = items.at(i);
    if (!current) throw new Error('no ingredients');
    if (current.name.length >= 200) {
      if (items.every((one) => one.name.length >= 200)) break;
      continue;
    }
    const grown = { ...current, name: `${current.name}n` };
    items[i] = grown;
    if (!recipeFits(items)) {
      items[i] = current;
      break;
    }
  }
  return items;
}

let recipes: readonly Recipe[];
let meals: readonly SavedMeal[];

beforeEach(() => {
  recipes = [];
  meals = [];
  routerState.params = {};
  routerState.search = {};
  navigateMock.mockReset();
  vi.mocked(put).mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useByIndex).mockImplementation(((table: string) =>
    table === 'recipes' ? recipes : table === 'savedMeals' ? meals : []) as never);
  vi.mocked(useRecord).mockImplementation(((table: string, id: string | null) => {
    if (id === null) return null;
    const rows: readonly { readonly id: string }[] =
      table === 'recipes' ? recipes : table === 'savedMeals' ? meals : [];
    return rows.find((row) => row.id === id) ?? null;
  }) as never);
});

afterEach(cleanup);

describe('recipe size guard', () => {
  it('measures what Save writes: a recipe that fits with stand-ins goes over once servings and weight are typed', async () => {
    const ingredients = ingredientsJustUnderTheLimit();
    expect(recipeFits(ingredients)).toBe(true);
    recipes = [testRecipe({ name: 'Soup', servings: 1, cookedWeightG: null, ingredients })];
    routerState.params = { id: ID2 };
    render(<RecipesRoute />);

    const save = screen.getByRole('button', { name: LIBRARY_COPY.saveRecipe });
    expect(save).toBeEnabled();
    expect(screen.queryByText(LIBRARY_COPY.recipeTooLarge)).toBeNull();

    const servings = screen.getByRole('textbox', { name: /Servings/u });
    await userEvent.clear(servings);
    await userEvent.type(servings, '12.5');
    await userEvent.type(screen.getByRole('textbox', { name: /Final cooked weight/u }), '1250.5');

    expect(screen.getByRole('button', { name: LIBRARY_COPY.saveRecipe })).toBeDisabled();
    expect(screen.getByText(LIBRARY_COPY.recipeTooLarge)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.saveRecipe }));
    expect(put).not.toHaveBeenCalled();
    expect(putMany).not.toHaveBeenCalled();
  });

  it('shows both the cap text and the too-large text for a 50-ingredient recipe over 40 KB', () => {
    recipes = [testRecipe({ name: 'Feast', ingredients: bigItems(50) })];
    routerState.params = { id: ID2 };
    render(<RecipesRoute />);
    expect(screen.getByText(LIBRARY_COPY.recipeFull)).toBeInTheDocument();
    expect(screen.getByText(LIBRARY_COPY.recipeTooLarge)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: LIBRARY_COPY.saveRecipe })).toBeDisabled();
  });
});

describe('saved meal size guard', () => {
  it('shows both the cap text and the too-large text for a 30-item meal over 40 KB', () => {
    meals = [testMeal({ name: 'Banquet', items: bigItems(30) })];
    routerState.params = { id: ID2 };
    render(<MealsRoute />);
    expect(screen.getByText(LIBRARY_COPY.mealFull)).toBeInTheDocument();
    expect(screen.getByText(LIBRARY_COPY.mealTooLarge)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: LIBRARY_COPY.save })).toBeDisabled();
  });

  it('keeps Save enabled and shows no size text for an ordinary meal', () => {
    meals = [testMeal()];
    routerState.params = { id: ID2 };
    render(<MealsRoute />);
    expect(screen.getByRole('button', { name: LIBRARY_COPY.save })).toBeEnabled();
    expect(screen.queryByText(LIBRARY_COPY.mealTooLarge)).toBeNull();
  });
});
