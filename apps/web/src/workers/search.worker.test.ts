import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FoodUsage, FoodUsageMap } from '@castiron/core/nutrition';
import type { CatalogFood, TableRecord } from '@castiron/core/schema';
import {
  CATALOG_SYNC_WAIT_MS,
  FoodSearchEngine,
  createSearchApi,
  type SearchHit,
  type SearchSource,
} from './search.worker.ts';

type CustomFood = TableRecord<'customFoods'>;
type Recipe = TableRecord<'recipes'>;
type SavedMeal = TableRecord<'savedMeals'>;

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let fdc = 100;

function catalog(
  name: string,
  source: CatalogFood['source'] = 'sr',
  extra: Partial<CatalogFood> = {},
): CatalogFood {
  fdc += 1;
  const food: CatalogFood = {
    key: `usda:${fdc}`,
    fdcId: fdc,
    source,
    name,
    aliases: [],
    category: null,
    basis: 'g',
    nutrients: { energyKcal: 100, proteinG: 5 },
    portions: [],
    ...extra,
  };
  return food;
}

function envelope(n: number, hlc = 'h1') {
  return { id: uuid(n), v: 1, fieldHlc: {}, hlc, deleted: false, updatedAt: 0 };
}

function customFood(
  n: number,
  name: string,
  hlc = 'h1',
  extra: Partial<CustomFood> = {},
): CustomFood {
  return {
    ...envelope(n, hlc),
    name,
    brand: null,
    barcode: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 200, proteinG: 10 } },
    gPerMl: null,
    portions: [],
    category: '',
    notes: '',
    archived: false,
    ...extra,
  } as unknown as CustomFood;
}

function recipe(n: number, name: string): Recipe {
  return {
    ...envelope(n),
    name,
    servings: 2,
    cookedWeightG: null,
    ingredients: [
      {
        id: uuid(900 + n),
        foodKey: 'usda:1',
        source: 'usda',
        name: 'Oats',
        brand: null,
        qty: 100,
        unit: 'g',
        portionLabel: null,
        per: { amount: 100, unit: 'g', nutrients: { energyKcal: 380, proteinG: 13 } },
        resolvedQty: 100,
        portions: [],
        totals: { energyKcal: 380, proteinG: 13 },
      },
    ],
    notes: '',
    archived: false,
  } as unknown as Recipe;
}

function meal(n: number, name: string, itemNames: string[]): SavedMeal {
  return {
    ...envelope(n),
    name,
    sectionHint: null,
    archived: false,
    items: itemNames.map((itemName, i) => ({
      id: uuid(800 + i),
      foodKey: null,
      source: 'quick',
      name: itemName,
      brand: null,
      qty: 1,
      unit: 'serving',
      portionLabel: null,
      per: null,
      resolvedQty: null,
      portions: [],
      totals: { energyKcal: 100 },
    })),
  } as unknown as SavedMeal;
}

interface FakeData {
  catalog: CatalogFood[];
  custom: CustomFood[];
  recipes: Recipe[];
  meals: SavedMeal[];
  cache: Map<string, { key: string; food: unknown }>;
}

function fakeSource(data: FakeData): SearchSource & { calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const count = (name: string) => {
    calls[name] = (calls[name] ?? 0) + 1;
  };
  return {
    calls,
    listCatalogFoods: () => (count('catalog'), Promise.resolve(data.catalog)),
    listCustomFoods: () => (count('custom'), Promise.resolve(data.custom)),
    listRecipes: () => (count('recipes'), Promise.resolve(data.recipes)),
    listSavedMeals: () => (count('meals'), Promise.resolve(data.meals)),
    listFoodCache: () => (count('cache'), Promise.resolve([...data.cache.values()])),
  };
}

function emptyData(): FakeData {
  return { catalog: [], custom: [], recipes: [], meals: [], cache: new Map() };
}

const names = (hits: readonly SearchHit[]) =>
  hits.map((hit) => (hit.kind === 'meal' ? hit.meal.name : hit.food.name));

/** A UPC-shard item as `foodCache` stores it. */
function upcFood(name: string, brand: string | null = null): Record<string, unknown> {
  return {
    name,
    brand,
    basis: 'g',
    nutrients: { energyKcal: 450, proteinG: 9 },
    servingSize: 50,
    servingUnit: 'g',
    household: null,
    discontinued: false,
    fdcId: 1,
  };
}

