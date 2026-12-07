import { describe, expect, it } from 'vitest';
import {
  PERF_CATALOG_SIZE,
  memorySource,
  percentile,
  perfQueries,
  plainLetters,
  runSearchPerf,
  seededRandom,
  syntheticCatalog,
  typo,
} from './perf';
import { run } from './perfEntry';

describe('search perf harness', () => {
  it('builds the same catalog for the same seed, shaped like bundle rows', () => {
    const first = syntheticCatalog(50);
    expect(syntheticCatalog(50)).toEqual(first);
    expect(syntheticCatalog(50, 7)).not.toEqual(first);
    expect(new Set(first.map((food) => food.key)).size).toBe(50);
    for (const food of first) {
      expect(food.key).toBe(`usda:${String(food.fdcId)}`);
      expect(food.basis).toBe('g');
      expect(['sr', 'foundation', 'fndds']).toContain(food.source);
      expect(food.nutrients.energyKcal).toBeGreaterThanOrEqual(0);
    }
    expect(syntheticCatalog()).toHaveLength(PERF_CATALOG_SIZE);
  });

  it('derives mixed, deterministic queries from names', () => {
    const names = ['Jalapeño, raw', 'Chicken breast, grilled', 'Oats'];
    const queries = perfQueries(names, 60);
    expect(queries).toHaveLength(60);
    expect(perfQueries(names, 60)).toEqual(queries);
    expect(queries).toContain('jalapeno');
    expect(queries.some((query) => query === query.toUpperCase() && /[A-Z]/.test(query))).toBe(
      true,
    );
    expect(queries.some((query) => query.includes(' '))).toBe(true);
    expect(() => perfQueries(['a, b'])).toThrow(/needs names/);
  });

  it('makes one-letter typos and strips diacritics', () => {
    const random = seededRandom(1);
    for (let i = 0; i < 20; i += 1) {
      const changed = typo('banana', random);
      expect(Math.abs(changed.length - 6)).toBeLessThanOrEqual(1);
    }
    expect(typo('egg', random)).toBe('egg');
    expect(plainLetters('crème fraîche')).toBe('creme fraiche');
    const values = Array.from({ length: 100 }, seededRandom(42));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  it('takes nearest-rank percentiles', () => {
    const sorted = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(sorted, 0.5)).toBe(50);
    expect(percentile(sorted, 0.95)).toBe(95);
    expect(percentile(sorted, 1)).toBe(100);
    expect(percentile([], 0.95)).toBe(0);
    expect(percentile([3], 0)).toBe(3);
  });

  it('serves only catalog foods from the memory source', async () => {
    const source = memorySource(syntheticCatalog(3));
    expect(await source.listCatalogFoods()).toHaveLength(3);
    expect(await source.listCustomFoods()).toEqual([]);
    expect(await source.listRecipes()).toEqual([]);
    expect(await source.listSavedMeals()).toEqual([]);
    expect(await source.getFoodCache('usda:1')).toBeUndefined();
  });

  it('times the real engine', async () => {
    let tick = 0;
    const result = await runSearchPerf(
      syntheticCatalog(200),
      perfQueries(['Chicken, raw'], 30),
      () => {
        tick += 1;
        return tick;
      },
    );
    expect(result).toMatchObject({
      foods: 200,
      queries: 30,
      buildMs: 1,
      p50Ms: 1,
      p95Ms: 1,
      maxMs: 1,
    });
    expect(result.meanMs).toBe(1);
    const empty = await runSearchPerf(syntheticCatalog(1), []);
    expect(empty).toMatchObject({ queries: 0, maxMs: 0, meanMs: 0 });
  });

  it('runs the browser entry on given rows', async () => {
    const result = await run(syntheticCatalog(120), 25);
    expect(result.foods).toBe(120);
    expect(result.queries).toBe(25);
    expect(result.p95Ms).toBeGreaterThanOrEqual(0);
  });
});
