import { measureSearch, openSearchPerfPage } from '../fixtures/nutrition/searchPerf';
import { expect, test } from '../support/test';
import { readDistManifestInfo, readHostLoad, writePerfJson } from './perf-utils';

/**
 * Q4 Deliverable 3 — Food search latency (`npm run perf:search`).
 *
 * Runs B5a's `FoodSearchEngine` harness (`e2e/fixtures/nutrition/searchPerf.ts`) over the served
 * food catalog bundle (`/data/manifest.json`) with 240 mixed queries on `desktop-chromium`
 * (ARCH §16) and `iphone-webkit` (PRD §6 FD-1). Budget: p95 < 50 ms on both engines.
 */

test.use({ serviceWorkers: 'block' });

const QUERY_COUNT = 240;
const BUDGET_P95_MS = 50;

test.describe('Q4 Food search performance', () => {
  test('measures served food catalog search p95 on desktop-chromium and iphone-webkit', async ({
    page,
    request,
  }, testInfo) => {
    const project = testInfo.project.name;
    test.skip(
      project !== 'desktop-chromium' && project !== 'iphone-webkit',
      'Q4 measures food search on desktop-chromium and iphone-webkit (PRD FD-1, ARCH §16).',
    );
    test.setTimeout(180_000);

    const manifest = (await (await request.get('/data/manifest.json')).json()) as {
      readonly source?: string;
      readonly foods: { readonly url: string; readonly count: number };
    };
    const file = (await (await request.get(manifest.foods.url)).json()) as {
      readonly foods: readonly unknown[];
    };
    expect(file.foods).toHaveLength(manifest.foods.count);

    await openSearchPerfPage(page);

    const loadStart = readHostLoad();
    const result = await measureSearch(page, file.foods, QUERY_COUNT);
    const loadEnd = readHostLoad();

    const pass = result.p95Ms < BUDGET_P95_MS;
    const verdict = loadStart.counted
      ? pass
        ? 'PASS'
        : 'FAIL'
      : `loaded, report only (${pass ? 'within budget' : 'over budget'})`;

    const out = {
      measuredAt: new Date().toISOString(),
      project,
      manifest: readDistManifestInfo(),
      servedSource: manifest.source ?? 'unknown',
      foodsCount: result.foods,
      queries: result.queries,
      budgetP95Ms: BUDGET_P95_MS,
      loadStart,
      loadEnd,
      verdict,
      result,
    };
    const outPath = writePerfJson(`search-${project}.json`, out);
    console.log(
      `[perf:search ${project}] source=${out.servedSource} foods=${String(result.foods)} queries=${String(result.queries)} | build=${result.buildMs.toFixed(1)}ms p50=${result.p50Ms.toFixed(2)}ms p95=${result.p95Ms.toFixed(2)}ms max=${result.maxMs.toFixed(2)}ms (budget < ${String(BUDGET_P95_MS)}ms) | load=${String(loadStart.load1m)} (${loadStart.statusLabel}) => ${verdict} | ${outPath}`,
    );

    expect(result.foods).toBe(manifest.foods.count);
    expect(result.queries).toBe(QUERY_COUNT);
  });
});
