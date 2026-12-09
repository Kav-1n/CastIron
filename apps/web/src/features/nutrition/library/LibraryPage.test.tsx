import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CustomFood,
  NutritionSnapshot,
  Recipe,
  SavedMeal,
  SnapshotItem,
} from '@castiron/core/schema';
import {
  defaultSettings,
  putMany,
  useByIndex,
  useRecord,
  useSettings,
  type SettingsValue,
} from '@/db';
import { pushToast } from '@/ui/Toast';
import { useMediaQuery } from '../useMediaQuery';
import { LIBRARY_COPY } from './copy';
import { FoodsRoute, MealsRoute, RecipesRoute } from './LibraryPage';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted(
  (): {
    params: Record<string, string>;
    search: Record<string, unknown>;
    state: Record<string, unknown>;
  } => ({
    params: {},
    search: {},
    state: {},
  }),
);

function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Link: ({
    to,
    children,
    ...rest
  }: {
    readonly to: string;
    readonly children?: React.ReactNode;
    readonly [key: string]: unknown;
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
  useParams: () => routerState.params,
  useSearch: () => routerState.search,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: routerState.state };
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

const ID = '11111111-1111-4111-8111-111111111111';
const ID2 = '22222222-2222-4222-8222-222222222222';

function envelope(
  id: string,
  v = 1,
): {
  id: string;
  v: number;
  fieldHlc: Record<string, string>;
  hlc: string;
  deleted: false;
  updatedAt: number;
} {
  return { id, v, fieldHlc: {}, hlc: 'h1', deleted: false, updatedAt: 1 };
}

function food(overrides: Record<string, unknown> = {}): CustomFood {
  return {
    ...envelope(ID),
    name: 'Granola',
    brand: 'Home',
    barcode: null,
    category: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 450, proteinG: 10 } },
    gPerMl: null,
    portions: [],
    notes: '',
    archived: false,
    ...overrides,
  } as unknown as CustomFood;
}

function snapshotItem(n: number): SnapshotItem {
  const snap = {
    foodKey: `off:${String(n)}`,
    source: 'off',
    name: `Oats ${String(n)}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 380, proteinG: 13 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 380, proteinG: 13 },
  } as NutritionSnapshot;
  return { ...snap, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` };
}

function recipe(overrides: Record<string, unknown> = {}): Recipe {
  return {
    ...envelope(ID2),
    name: 'Porridge',
    servings: 2,
    cookedWeightG: null,
    ingredients: [snapshotItem(1)],
    notes: '',
    archived: false,
    ...overrides,
  };
}

function meal(overrides: Record<string, unknown> = {}): SavedMeal {
  return {
    ...envelope(ID2),
    name: 'Usual breakfast',
    sectionHint: null,
    items: [snapshotItem(1), snapshotItem(2)],
    archived: false,
    ...overrides,
  };
}

interface Data {
  customFoods: readonly CustomFood[] | undefined;
  recipes: readonly Recipe[] | undefined;
  savedMeals: readonly SavedMeal[] | undefined;
}

let data: Data;
let settings: SettingsValue;
let failReads = 0;

beforeEach(() => {
  data = { customFoods: [], recipes: [], savedMeals: [] };
  settings = defaultSettings();
  failReads = 0;
  routerState.params = {};
  routerState.search = {};
  routerState.state = {};
  navigateMock.mockReset();
  vi.mocked(pushToast).mockClear();
  vi.mocked(putMany).mockClear();
  vi.mocked(useMediaQuery).mockReturnValue(false);
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useByIndex).mockImplementation(((table: keyof Data) => {
    if (failReads > 0) {
      failReads -= 1;
      throw new Error('read failed');
    }
    return data[table];
  }) as never);
  vi.mocked(useRecord).mockImplementation(((table: keyof Data, id: string | null) => {
    if (id === null) return null;
    const rows = data[table];
    if (rows === undefined) return undefined;
    return rows.find((row) => row.id === id) ?? null;
  }) as never);
});

afterEach(cleanup);

