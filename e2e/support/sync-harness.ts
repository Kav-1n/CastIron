import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { build } from 'vite';

/**
 * E2E sync helper (B4b). Test-only: it drives the account steps (and the Diagnostics KDF benchmark) B8's screens will
 * offer, through the public
 * `@/sync` API, on a routed same-origin page, so tests can set up multi-device scenarios before B8 exists:
 *
 * ```ts
 * await createAccount(page, account);          // routed page: register, store the key, queue local data
 * await page.goto('/today');                   // the app boots and its own engine syncs
 * ```
 *
 * `/__e2e/sync.html` loads `apps/web/src/sync/testing/e2eSync.ts`, bundled here on demand (ES modules, so the
 * crypto worker resolves next to it) together with a crypto worker built from the real
 * `workers/crypto.worker.ts`. Nothing is added to the app bundle and the app CSP is unchanged: the routed responses
 * never reach the server. The bundle has its own copy of the sync modules, so each step stops that copy's engine
 * before it returns; run steps before or between app navigations of the same page, never alongside an open app
 * page of the same context. Data edits and syncing go through the real app and its boot-started engine.
 *
 * Use `test.use({ serviceWorkers: 'block' })` in specs that call it, like the seeding helper.
 */

const WEB_ROOT = join(process.cwd(), 'apps', 'web');
const BASE = '/__e2e/';
const PAGE_PATH = `${BASE}sync.html`;
const MAIN_PATH = `${BASE}sync-main.js`;
const ENTRY_FILE = 'sync.js';
const GLOBAL_NAME = 'castironSync';

/** The version the app sends in `X-Castiron-Client` (boot reads the same field). */
const APP_VERSION = (
  JSON.parse(readFileSync(join(WEB_ROOT, 'package.json'), 'utf8')) as { version: string }
).version;

export interface AccountInput {
  readonly username: string;
  readonly passphrase: string;
  readonly deviceName: string;
}

type Failure = { readonly ok: false; readonly error: string };
type Result<T extends object = object> = ({ readonly ok: true } & T) | Failure;

interface SyncHarnessApi {
  readonly createAccountStep: (
    appVersion: string,
    username: string,
    passphrase: string,
    deviceName: string,
  ) => Promise<Result<{ recoveryKey: string }>>;
  readonly signInMergeStep: (
    appVersion: string,
    username: string,
    passphrase: string,
    deviceName: string,
  ) => Promise<Result>;
  readonly signOutRemoveDataStep: (
    appVersion: string,
  ) => Promise<Result<{ serverSignedOut: boolean }>>;
  readonly benchmarkKdfStep: (appVersion: string) => Promise<number>;
}

declare global {
  interface Window {
    castironSync?: SyncHarnessApi;
  }
}

interface BuiltFile {
  readonly fileName: string;
  readonly body: string | Uint8Array;
}

let bundle: Promise<ReadonlyMap<string, string | Uint8Array>> | null = null;

async function bundleSyncEntry(): Promise<ReadonlyMap<string, string | Uint8Array>> {
  const result = await build({
    configFile: false,
    root: WEB_ROOT,
    base: BASE,
    publicDir: false,
    logLevel: 'error',
    mode: 'production',
    // Library builds keep `process.env.NODE_ENV` (React reads it via the status store); the browser has no `process`.
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    resolve: { alias: { '@': join(WEB_ROOT, 'src') } },
    worker: { format: 'es' },
    build: {
      write: false,
      minify: false,
      target: 'es2022',
      lib: {
        entry: join(WEB_ROOT, 'src', 'sync', 'testing', 'e2eSync.ts'),
        formats: ['es'],
        fileName: () => ENTRY_FILE,
      },
    },
  });
  const files = new Map<string, string | Uint8Array>();
  const outputs = (Array.isArray(result) ? result : [result]) as unknown[];
  for (const output of outputs) {
    const items = (output as { output?: readonly Record<string, unknown>[] }).output ?? [];
    for (const item of items) {
      const file = toBuiltFile(item);
      if (file !== null) files.set(file.fileName, file.body);
    }
  }
  if (!files.has(ENTRY_FILE)) throw new Error('vite build produced no chunk for e2eSync.ts');
  if (![...files.keys()].some((name) => name.includes('crypto.worker'))) {
    throw new Error('vite build produced no crypto worker');
  }
  return files;
}

