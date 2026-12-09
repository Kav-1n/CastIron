import { expect, test } from '../support/test';
import { readDistManifestInfo, readHostLoad, writePerfJson } from './perf-utils';
import { bundleQ4QueriesEntry, type Q4QueriesResult } from './queries-bundle';

/**
 * Q4 Deliverable 4 — Heavy-profile query latencies (`npm run perf:queries`).
 *
 * Seeds B4a's two-year heavy profile (~15k diary entries, ~20k sets) into IndexedDB and times
 * B4a's five budget queries plus the reads behind Today and the food diary (50 runs each) across
 * all three projects (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`). Budget: p95 < 50 ms.
 */

test.use({ serviceWorkers: 'block' });

const PAGE_URL = '/__e2e/q4-queries.html';
const SCRIPT_URL = '/__e2e/q4-queries.js';
const RUNS = 50;
const BUDGET_P95_MS = 50;

interface Q4QueriesApi {
  readonly seedAndMeasureAll: (runs: number) => Promise<Q4QueriesResult>;
}

test.describe('Q4 Heavy-profile query performance', () => {
  test('times B4a five queries and Today/diary reads (50 runs each) on all three projects', async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name;
    test.setTimeout(360_000);

    const script = await bundleQ4QueriesEntry();

    await page.route(`**${SCRIPT_URL}`, (route) =>
      route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }),
    );
    await page.route(`**${PAGE_URL}`, (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Q4 Queries</title></head><body><main><h1>Q4 Queries</h1></main><script src="${SCRIPT_URL}"></script></body></html>`,
      }),
    );

    await page.goto(PAGE_URL);
    await page.waitForFunction(() => 'castironQ4Queries' in window);

    const loadStart = readHostLoad();
    const result = await page.evaluate(
      (runs) =>
        (
          window as unknown as { castironQ4Queries: Q4QueriesApi }
        ).castironQ4Queries.seedAndMeasureAll(runs),
      RUNS,
    );
    const loadEnd = readHostLoad();

    const budgeted = result.timings.filter((t) => t.budgeted);
    const failedQueries = budgeted.filter((t) => t.p95Ms >= BUDGET_P95_MS);
    const allPass = failedQueries.length === 0;
    const verdict = loadStart.counted
      ? allPass
        ? 'PASS'
        : 'FAIL'
      : `loaded, report only (${allPass ? 'all within budget' : `${String(failedQueries.length)} over budget`})`;

    const out = {
      measuredAt: new Date().toISOString(),
      project,
      manifest: readDistManifestInfo(),
      budgetP95Ms: BUDGET_P95_MS,
      runs: RUNS,
      loadStart,
      loadEnd,
      verdict,
      seedMs: result.seedMs,
      seedCounts: result.seed.counts,
      timings: result.timings,
    };
    const outPath = writePerfJson(`queries-${project}.json`, out);

    console.log(
      `[perf:queries ${project}] seeded in ${(result.seedMs / 1000).toFixed(1)}s (${String(result.seed.counts.diaryEntries ?? 0)} diary, ${String(result.seed.counts.sets ?? 0)} sets) | load=${String(loadStart.load1m)} (${loadStart.statusLabel}) => ${verdict}`,
    );
    for (const t of result.timings) {
      const tag = t.budgeted ? (t.p95Ms < BUDGET_P95_MS ? 'PASS' : 'OVER') : 'REF ';
      console.log(
        `  [${tag}] ${t.query.padEnd(28)} p50=${t.p50Ms.toFixed(2).padStart(6)}ms | p95=${t.p95Ms.toFixed(2).padStart(6)}ms | max=${t.maxMs.toFixed(2).padStart(6)}ms | rows=${String(t.rows)}`,
      );
    }
    console.log(`  raw JSON: ${outPath}`);

    expect(result.seed.counts.diaryEntries ?? 0).toBeGreaterThan(14_000);
    expect(result.seed.counts.sets ?? 0).toBeGreaterThan(18_000);
  });
});