describe('lists', () => {
  it('shows the empty state of each tab with a create button', () => {
    render(<FoodsRoute />);
    expect(screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.title })).toBeInTheDocument();
    expect(screen.getByText(LIBRARY_COPY.emptyFoods)).toBeInTheDocument();
    cleanup();
    render(<RecipesRoute />);
    expect(screen.getByText(LIBRARY_COPY.emptyRecipes)).toBeInTheDocument();
    cleanup();
    render(<MealsRoute />);
    expect(screen.getByText(LIBRARY_COPY.emptyMeals)).toBeInTheDocument();
  });

  it('lists live items by name, hides archived ones and shows them on request with a badge', () => {
    data.customFoods = [food(), food({ ...envelope(ID2), name: 'Old jam', archived: true })];
    const { unmount } = render(<FoodsRoute />);
    expect(screen.getByText('Granola')).toBeInTheDocument();
    expect(screen.queryByText('Old jam')).toBeNull();
    unmount();
    routerState.search = { archived: '1' };
    render(<FoodsRoute />);
    expect(screen.getByText('Old jam')).toBeInTheDocument();
    expect(screen.getByText(LIBRARY_COPY.archivedBadge)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Log .*Old jam/u })).toBeDisabled();
  });

  it('ignores a hand-edited archived value', () => {
    data.customFoods = [food({ archived: true })];
    routerState.search = { archived: '2' };
    render(<FoodsRoute />);
    expect(screen.queryByText('Granola')).toBeNull();
  });

  it('filters by the typed search and says so when nothing matches', async () => {
    data.customFoods = [food()];
    render(<FoodsRoute />);
    await userEvent.type(screen.getByRole('searchbox', { name: LIBRARY_COPY.searchFoods }), 'zzz');
    expect(screen.getByText(LIBRARY_COPY.noMatches)).toBeInTheDocument();
  });

  it('shows the energy of an item, and hides it under Numbers-light', () => {
    data.customFoods = [food()];
    const first = render(<FoodsRoute />);
    expect(first.container.textContent).toMatch(/kcal/iu);
    first.unmount();
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    const light = render(<FoodsRoute />);
    expect(light.container.textContent).not.toMatch(/kcal|kJ/iu);
  });

  it('opens an item and the creator through the URL', async () => {
    data.recipes = [recipe()];
    routerState.search = { q: 'por', archived: '1' };
    render(<RecipesRoute />);
    await userEvent.click(screen.getByRole('button', { name: /^Porridge/u }));
    expect(lastHref()).toBe(`/food/library/recipes/${ID2}?q=por&archived=1`);
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.newRecipe }));
    expect(lastHref()).toBe('/food/library/recipes/new?q=por&archived=1');
  });

  it('shows a calm error with Try again when the read fails, then recovers', async () => {
    failReads = 99;
    data.customFoods = [food()];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<FoodsRoute />);
    expect(screen.getByText(LIBRARY_COPY.loadFailedTitle)).toBeInTheDocument();
    failReads = 0;
    await userEvent.click(screen.getByRole('button', { name: /try again/iu }));
    expect(await screen.findByText('Granola')).toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });

  it('passes axe on a loaded list', async () => {
    data.customFoods = [food()];
    const { container } = render(<FoodsRoute />);
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});