function toBuiltFile(item: Record<string, unknown>): BuiltFile | null {
  const fileName = item['fileName'];
  if (typeof fileName !== 'string') return null;
  const body = item['type'] === 'chunk' ? item['code'] : item['source'];
  if (typeof body === 'string' || body instanceof Uint8Array) return { fileName, body };
  return null;
}

function contentType(fileName: string): string {
  return fileName.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'application/octet-stream';
}

const routed = new WeakSet<Page>();

/** Opens the routed sync page with the helper loaded. Built once per test worker, routed once per page. */
async function openSyncPage(page: Page): Promise<void> {
  bundle ??= bundleSyncEntry();
  const files = await bundle;
  if (!routed.has(page)) {
    routed.add(page);
    await routeHarness(page, files);
  }
  await page.goto(PAGE_PATH);
  await page.waitForFunction((name) => name in window, GLOBAL_NAME, { timeout: 30_000 });
}

async function routeHarness(
  page: Page,
  files: ReadonlyMap<string, string | Uint8Array>,
): Promise<void> {
  await page.route(`**${BASE}**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === PAGE_PATH) {
      await route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sync harness</title></head><body><script type="module" src="${MAIN_PATH}"></script></body></html>`,
      });
      return;
    }
    if (path === MAIN_PATH) {
      await route.fulfill({
        contentType: contentType(MAIN_PATH),
        body: `import * as api from './${ENTRY_FILE}'; window.${GLOBAL_NAME} = api;`,
      });
      return;
    }
    const body = files.get(path.slice(BASE.length));
    if (body === undefined) {
      // Not ours (for example the seeding helper's page): let the next handler take it.
      await route.fallback();
      return;
    }
    await route.fulfill({
      contentType: contentType(path),
      body: typeof body === 'string' ? body : Buffer.from(body),
    });
  });
}

function assertOk<T extends object>(step: string, result: Result<T>): T {
  if (!result.ok) throw new Error(`sync harness: ${step} failed (${result.error})`);
  return result;
}

/** Creates the account on this device's database (queueing its local data). Returns the recovery key. */
export async function createAccount(page: Page, account: AccountInput): Promise<string> {
  await openSyncPage(page);
  const result = await page.evaluate(
    async ({ version, input }) => {
      const api = window.castironSync;
      if (api === undefined) throw new Error('sync harness not loaded');
      return api.createAccountStep(version, input.username, input.passphrase, input.deviceName);
    },
    { version: APP_VERSION, input: account },
  );
  return assertOk('createAccount', result).recoveryKey;
}

/** Signs this device in, answering Merge if its local data needs a choice. */
export async function signInMerge(page: Page, account: AccountInput): Promise<void> {
  await openSyncPage(page);
  const result = await page.evaluate(
    async ({ version, input }) => {
      const api = window.castironSync;
      if (api === undefined) throw new Error('sync harness not loaded');
      return api.signInMergeStep(version, input.username, input.passphrase, input.deviceName);
    },
    { version: APP_VERSION, input: account },
  );
  assertOk('signIn', result);
}

/** Signs this device out and deletes its database. Returns whether the server session was revoked. */
export async function signOutRemoveData(page: Page): Promise<boolean> {
  await openSyncPage(page);
  const result = await page.evaluate(async (version) => {
    const api = window.castironSync;
    if (api === undefined) throw new Error('sync harness not loaded');
    return api.signOutRemoveDataStep(version);
  }, APP_VERSION);
  return assertOk('signOut', result).serverSignedOut;
}

/** Runs the real Argon2id parameters once in the browser's crypto worker (§19 #3). Returns milliseconds. */
export async function benchmarkKdf(page: Page): Promise<number> {
  await openSyncPage(page);
  return page.evaluate(async (version) => {
    const api = window.castironSync;
    if (api === undefined) throw new Error('sync harness not loaded');
    return api.benchmarkKdfStep(version);
  }, APP_VERSION);
}