function cacheRow(data: FakeData, key: string, food: unknown): void {
  data.cache.set(key, { key, food });
}

function usageOf(
  foodKey: string,
  count: number,
  latest: Partial<FoodUsage['latest']> = {},
): FoodUsage {
  return {
    foodKey,
    count,
    lastUsedAt: 1,
    usual: { qty: 1, unit: 'serving', portionLabel: null },
    sections: {},
    hours: [],
    latest: {
      foodKey,
      source: 'usda',
      name: 'x',
      brand: null,
      qty: 100,
      unit: 'g',
      resolvedQty: 100,
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 50 } },
      portions: [],
      ...latest,
    },
  };
}

describe('FoodSearchEngine', () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it('indexes every kind and returns typed hits', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Banana, raw', 'sr', { category: 'Fruits' }));
    data.custom.push(customFood(1, 'Banana bread', 'h1', { category: 'Baking' }));
    data.recipes.push(recipe(2, 'Banana oat porridge'));
    data.meals.push(meal(3, 'Breakfast bowl', ['Banana', 'Yogurt']));
    const engine = new FoodSearchEngine(fakeSource(data));
    expect(await engine.init()).toBe(4);
    const result = engine.search('banana');
    expect(result.total).toBe(4);
    const kinds = result.hits.map((hit) => hit.kind).sort();
    expect(kinds).toEqual(['catalog', 'custom', 'meal', 'recipe']);
    const custom = result.hits.find((hit) => hit.kind === 'custom');
    expect(custom?.kind === 'custom' && custom.category).toBe('Baking');
    expect(custom?.kind === 'custom' && custom.food.foodKey).toBe(`custom:${uuid(1)}`);
    const mealHit = result.hits.find((hit) => hit.kind === 'meal');
    expect(mealHit?.kind === 'meal' && mealHit.meal.items).toHaveLength(2);
  });

  it('ranks an exact name above a fuzzy match', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Maple syrup'), catalog('Apple'), catalog('Apple pie'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(names(engine.search('apple').hits)[0]).toBe('Apple');
  });

  it('still finds a food with a one-letter typo', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Broccoli, raw'), catalog('Carrots, raw'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(names(engine.search('brocolli').hits)).toContain('Broccoli, raw');
    expect(names(engine.search('brocoli').hits)[0]).toBe('Broccoli, raw');
  });

  it('folds accents and case through the shared normalizer', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Crème fraîche'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(names(engine.search('CREME FRAICHE').hits)).toEqual(['Crème fraîche']);
  });

  it('matches aliases', async () => {
    const data = emptyData();
    data.catalog.push(
      catalog('Chicken, broilers or fryers, breast, meat only, cooked', 'sr', {
        aliases: ['chicken breast, cooked'],
      }),
    );
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(engine.search('chicken breast cooked').total).toBe(1);
  });

  it('orders equal matches by source tier: Foundation/SR, then FNDDS, then branded', async () => {
    const data = emptyData();
    const fndds = catalog('Oatmeal', 'fndds');
    const sr = catalog('Oatmeal', 'sr');
    data.catalog.push(fndds, sr);
    cacheRow(data, 'upc:00000000000017', upcFood('Oatmeal'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    const ids = engine.search('oatmeal').hits.map((hit) => hit.id);
    expect(ids).toEqual([sr.key, fndds.key, 'upc:00000000000017']);
  });

  it('puts personal use ahead of the source tier', async () => {
    const data = emptyData();
    const sr = catalog('Rice, white, cooked', 'sr');
    const fndds = catalog('Rice, white, cooked', 'fndds');
    data.catalog.push(sr, fndds);
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(engine.search('rice').hits[0]?.id).toBe(sr.key);
    const usage: FoodUsageMap = { [fndds.key]: usageOf(fndds.key, 12) };
    await engine.setUsage(usage);
    expect(engine.search('rice').hits[0]?.id).toBe(fndds.key);
  });

  it('indexes every cached UPC and Open Food Facts food, logged or not', async () => {
    const data = emptyData();
    cacheRow(data, 'upc:00012345678905', upcFood('Crunchy granola', 'Hillside'));
    // B5b-1 may store an OFF product in the UPC item's per-100 shape or as a ready loggable food.
    cacheRow(data, 'off:00099999999999', { ...upcFood('Sparkling lemon water'), basis: 'ml' });
    cacheRow(data, 'off:00088888888888', {
      name: 'Seed crackers',
      brand: 'Nordic',
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 480, fatG: 30, fiberG: Number.NaN } },
      portions: [
        { label: 'cracker', amount: 12 },
        { label: '', amount: 3 },
      ],
      gPerMl: null,
    });
    const engine = new FoodSearchEngine(fakeSource(data));
    expect(await engine.init()).toBe(3);
    const granola = engine.search('granola').hits[0];
    expect(granola?.kind).toBe('cached');
    expect(granola?.kind === 'cached' && granola.food).toMatchObject({
      foodKey: 'upc:00012345678905',
      source: 'usdaBranded',
      brand: 'Hillside',
      portions: [{ label: 'serving', amount: 50 }],
    });
    expect(names(engine.search('hillside').hits)).toEqual(['Crunchy granola']);
    const lemon = engine.search('lemon').hits[0];
    expect(lemon?.kind === 'cached' && lemon.food).toMatchObject({
      foodKey: 'off:00099999999999',
      source: 'off',
      per: { amount: 100, unit: 'ml' },
    });
    const crackers = engine.search('nordic').hits[0];
    expect(crackers?.kind === 'cached' && crackers.food).toEqual({
      foodKey: 'off:00088888888888',
      source: 'off',
      name: 'Seed crackers',
      brand: 'Nordic',
      per: { amount: 100, unit: 'g', nutrients: { energyKcal: 480, fatG: 30 } },
      portions: [{ label: 'cracker', amount: 12 }],
      gPerMl: null,
    });
  });

  it('follows foodCache writes and clears, never bringing a cleared food back from usage', async () => {
    const data = emptyData();
    const source = fakeSource(data);
    const engine = new FoodSearchEngine(source);
    await engine.init();
    expect(engine.search('granola').total).toBe(0);
    cacheRow(data, 'upc:00012345678905', upcFood('Crunchy granola'));
    await engine.refresh(['foodCache']);
    expect(engine.search('granola').total).toBe(1);
    await engine.setUsage({
      'upc:00012345678905': usageOf('upc:00012345678905', 3, {
        name: 'Crunchy granola',
        source: 'usdaBranded',
      }),
    });
    // Usage only changes the boost; it never re-reads the cache.
    expect(source.calls['cache']).toBe(2);
    data.cache.clear();
    await engine.refresh(['foodCache']);
    expect(engine.search('granola').total).toBe(0);
    expect(engine.size()).toBe(0);
  });

  it('skips cache rows it cannot read, and keeps the index when the cache read fails', async () => {
    const data = emptyData();
    cacheRow(data, 'upc:00000000000001', { ...upcFood('Bad basis'), basis: 'oz' });
    cacheRow(data, 'off:00000000000002', { brand: 'No name' });
    cacheRow(data, 'off:00000000000003', {
      name: 'No per',
      per: { amount: 0, unit: 'g', nutrients: {} },
    });
    cacheRow(data, 'off:00000000000004', 'not an object');
    cacheRow(data, 'usda:5', upcFood('Wrong prefix'));
    cacheRow(data, 'upc:00000000000006', upcFood('Good bar'));
    const source = fakeSource(data);
    const engine = new FoodSearchEngine(source);
    expect(await engine.init()).toBe(1);
    expect(names(engine.search('bar').hits)).toEqual(['Good bar']);
    source.listFoodCache = () => Promise.reject(new Error('IndexedDB closed'));
    await engine.refresh(['foodCache']);
    expect(names(engine.search('bar').hits)).toEqual(['Good bar']);
  });

  it('updates a custom food incrementally without rebuilding the catalog', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Yogurt, plain'));
    data.custom.push(customFood(1, 'Protein shake'));
    const source = fakeSource(data);
    const engine = new FoodSearchEngine(source);
    await engine.init();
    expect(source.calls['catalog']).toBe(1);

    data.custom[0] = customFood(1, 'Chocolate protein shake', 'h2');
    data.custom.push(customFood(2, 'Overnight oats'));
    await engine.refresh(['customFoods']);
    expect(source.calls['catalog']).toBe(1);
    expect(source.calls['custom']).toBe(2);
    expect(names(engine.search('chocolate').hits)).toEqual(['Chocolate protein shake']);
    expect(names(engine.search('overnight').hits)).toEqual(['Overnight oats']);
    expect(engine.search('protein shake').total).toBe(1);
    expect(engine.size()).toBe(3);
  });

  it('removes deleted and archived foods', async () => {
    const data = emptyData();
    data.custom.push(customFood(1, 'Protein shake'), customFood(2, 'Protein bar'));
    data.meals.push(meal(3, 'Protein lunch', ['Tuna']));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(engine.search('protein').total).toBe(3);
    data.custom.splice(0, 1);
    data.custom[0] = customFood(2, 'Protein bar', 'h2', { archived: true });
    data.meals.length = 0;
    await engine.refresh(['customFoods', 'savedMeals']);
    expect(engine.search('protein').total).toBe(0);
    expect(engine.size()).toBe(0);
  });

  it('skips archived custom foods, recipes and meals on the first build', async () => {
    const data = emptyData();
    data.custom.push(customFood(1, 'Oat bar', 'h1', { archived: true }), customFood(2, 'Oat cake'));
    data.recipes.push({ ...recipe(3, 'Oat porridge'), archived: true }, recipe(4, 'Oat soup'));
    data.meals.push(
      { ...meal(5, 'Oat breakfast', ['Oats']), archived: true },
      meal(6, 'Oat snack', ['Oats']),
    );
    const engine = new FoodSearchEngine(fakeSource(data));
    expect(await engine.init()).toBe(3);
    expect(names(engine.search('oat').hits).sort()).toEqual(['Oat cake', 'Oat snack', 'Oat soup']);
  });

  it('drops a record when it is archived and brings it back when it is restored, without a reload', async () => {
    const data = emptyData();
    data.custom.push(customFood(1, 'Hemp seeds'));
    data.recipes.push(recipe(2, 'Hemp pesto'));
    data.meals.push(meal(3, 'Hemp salad', ['Hemp']));
    const source = fakeSource(data);
    const engine = new FoodSearchEngine(source);
    await engine.init();
    expect(engine.search('hemp').total).toBe(3);

    data.custom[0] = customFood(1, 'Hemp seeds', 'h2', { archived: true });
    data.recipes[0] = { ...recipe(2, 'Hemp pesto'), archived: true };
    data.meals[0] = { ...meal(3, 'Hemp salad', ['Hemp']), archived: true };
    await engine.refresh(['customFoods', 'recipes', 'savedMeals']);
    expect(engine.search('hemp').total).toBe(0);

    data.custom[0] = customFood(1, 'Hemp seeds', 'h3');
    data.recipes[0] = recipe(2, 'Hemp pesto');
    data.meals[0] = meal(3, 'Hemp salad', ['Hemp']);
    await engine.refresh(['customFoods', 'recipes', 'savedMeals']);
    expect(names(engine.search('hemp').hits).sort()).toEqual([
      'Hemp pesto',
      'Hemp salad',
      'Hemp seeds',
    ]);
    expect(source.calls['catalog']).toBe(1);
  });

  it('picks up catalog rows that arrive after the first build', async () => {
    const data = emptyData();
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(engine.search('lentils').total).toBe(0);
    data.catalog.push(catalog('Lentils, cooked'));
    await engine.refresh(['catalogFoods', 'diaryEntries']);
    expect(engine.search('lentils').total).toBe(1);
  });

  it('ignores refreshes before init and unknown tables', async () => {
    const source = fakeSource(emptyData());
    const engine = new FoodSearchEngine(source);
    await engine.refresh(['customFoods']);
    expect(source.calls['custom']).toBeUndefined();
    await engine.init();
    await engine.refresh(['workouts']);
    expect(source.calls['custom']).toBe(1);
  });

  it('filters by kind, caps the limit and returns nothing for an empty query', async () => {
    const data = emptyData();
    for (let i = 0; i < 80; i++) data.catalog.push(catalog(`Cheese variety ${i}`));
    data.custom.push(customFood(1, 'Cheese toastie'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(engine.search('cheese').hits).toHaveLength(50);
    expect(engine.search('cheese', { limit: 5 }).hits).toHaveLength(5);
    expect(engine.search('cheese').total).toBe(81);
    expect(names(engine.search('cheese', { kinds: ['custom'] }).hits)).toEqual(['Cheese toastie']);
    expect(engine.search('   ').hits).toEqual([]);
    expect(engine.search('!!!').total).toBe(0);
  });

  it('falls back to any-term matching when no food has every term', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Spinach, raw'));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    expect(names(engine.search('spinach zzzzqx').hits)).toEqual(['Spinach, raw']);
  });

  it('matches multi-add lines to loggable foods only', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Egg, whole, boiled'));
    data.meals.push(meal(1, 'Toast plate', ['Toast']));
    const engine = new FoodSearchEngine(fakeSource(data));
    await engine.init();
    const [egg, toast, none] = engine.matchLines(['eggs boiled', 'toast plate', 'xylophone']);
    expect(egg?.food.name).toBe('Egg, whole, boiled');
    expect(toast).toBeNull();
    expect(none).toBeNull();
  });

  it('exposes the same operations through the comlink API', async () => {
    const data = emptyData();
    data.catalog.push(catalog('Pear, raw'));
    const engine = new FoodSearchEngine(fakeSource(data));
    const api = createSearchApi(engine);
    expect(await api.init()).toBe(1);
    expect(api.size()).toBe(1);
    expect((await api.search('pear')).hits).toHaveLength(1);
    expect((await api.matchLines(['pear']))[0]?.food.name).toBe('Pear, raw');
    const spy = vi.spyOn(engine, 'refresh');
    await api.refresh(['catalogFoods']);
    expect(spy).toHaveBeenCalledWith(['catalogFoods']);
    await api.setUsage({});
  });

  it('waits for an in-flight worker catalog refresh before answering exposed search and matchLines (K65 n-5)', async () => {
    const data = emptyData();
    const baseSource = fakeSource(data);
    let releaseCatalog: (() => void) | null = null;
    let holdNextCatalog = false;
    const source: SearchSource = {
      ...baseSource,
      listCatalogFoods: () => {
        if (!holdNextCatalog) return baseSource.listCatalogFoods();
        return new Promise((resolve) => {
          releaseCatalog = () => {
            resolve([...data.catalog]);
          };
        });
      },
    };
    const engine = new FoodSearchEngine(source);
    const api = createSearchApi(engine);
    expect(await api.init()).toBe(0);

    // Simulate `castiron-data` triggering an asynchronous worker-side catalog re-read after commit.
    data.catalog.push(catalog('Olive oil, extra virgin'));
    holdNextCatalog = true;
    const backgroundRefresh = engine.refresh(['catalogFoods']);

    let searchResolved = false;
    let matchResolved = false;
    const searchPromise = api.search('olive oil').then((res) => {
      searchResolved = true;
      return res;
    });
    const matchPromise = api.matchLines(['olive oil']).then((res) => {
      matchResolved = true;
      return res;
    });
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    expect(searchResolved).toBe(false);
    expect(matchResolved).toBe(false);

    (releaseCatalog as (() => void) | null)?.();
    await backgroundRefresh;
    expect((await searchPromise).hits[0]?.kind).toBe('catalog');
    expect((await matchPromise)[0]?.food.name).toBe('Olive oil, extra virgin');
  });

  it('does not reject exposed queries when an in-flight catalog refresh fails (K65 n-5)', async () => {
    const data = emptyData();
    data.custom.push(customFood(1, 'Home oats'));
    const baseSource = fakeSource(data);
    let failCatalog = false;
    const source: SearchSource = {
      ...baseSource,
      listCatalogFoods: () =>
        failCatalog
          ? Promise.reject(new Error('DatabaseClosedError'))
          : baseSource.listCatalogFoods(),
    };
    const engine = new FoodSearchEngine(source);
    const api = createSearchApi(engine);
    await api.init();

    failCatalog = true;
    const failedRefresh = engine.refresh(['catalogFoods']).catch(() => undefined);
    const matched = await api.matchLines(['home oats']);
    await failedRefresh;
    expect(matched[0]?.food.name).toBe('Home oats');
  });

  it('bounds the catalog refresh wait so a hung IndexedDB read falls back to memory after the limit (R2F minor-1)', async () => {
    vi.useFakeTimers();
    try {
      const data = emptyData();
      data.custom.push(customFood(1, 'Home oats'));
      const baseSource = fakeSource(data);
      let hangCatalog = false;
      const source: SearchSource = {
        ...baseSource,
        listCatalogFoods: () =>
          hangCatalog ? new Promise<never>(() => undefined) : baseSource.listCatalogFoods(),
      };
      const engine = new FoodSearchEngine(source);
      const api = createSearchApi(engine);
      await api.init();

      // Simulate a catalog re-read whose IndexedDB request hangs forever (e.g. after an iOS background resume).
      hangCatalog = true;
      void engine.refresh(['catalogFoods']);

      let searchDone = false;
      let matchDone = false;
      const searchPromise = api.search('home oats').then((res) => {
        searchDone = true;
        return res;
      });
      const matchPromise = api.matchLines(['home oats']).then((res) => {
        matchDone = true;
        return res;
      });

      await vi.advanceTimersByTimeAsync(CATALOG_SYNC_WAIT_MS - 1);
      expect(searchDone).toBe(false);
      expect(matchDone).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(searchDone).toBe(true);
      expect(matchDone).toBe(true);
      expect((await searchPromise).hits[0]?.kind).toBe('custom');
      expect((await matchPromise)[0]?.food.name).toBe('Home oats');

      // The hung sync was evicted on timeout, so the next query answers immediately without another 4 s stall.
      const immediate = await api.search('home oats');
      expect(immediate.total).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('bounds exposed api.refresh for catalogFoods and evicts the hung sync so the next query answers at once (R2F2 minor-1)', async () => {
    vi.useFakeTimers();
    try {
      const data = emptyData();
      data.custom.push(customFood(1, 'Home oats'));
      const baseSource = fakeSource(data);
      let hangCatalog = false;
      const source: SearchSource = {
        ...baseSource,
        listCatalogFoods: () =>
          hangCatalog ? new Promise<never>(() => undefined) : baseSource.listCatalogFoods(),
      };
      const engine = new FoodSearchEngine(source);
      const api = createSearchApi(engine);
      await api.init();

      hangCatalog = true;
      let rejected: unknown = null;
      const refreshPromise = api.refresh(['catalogFoods']).catch((err: unknown) => {
        rejected = err;
      });
      await vi.advanceTimersByTimeAsync(CATALOG_SYNC_WAIT_MS - 1);
      expect(rejected).toBeNull();

      await vi.advanceTimersByTimeAsync(1);
      await refreshPromise;
      expect(rejected).toBeInstanceOf(Error);
      // Evicted on timeout: an immediate query answers without waiting another 4 s.
      expect((await api.search('home oats')).total).toBe(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a late older catalog snapshot if a newer catalog sync already applied (R2F2 nit-1 probe P1)', async () => {
    const data = emptyData();
    const baseSource = fakeSource(data);
    let resolveStale: ((rows: readonly CatalogFood[]) => void) | null = null;
    let holdFirst = false;
    const source: SearchSource = {
      ...baseSource,
      listCatalogFoods: () => {
        if (holdFirst) {
          holdFirst = false;
          return new Promise<readonly CatalogFood[]>((resolve) => {
            resolveStale = resolve;
          });
        }
        return baseSource.listCatalogFoods();
      },
    };
    const engine = new FoodSearchEngine(source);
    await engine.init();

    // Start refresh #1 while catalog is still empty; it hangs holding the older snapshot.
    holdFirst = true;
    const staleRefresh = engine.refresh(['catalogFoods']);
    await engine.waitForCatalogSync(10);

    // Newer release commits and refresh #2 applies it.
    data.catalog.push(catalog('Banana, raw'));
    await engine.refresh(['catalogFoods']);
    expect(engine.search('banana').total).toBe(1);

    // Refresh #1 finally settles late with the older empty snapshot: it must not overwrite the newer index.
    (resolveStale as ((rows: readonly CatalogFood[]) => void) | null)?.([]);
    await staleRefresh;
    expect(engine.search('banana').total).toBe(1);
  });
});