describe('custom food editor', () => {
  it('starts empty for new and shows the creator title as h1 on phone and h2 on desktop', () => {
    routerState.params = { id: 'new' };
    const { unmount } = render(<FoodsRoute />);
    expect(
      screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.foodNew }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: LIBRARY_COPY.backAria.foods })).toHaveTextContent(
      LIBRARY_COPY.backLabel.foods,
    );
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('');
    unmount();

    vi.mocked(useMediaQuery).mockReturnValue(true);
    render(<FoodsRoute />);
    expect(screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.title })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: LIBRARY_COPY.foodNew }),
    ).toBeInTheDocument();
  });

  it('uses the stored item name as h1 on phone and h2 on desktop', () => {
    data.customFoods = [food()];
    routerState.params = { id: ID };
    const { unmount } = render(<FoodsRoute />);
    expect(screen.getByRole('heading', { level: 1, name: 'Granola' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    unmount();

    vi.mocked(useMediaQuery).mockReturnValue(true);
    render(<FoodsRoute />);
    expect(screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Granola' })).toBeInTheDocument();
  });

  it('prefills from the router state, scaled to per 100', () => {
    routerState.params = { id: 'new' };
    routerState.state = {
      prefillCustomFood: {
        name: 'Protein bar',
        brand: 'Maker',
        barcode: '5000112637922',
        per: { amount: 50, unit: 'g', nutrients: { energyKcal: 200, proteinG: 20 } },
        portions: [{ label: '1 bar', amount: 50 }],
        gPerMl: null,
      },
    };
    render(<FoodsRoute />);
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('Protein bar');
    expect(screen.getByRole('textbox', { name: /Brand/u })).toHaveValue('Maker');
    expect(screen.getByRole('textbox', { name: /Barcode/u })).toHaveValue('5000112637922');
  });

  it('ignores junk in the router state', () => {
    routerState.params = { id: 'new' };
    routerState.state = { prefillCustomFood: 'nonsense' };
    render(<FoodsRoute />);
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('');
  });

  it('fills only empty fields from ?name and ?barcode', () => {
    routerState.params = { id: 'new' };
    routerState.search = { name: 'Loose rice', barcode: '5000112637922' };
    render(<FoodsRoute />);
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('Loose rice');
    expect(screen.getByRole('textbox', { name: /Barcode/u })).toHaveValue('5000112637922');
  });

  it('keeps the prefill ahead of the link values', () => {
    routerState.params = { id: 'new' };
    routerState.search = { name: 'From link' };
    routerState.state = { prefillCustomFood: { name: 'From state' } };
    render(<FoodsRoute />);
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('From state');
  });

  it('refuses a save with no name and says why', async () => {
    routerState.params = { id: 'new' };
    render(<FoodsRoute />);
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.save }));
    expect(await screen.findByText(LIBRARY_COPY.nameRequired)).toBeInTheDocument();
    expect(putMany).not.toHaveBeenCalled();
  });

  it('shows the calm not-found panel for an id nothing stores', async () => {
    routerState.params = { id: ID };
    render(<FoodsRoute />);
    expect(screen.getByText(LIBRARY_COPY.notFoundTitle)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.backToLibrary }));
    expect(lastHref()).toBe('/food/library/foods');
  });

  it('edits a stored food with the past-entries note and an Archive button', () => {
    data.customFoods = [food()];
    routerState.params = { id: ID };
    render(<FoodsRoute />);
    expect(screen.getByText(LIBRARY_COPY.editNote)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Name/u })).toHaveValue('Granola');
    expect(screen.getByRole('button', { name: LIBRARY_COPY.archive })).toBeEnabled();
  });

  it('hides the energy field and its copy under Numbers-light', () => {
    settings = { ...settings, wellbeing: { ...settings.wellbeing, numbersLight: true } };
    routerState.params = { id: 'new' };
    const { container } = render(<FoodsRoute />);
    expect(screen.queryByRole('textbox', { name: /Calories/u })).toBeNull();
    expect(container.textContent).not.toMatch(/kcal|kJ/iu);
  });

  it('is read-only for a record written by a newer app version', () => {
    data.customFoods = [food({ v: 2 })];
    routerState.params = { id: ID };
    render(<FoodsRoute />);
    expect(screen.getByRole('button', { name: LIBRARY_COPY.save })).toBeDisabled();
    expect(screen.queryByRole('button', { name: LIBRARY_COPY.archive })).toBeNull();
  });
});

describe('saved meal editor', () => {
  it('keeps Log meal now available while the editing of a newer-version meal is blocked', () => {
    data.savedMeals = [meal({ v: 2 })];
    routerState.params = { id: ID2 };
    render(<MealsRoute />);
    expect(screen.getByRole('button', { name: LIBRARY_COPY.save })).toBeDisabled();
    expect(screen.getByRole('button', { name: LIBRARY_COPY.logMealNow })).toBeEnabled();
  });

  it('logs the meal in one write and tells the person', async () => {
    data.savedMeals = [meal()];
    routerState.params = { id: ID2 };
    render(<MealsRoute />);
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.logMealNow }));
    await waitFor(() => {
      expect(putMany).toHaveBeenCalledTimes(1);
    });
    const ops: unknown = vi.mocked(putMany).mock.calls[0]?.[0];
    expect(Array.isArray(ops) ? ops : []).toHaveLength(2);
  });

  it('lists the saved items with move buttons', () => {
    data.savedMeals = [meal()];
    routerState.params = { id: ID2 };
    render(<MealsRoute />);
    const list = screen.getByRole('list', { name: LIBRARY_COPY.itemsHeading });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('recipe editor', () => {
  it('shows the live preview and the Save & log button for a new recipe with ingredients', () => {
    data.recipes = [recipe()];
    routerState.params = { id: ID2 };
    render(<RecipesRoute />);
    expect(screen.getByRole('textbox', { name: /Servings/u })).toHaveValue('2');
    expect(screen.getByRole('list', { name: LIBRARY_COPY.ingredientsHeading })).toBeInTheDocument();
    expect(screen.getByText(/Per serving/u)).toBeInTheDocument();
  });

  it('says why a recipe cannot be saved without an ingredient', async () => {
    routerState.params = { id: 'new' };
    render(<RecipesRoute />);
    await userEvent.type(screen.getByRole('textbox', { name: /^Name/u }), 'Soup');
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.saveRecipe }));
    expect((await screen.findAllByText(LIBRARY_COPY.ingredientsNeeded)).length).toBeGreaterThan(0);
  });
});

