import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'vite';

/**
 * E2E seeding helper (B4a amendment). Seeds IndexedDB through the app's real import path before the app is opened:
 *
 * ```ts
 * test('shows seeded water', async ({ page }) => {
 *   await seedRecords(page, { waterLogs: [{ id, day, loggedAt, amount: { value: 500, unit: 'ml' } }] });
 *   await page.goto('/today');
 * });
 * ```
 *
 * Call it in a fresh context **before the first app navigation**: it opens `/__e2e/seed.html`, a routed page on the
 * app's origin that runs `apps/web/src/db/testing/e2eSeed.ts` (bundled here on demand into an IIFE, so nothing ships
 * in the app bundle and the app CSP is unchanged). Records are written without envelopes; the helper stamps them
 * deterministically (node id `e2e5eed000000001`, time 2026-12-06T12:00Z) and imports them with `importData()`.
 * It throws if the file is rejected or any record fails validation, listing the failures.
 *
 * `importData` writes with `enqueue: true`, so seeding creates outbox rows only when `syncState.identity` is present.
 * A fresh signed-out context has none, so seeded records start with an empty outbox there.
 */

const WEB_ROOT = join(process.cwd(), 'apps', 'web');
const PAGE_PATH = '/__e2e/seed.html';
const SCRIPT_PATH = '/__e2e/seed.js';
const GLOBAL_NAME = 'castironSeed';

/** Records to seed per synced table, without envelopes (`id` plus the table's fields). */
export type SeedRecordsInput = Readonly<
  Record<string, readonly Readonly<Record<string, unknown>>[]>
>;

export interface SeedReport {
  readonly ok: boolean;
  readonly error?: string;
  readonly imported: number;
  readonly unchanged: number;
  readonly failed: readonly {
    readonly table: string;
    readonly index: number;
    readonly id: string | null;
    readonly message: string;
  }[];
  readonly failedTotal: number;
  readonly unknownTables: readonly string[];
}

interface SeedApi {
  readonly seedRecords: (records: SeedRecordsInput) => Promise<SeedReport>;
  readonly importFile: (file: unknown) => Promise<SeedReport>;
}

declare global {
  interface Window {
    castironSeed?: SeedApi;
  }
}

let bundle: Promise<string> | null = null;

async function bundleSeedEntry(): Promise<string> {
  const result = await build({
    configFile: false,
    root: WEB_ROOT,
    publicDir: false,
    logLevel: 'error',
    mode: 'production',
    resolve: { alias: { '@': join(WEB_ROOT, 'src') } },
    build: {
      write: false,
      minify: false,
      target: 'es2022',
      lib: {
        entry: join(WEB_ROOT, 'src', 'db', 'testing', 'e2eSeed.ts'),
        formats: ['iife'],
        name: GLOBAL_NAME,
        fileName: () => 'seed.js',
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as unknown[];
  for (const output of outputs) {
    const files = (output as { output?: readonly { type: string; code?: string }[] }).output ?? [];
    const chunk = files.find((file) => file.type === 'chunk' && typeof file.code === 'string');
    if (chunk?.code !== undefined) return chunk.code;
  }
  throw new Error('vite build produced no chunk for db/testing/e2eSeed.ts');
}

/** Opens the seed page on the app's origin with the helper loaded. Built once per test worker. */
async function openSeedPage(page: Page): Promise<void> {
  bundle ??= bundleSeedEntry();
  const code = await bundle;
  await page.route(`**${PAGE_PATH}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Seed</title></head><body><script src="${SCRIPT_PATH}"></script></body></html>`,
    }),
  );
  await page.route(`**${SCRIPT_PATH}`, (route) =>
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: code }),
  );
  await page.goto(PAGE_PATH);
  await page.waitForFunction((name) => name in window, GLOBAL_NAME);
}

function assertImported(report: SeedReport): SeedReport {
  if (!report.ok) throw new Error(`seed: file rejected (${report.error ?? 'unknown'})`);
  if (report.failedTotal > 0) {
    const lines = report.failed.map(
      (f) => `${f.table}[${String(f.index)}] ${f.id ?? '(no id)'}: ${f.message}`,
    );
    throw new Error(`seed: ${String(report.failedTotal)} record(s) rejected\n${lines.join('\n')}`);
  }
  if (report.unknownTables.length > 0) {
    throw new Error(`seed: unknown tables ${report.unknownTables.join(', ')}`);
  }
  return report;
}

/** Stamps the records deterministically and imports them. Throws if any record is rejected. */
export async function seedRecords(page: Page, records: SeedRecordsInput): Promise<SeedReport> {
  await openSeedPage(page);
  const report = await page.evaluate(async (input) => {
    const api = window.castironSeed;
    if (api === undefined) throw new Error('seed helper not loaded');
    return api.seedRecords(input);
  }, records);
  return assertImported(report);
}

/** Imports a complete export file (object or JSON text) as-is. Throws if any record is rejected. */
export async function seedExport(page: Page, file: unknown): Promise<SeedReport> {
  await openSeedPage(page);
  const report = await page.evaluate(async (input) => {
    const api = window.castironSeed;
    if (api === undefined) throw new Error('seed helper not loaded');
    return api.importFile(input);
  }, file);
  return assertImported(report);
}
