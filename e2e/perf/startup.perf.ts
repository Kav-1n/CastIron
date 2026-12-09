import type { BrowserContextOptions } from '@playwright/test';
import { buildLoadedA11yDataset } from '../a11y/helpers';
import { localDay, seedJourney } from '../support/records';
import { expect, test } from '../support/test';
import { readDistManifestInfo, readHostLoad, summarizeSamples, writePerfJson } from './perf-utils';

/**
 * Q4 Deliverable 1b — Startup time (`npm run perf:startup`).
 *
 * Measures 10 cold visits (fresh context seeded before its first app navigation — no service worker
 * or cached files yet) and 10 warm visits (seeded context with active SW and populated caches) from
 * navigation start (`performance.timeOrigin` = 0) to the first frame where `/today` shows its data
 * with its heading and main actions visible and enabled.
 *
 * Report-only (no PRD §9 budget; coordinator decision 2026-12-06). Files a finding with an owner
 * task if warm-start p95 exceeds 1,000 ms.
 */

const VISITS = 10;
const WARM_FINDING_THRESHOLD_MS = 1_000;

async function measureTodayLoadMs(page: import('@playwright/test').Page): Promise<number> {
  await page.goto('/today', { waitUntil: 'domcontentloaded' });
  // Wait for Today's heading, Nutrition meter data, and primary quick action to be visible and enabled.
  await page.locator('h1').first().waitFor({ state: 'visible', timeout: 30_000 });
  await page
    .getByRole('meter', { name: /Protein/i })
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 });
  const logFoodBtn = page.getByRole('button', { name: /Log food/i }).first();
  await expect(logFoodBtn).toBeVisible({ timeout: 15_000 });
  await expect(logFoodBtn).toBeEnabled({ timeout: 15_000 });

  // Measure at the next animation frame after data + actions are painted and interactive.
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        requestAnimationFrame(() => {
          resolve(Number(performance.now().toFixed(2)));
        });
      }),
  );
}

test.describe('Q4 Startup latency (cold & warm)', () => {
  test('measures 10 cold and 10 warm /today visits on desktop-chromium and iphone-webkit', async ({
    browser,
    baseURL,
    viewport,
    deviceScaleFactor,
    isMobile,
    hasTouch,
    userAgent,
  }, testInfo) => {
    const project = testInfo.project.name;
    test.skip(
      project !== 'desktop-chromium' && project !== 'iphone-webkit',
      'Q4 measures startup on desktop-chromium and iphone-webkit.',
    );
    test.setTimeout(300_000);

    const contextOptions: BrowserContextOptions = {
      ...(baseURL !== undefined ? { baseURL } : {}),
      ...(viewport !== null ? { viewport } : {}),
      ...(deviceScaleFactor !== undefined ? { deviceScaleFactor } : {}),
      isMobile,
      hasTouch,
      ...(userAgent !== undefined ? { userAgent } : {}),
    };

    const today = localDay();
    const dataset = buildLoadedA11yDataset(today, { includeActiveWorkout: false });
    const loadStart = readHostLoad();

    // 1. 10 cold visits: fresh context seeded before its first app navigation (no SW / HTTP cache yet)
    const coldSamples: number[] = [];
    for (let i = 0; i < VISITS; i += 1) {
      const ctx = await browser.newContext({
        ...contextOptions,
        serviceWorkers: 'block',
      });
      try {
        const page = await ctx.newPage();
        await seedJourney(page, dataset);
        const ms = await measureTodayLoadMs(page);
        coldSamples.push(ms);
      } finally {
        await ctx.close();
      }
    }

    // 2. 10 warm visits: one context with SW active and caches warm, 10 navigations to /today
    const warmSamples: number[] = [];
    const warmCtx = await browser.newContext({
      ...contextOptions,
      serviceWorkers: 'allow',
    });
    try {
      const page = await warmCtx.newPage();
      // Seed via temporary route before first navigation (SW not yet installed, so page.route works)
      await seedJourney(page, dataset);
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      // Prime visit: install & activate service worker + warm caches
      await measureTodayLoadMs(page);
      await page.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
        }
      });
      // One reload so SW controls the page
      await measureTodayLoadMs(page);

      for (let i = 0; i < VISITS; i += 1) {
        // Navigate via blank page so each warm visit performs a clean top-level document navigation
        await page.goto('about:blank');
        const ms = await measureTodayLoadMs(page);
        warmSamples.push(ms);
      }
    } finally {
      await warmCtx.close();
    }

    const loadEnd = readHostLoad();
    const cold = summarizeSamples(coldSamples);
    const warm = summarizeSamples(warmSamples);
    const warmNeedsFinding = warm.p95Ms > WARM_FINDING_THRESHOLD_MS;

    const out = {
      measuredAt: new Date().toISOString(),
      project,
      manifest: readDistManifestInfo(),
      visits: VISITS,
      reportOnly: true,
      warmFindingThresholdMs: WARM_FINDING_THRESHOLD_MS,
      warmNeedsFinding,
      loadStart,
      loadEnd,
      cold: { ...cold, samplesMs: coldSamples },
      warm: { ...warm, samplesMs: warmSamples },
    };
    const outPath = writePerfJson(`startup-${project}.json`, out);
    console.log(
      `[perf:startup ${project}] cold p50=${String(cold.p50Ms)}ms p95=${String(cold.p95Ms)}ms | warm p50=${String(warm.p50Ms)}ms p95=${String(warm.p95Ms)}ms (finding if warm p95 > ${String(WARM_FINDING_THRESHOLD_MS)}ms: ${warmNeedsFinding ? 'YES' : 'no'}) | load=${String(loadStart.load1m)} (${loadStart.statusLabel}) | ${outPath}`,
    );

    expect(coldSamples).toHaveLength(VISITS);
    expect(warmSamples).toHaveLength(VISITS);
  });
});