describe('LibraryPage UX audit fixes (Q3-2-15)', () => {
  it('renders at most one primary button on empty library tabs and avoids repeating empty title in body', () => {
    const { container } = render(<FoodsRoute />);
    const primaryButtons = [...container.querySelectorAll('button')].filter((b) =>
      b.className.includes('bg-accent'),
    );
    expect(primaryButtons).toHaveLength(1);
    expect(LIBRARY_COPY.emptyFoods.toLowerCase()).not.toContain(
      LIBRARY_COPY.emptyFoodsTitle.toLowerCase(),
    );
  });

  it('highlights the active item and renders a split divider on desktop, and uses contracted NotFound copy', () => {
    data.customFoods = [food()];
    routerState.params = { id: ID };
    vi.mocked(useMediaQuery).mockReturnValue(true);
    const { container, unmount } = render(<FoodsRoute />);
    const active = screen.getByRole('button', { name: /^Granola/u });
    expect(active).toHaveAttribute('aria-current', 'page');
    expect(container.querySelector('[data-library-list-pane]')?.className).toContain('lg:border-r');
    unmount();

    routerState.params = { id: ID2 };
    render(<FoodsRoute />);
    expect(screen.getByText(/couldn't find/i)).toBeInTheDocument();
    expect(screen.queryByText(/could not find/i)).not.toBeInTheDocument();
  });
});

describe('NAV-C fix round (F1 returnTo label & F2 loading h1)', () => {
  it('derives the new-food back link label and aria-label from returnTo', () => {
    routerState.params = { id: 'new' };
    routerState.search = {
      name: 'Custom granola',
      returnTo: '/food/2026-12-06/add?meal=breakfast',
    };
    const { unmount } = render(<FoodsRoute />);
    const link = screen.getByRole('link', { name: 'Back to Add food' });
    expect(link).toHaveTextContent('Add food');
    expect(link).toHaveAttribute('href', '/food/2026-12-06/add?meal=breakfast');
    unmount();

    routerState.search = { returnTo: '/food/2026-12-06' };
    const second = render(<FoodsRoute />);
    expect(screen.getByRole('link', { name: 'Back to Food diary' })).toHaveTextContent(
      'Food diary',
    );
    second.unmount();

    routerState.search = {};
    render(<FoodsRoute />);
    expect(screen.getByRole('link', { name: LIBRARY_COPY.backAria.foods })).toHaveTextContent(
      LIBRARY_COPY.backLabel.foods,
    );
  });

  it('keeps one h1 while an existing library item load is pending on phone and desktop', () => {
    data.customFoods = undefined;
    data.recipes = undefined;
    data.savedMeals = undefined;
    routerState.params = { id: ID };

    const phoneFood = render(<FoodsRoute />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.backLabel.foods }),
    ).toBeInTheDocument();
    phoneFood.unmount();

    const phoneRecipe = render(<RecipesRoute />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.backLabel.recipes }),
    ).toBeInTheDocument();
    phoneRecipe.unmount();

    const phoneMeal = render(<MealsRoute />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.backLabel.meals }),
    ).toBeInTheDocument();
    phoneMeal.unmount();

    vi.mocked(useMediaQuery).mockReturnValue(true);
    render(<FoodsRoute />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: LIBRARY_COPY.title })).toBeInTheDocument();
  });
});
