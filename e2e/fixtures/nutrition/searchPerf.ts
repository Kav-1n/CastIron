import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'vite';

/**
 * Loads the search performance entry (`apps/web/src/features/nutrition/search/perfEntry.ts`) on a routed page of the
 * app's origin, the way `e2e/support/seed.ts` loads the seed entry: bundled on demand into an IIFE, so nothing ships
 * in the app bundle and the app CSP is unchanged. Exposes `window.castironSearchPerf.run(foods | null, count)`.
 */

const WEB_ROOT = join(process.cwd(), 'apps', 'web');
const PAGE_PATH = '/__e2e/search-perf.html';
const SCRIPT_PATH = '/__e2e/search-perf.js';
export const SEARCH_PERF_GLOBAL = 'castironSearchPerf';

export interface SearchPerfResult {
  readonly foods: number;
  readonly queries: number;
  readonly buildMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly meanMs: number;
}

interface SearchPerfApi {
  readonly run: (
    foods: readonly unknown[] | null,
    queryCount?: number,
  ) => Promise<SearchPerfResult>;
}

declare global {
  interface Window {
    castironSearchPerf?: SearchPerfApi;
  }
}

let bundle: Promise<string> | null = null;

async function bundleEntry(): Promise<string> {
  const result = await build({
    configFile: false,
    root: WEB_ROOT,
    publicDir: false,
    logLevel: 'error',
    mode: 'production',
    resolve: { alias: { '@': join(WEB_ROOT, 'src') } },
    build: {
      write: false,
      // Minified like the shipped worker, so the timings reflect production code.
      minify: true,
      target: 'es2022',
      lib: {
        entry: join(WEB_ROOT, 'src', 'features', 'nutrition', 'search', 'perfEntry.ts'),
        formats: ['iife'],
        name: SEARCH_PERF_GLOBAL,
        fileName: () => 'search-perf.js',
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as unknown[];
  for (const output of outputs) {
    const files = (output as { output?: readonly { type: string; code?: string }[] }).output ?? [];
    const chunk = files.find((file) => file.type === 'chunk' && typeof file.code === 'string');
    if (chunk?.code !== undefined) return chunk.code;
  }
  throw new Error('vite build produced no chunk for search/perfEntry.ts');
}

/** Opens the perf page on the app's origin with the entry loaded. Built once per test worker. */
export async function openSearchPerfPage(page: Page): Promise<void> {
  bundle ??= bundleEntry();
  const code = await bundle;
  await page.route(`**${PAGE_PATH}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Search perf</title></head><body><script src="${SCRIPT_PATH}"></script></body></html>`,
    }),
  );
  await page.route(`**${SCRIPT_PATH}`, (route) =>
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: code }),
  );
  await page.goto(PAGE_PATH);
  await page.waitForFunction((name) => name in window, SEARCH_PERF_GLOBAL);
}

/** Runs the measurement in the page: `foods` null means the synthetic 13,600-food catalog. */
export async function measureSearch(
  page: Page,
  foods: readonly unknown[] | null,
  queryCount: number,
): Promise<SearchPerfResult> {
  return page.evaluate(
    async ({ rows, count }) => {
      const api = window.castironSearchPerf;
      if (api === undefined) throw new Error('search perf entry not loaded');
      return api.run(rows, count);
    },
    { rows: foods, count: queryCount },
  );
}
