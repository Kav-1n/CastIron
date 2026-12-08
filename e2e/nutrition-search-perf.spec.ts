import { measureSearch, openSearchPerfPage } from './fixtures/nutrition/searchPerf';
import { expectWithinBudget, startLoadSample } from './support/perf-budget';
import { expect, test } from './support/test';

/**
 * B5a search performance (spec lines 138-140): the real search engine (`FoodSearchEngine`, MiniSearch) in a real
 * browser, p95 under 50 ms over at least 200 mixed queries on a deterministic 13,600-food synthetic catalog. A second
 * test measures the catalog the server actually serves (the manifest's foods file) and reports its numbers.
 * Chromium only: one engine is enough for a budget check, and WebKit timings on this machine are not representative.
 */

// page.route can't see requests a service worker makes; keep the worker out so the perf page is always routed.
test.use({ serviceWorkers: 'block' });

const QUERY_COUNT = 240;
const P95_BUDGET_MS = 50;

test.describe('Food search performance', () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== 'chromium', 'Search performance is measured on Chromium only');
    // Bundling the entry with Vite and indexing 13,600 foods take a few seconds.
    test.setTimeout(120_000);
  });

  test('[FD-1] performance: p95 under 50 ms over 240 mixed queries on 13,600 foods', async ({
    page,
  }, info) => {
    await openSearchPerfPage(page);
    const load = startLoadSample();
    const result = await measureSearch(page, null, QUERY_COUNT);
    const loadPerCore = load.stop();
    info.annotations.push({ type: 'search-perf (synthetic)', description: JSON.stringify(result) });
    console.log(`search perf (synthetic 13,600): ${JSON.stringify(result)}`);
    expect(result.foods).toBe(13_600);
    expect(result.queries).toBe(QUERY_COUNT);
    expectWithinBudget(info, {
      label: 'Search p95 (synthetic 13,600 foods)',
      measuredMs: result.p95Ms,
      budgetMs: P95_BUDGET_MS,
      load: loadPerCore,
    });
  });

  test('[FD-1] performance: measures the served food bundle', async ({ page, request }, info) => {
    const manifest = (await (await request.get('/data/manifest.json')).json()) as {
      readonly source?: string;
      readonly foods: { readonly url: string; readonly count: number };
    };
    const file = (await (await request.get(manifest.foods.url)).json()) as {
      readonly foods: readonly unknown[];
    };
    expect(file.foods).toHaveLength(manifest.foods.count);

    await openSearchPerfPage(page);
    const load = startLoadSample();
    const result = await measureSearch(page, file.foods, QUERY_COUNT);
    const loadPerCore = load.stop();
    const label = `search perf (served bundle, source ${manifest.source ?? 'unknown'}, ${String(manifest.foods.count)} foods)`;
    info.annotations.push({ type: label, description: JSON.stringify(result) });
    console.log(`${label}: ${JSON.stringify(result)}`);
    expect(result.foods).toBe(manifest.foods.count);
    expectWithinBudget(info, {
      label: 'Search p95 (served bundle)',
      measuredMs: result.p95Ms,
      budgetMs: P95_BUDGET_MS,
      load: loadPerCore,
    });
  });
});
