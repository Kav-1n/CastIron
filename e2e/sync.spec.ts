import type { BrowserContext, Page, Request } from '@playwright/test';
import { clientIpHeaders } from './support/client-ip';
import { seedRecords } from './support/seed';
import { expect, test, unexpectedErrors, watchConsoleErrors } from './support/test';

interface AccountInput {
  readonly username: string;
  readonly passphrase: string;
  readonly deviceName: string;
}

/**
 * B4b + B8 sync end to end, against the real server, in Chromium and WebKit. Account steps and the
 * Argon2id benchmark drive B8's real `/account/*` and `/diagnostics` UI screens. Records are
 * written with B4a's seed helper (`importData`). Every sync runs in the app itself.
 */

// page.route can't see requests a service worker makes, so keep the worker out of these pages.
test.use({ serviceWorkers: 'block' });

/**
 * The offline phases abort `/api/` requests the way a dropped connection fails them, and the browser logs each one
 * as a failed resource load. Reconnecting toggles the context offline for a moment to fire a real `online` event,
 * which WebKit reports for an API request in flight as an internal error. On a loaded machine the toggle can also
 * catch a lazy sync chunk (engine, comlink, crypto worker) still downloading after the reload before it; the app
 * loads it again (`retryLoadLater`, `crypto-client.ts`), and this test proves it by converging. The boot step's
 * catalog check (`/data/manifest.json`, `db/catalog.ts`) can also start after the context went offline; `loadCatalog`
 * never rejects, keeps the stored catalog and runs again on the next start. Only those lines, only for `/api/` and
 * `/data/` URLs and the app's own `/assets/*.js` chunks, are allowed (they are the deliberate outage).
 */
const OFFLINE_FETCH = [
  /^console\.error: Failed to load resource: (net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/(api\/|data\/|assets\/[\w.-]+\.js:)/,
];

const PASSPHRASE = 'quiet orbit lantern maple drift';
const DB_NAME = 'castiron';
/**
 * Lazily loaded sync code: never fetched by a local-only visit (ARCHITECTURE §10). The lifecycle (with `state`, `keys`
 * and `statusShare`, in its own chunk or split out) loads only when an identity exists or an account notice arrives,
 * the rest only when it is signed in or an account operation runs.
 */
const SYNC_CHUNK =
  /\/assets\/(engine|account|crypto\.worker|lifecycle|state|keys|statusShare)-[\w-]+\.js$/;

function uniqueAccount(deviceName: string): AccountInput {
  const suffix = Math.random().toString(16).slice(2, 12).padEnd(10, '0');
  return { username: `e2e${suffix}`, passphrase: PASSPHRASE, deviceName };
}

let idCounter = 0;
function recordId(): string {
  idCounter += 1;
  const tail = (Date.now() * 1000 + idCounter).toString(16).slice(-12).padStart(12, '0');
  return `00000000-0000-4000-8000-${tail}`;
}

function water(id: string, ml: number): Record<string, unknown> {
  return {
    id,
    day: '2026-12-06',
    loggedAt: Date.parse('2026-12-06T12:00:00Z'),
    amount: { value: ml, unit: 'ml' },
  };
}

/** Every row of an object store in the app's database. Call only on an app page (the database exists). */
async function readStore(page: Page, store: string): Promise<{ id: string }[]> {
  return page.evaluate(
    ({ dbName, storeName }) =>
      new Promise<{ id: string }[]>((resolve, reject) => {
        const open = indexedDB.open(dbName);
        open.onerror = () => {
          reject(new Error(`open failed: ${String(open.error)}`));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction(storeName, 'readonly').objectStore(storeName).getAll();
          request.onsuccess = () => {
            db.close();
            resolve(request.result as { id: string }[]);
          };
          request.onerror = () => {
            db.close();
            reject(new Error(`read failed: ${String(request.error)}`));
          };
        };
      }),
    { dbName: DB_NAME, storeName: store },
  );
}

async function waterIds(page: Page): Promise<string[]> {
  return (await readStore(page, 'waterLogs')).map((row) => row.id).sort();
}

async function outboxCount(page: Page): Promise<number> {
  return (await readStore(page, 'outbox')).length;
}

async function openToday(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 30_000,
  });
}

async function confirmRecoveryKitOnPage(page: Page, submitLabel: string): Promise<string> {
  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  const groupContainer = page.getByTestId('recovery-kit-groups');
  const groups = (await groupContainer.locator('span.font-bold').allTextContents()).map((g) =>
    g.trim(),
  );
  expect(groups).toHaveLength(6);

  const promptText =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(promptText);
  if (!match) {
    throw new Error(`Unexpected recovery kit prompt: ${promptText}`);
  }
  const firstNum = Number(match[1]);
  const secondNum = Number(match[2]);
  await page.getByLabel(`Group ${String(firstNum)}`).fill(groups[firstNum - 1] ?? '');
  await page.getByLabel(`Group ${String(secondNum)}`).fill(groups[secondNum - 1] ?? '');
  await page.getByRole('button', { name: submitLabel }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForLoadState('networkidle');
  return groups.join('-');
}

async function createAccount(page: Page, account: AccountInput): Promise<string> {
  await page.goto('/account/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(account.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(account.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(account.deviceName);
  await page.getByRole('button', { name: 'Create account & upload local data' }).click();
  return confirmRecoveryKitOnPage(page, 'Confirm recovery kit');
}

async function signInMerge(page: Page, account: AccountInput): Promise<void> {
  await page.goto('/account/signin');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(account.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(account.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(account.deviceName);
  await page.getByRole('button', { name: 'Sign in' }).click();

  const choiceHeading = page.getByText('This device already has local data');
  const accountHeading = page.getByRole('heading', { level: 1, name: /Account & Sync/i });
  await expect(choiceHeading.or(accountHeading)).toBeVisible({ timeout: 60_000 });
  if (await choiceHeading.isVisible()) {
    await page.getByRole('button', { name: 'Continue & sync' }).click();
    await expect(accountHeading).toBeVisible({ timeout: 60_000 });
  }
  await page.waitForLoadState('networkidle');
}

async function signOutRemoveData(page: Page): Promise<boolean> {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  if (await sidebar.isVisible()) {
    await sidebar.getByRole('link', { name: 'Account', exact: true }).click();
  } else {
    const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
    await bottomNav.getByRole('link', { name: 'More', exact: true }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: /Account & Sync/i })
      .click();
  }
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Sign out/i })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign Out' })).toBeVisible({
    timeout: 30_000,
  });

  const logoutPromise = page.waitForResponse(
    (res) =>
      new URL(res.url()).pathname === '/api/auth/logout' && res.request().method() === 'POST',
    { timeout: 30_000 },
  );

  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
    .click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Sign out & remove data' }).click();

  const logoutRes = await logoutPromise;
  await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
    timeout: 30_000,
  });
  return logoutRes.ok();
}

async function benchmarkKdf(page: Page): Promise<number> {
  await page.goto('/diagnostics');
  await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Measure key derivation' }).click();
  const statusLocator = page.getByText(/^Key derivation took [\d,]+ ms\.$/);
  await expect(statusLocator).toBeVisible({ timeout: 90_000 });
  const text = (await statusLocator.textContent()) ?? '';
  const match = /^Key derivation took ([\d,]+) ms\.$/.exec(text.trim());
  return Number((match?.[1] ?? '0').replace(/,/g, ''));
}

/**
 * Sync waits are generous: a cold WebKit boot (catalog, then the lazy engine and crypto worker, then a key unlock)
 * on a loaded machine running parallel workers took up to 30 s before its first pull in repeated runs.
 */
const SYNC_TIMEOUT = 90_000;

/** Waits until this device has pushed everything and holds exactly `ids`. */
async function expectSynced(page: Page, ids: readonly string[]): Promise<void> {
  await expect
    .poll(async () => ({ ids: await waterIds(page), outbox: await outboxCount(page) }), {
      timeout: SYNC_TIMEOUT,
    })
    .toEqual({ ids: [...ids].sort(), outbox: 0 });
}

/** The app's own JS chunks each page is downloading, counted from the page's `goOffline` on. */
const chunkDownloads = new WeakMap<Page, Set<Request>>();

function trackChunkDownloads(page: Page): void {
  if (chunkDownloads.has(page)) return;
  const open = new Set<Request>();
  chunkDownloads.set(page, open);
  const isChunk = (request: Request): boolean => {
    const { pathname } = new URL(request.url());
    return pathname.startsWith('/assets/') && pathname.endsWith('.js');
  };
  page.on('request', (request) => {
    if (isChunk(request)) open.add(request);
  });
  const done = (request: Request): void => {
    open.delete(request);
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
}

async function goOffline(page: Page): Promise<void> {
  trackChunkDownloads(page);
  await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
}

/**
 * Restores the API and fires a real `online` event, the engine's reconnect trigger. The toggle waits until the page
 * downloads no app chunk (K44): going offline, even for a moment, cuts every download in flight. A cut card chunk is
 * imported once more by itself (`quietChunk`), but WebKit keeps a failed module fetch in its module map for the life
 * of the document, so a cut *dependency* of a lazy card fails every later import of that card, and the card ends on
 * its error boundary (React logs that with `console.error`). That is the browser's rule, not the outage this test is
 * about, so the test keeps chunk downloads out of the toggle.
 */
async function goOnline(context: BrowserContext, page: Page): Promise<void> {
  await page.unroute('**/api/**');
  const open = chunkDownloads.get(page);
  if (open !== undefined) {
    await expect
      .poll(() => open.size, { timeout: 30_000, message: 'app chunks still downloading' })
      .toBe(0);
  }
  await context.setOffline(true);
  await context.setOffline(false);
}

/** The `/api/` requests each page has in flight, counted from `trackApiRequests` on. */
const apiRequests = new WeakMap<Page, Set<Request>>();

function trackApiRequests(page: Page): void {
  const open = new Set<Request>();
  apiRequests.set(page, open);
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) open.add(request);
  });
  const done = (request: Request): void => {
    open.delete(request);
  };
  page.on('requestfinished', done);
  page.on('requestfailed', done);
}

/**
 * Waits until this device has pushed `ids` and no API request is in flight. A navigation cancels a request in flight,
 * and WebKit reports that as a page error (K42).
 */
async function settleSync(page: Page, ids: readonly string[]): Promise<void> {
  await expectSynced(page, ids);
  await expect
    .poll(() => apiRequests.get(page)?.size, { timeout: 30_000, message: 'API still in flight' })
    .toBe(0);
}

/**
 * Waits until this document has asked for the engine's code (its chunk has arrived; the chunks it imports are asked
 * for at the same time, and `goOnline` waits for any still downloading). `goOnline`'s toggle then cuts none of it.
 */
async function engineLoaded(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .some((entry) => /\/assets\/engine-[\w-]+\.js$/.test(entry.name)),
        ),
      { timeout: SYNC_TIMEOUT },
    )
    .toBe(true);
}

/**
 * Playwright can't see a request's `keepalive` flag, so an init script marks keepalive fetches with this header. It
 * is test instrumentation only: the route below strips it before the request reaches the server.
 */
const KEEPALIVE_MARK = 'x-e2e-keepalive';
/** §7.5: the pending batch is resent with `keepalive` only when its body is at most 60 KiB. */
const KEEPALIVE_MAX_BYTES = 60 * 1024;

function markKeepaliveFetches(header: string): void {
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (init?.keepalive !== true) return original(input, init);
    const headers = new Headers(init.headers);
    headers.set(header, '1');
    return original(input, { ...init, headers });
  };
}

test.describe('B4b sync', () => {
  test('a signed-out visit never downloads the engine, the account code or the crypto worker', async ({
    page,
  }, testInfo) => {
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const requested: string[] = [];
    page.on('request', (request) => {
      requested.push(new URL(request.url()).pathname);
    });
    await openToday(page);
    // Give the idle boot steps (catalog, sync, housekeeping) time to run.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1_000);
    expect(requested.filter((path) => SYNC_CHUNK.test(path))).toEqual([]);
    expect(requested.some((path) => path.startsWith('/assets/'))).toBe(true);
  });

  test('sign out removing data deletes the database and revokes the session', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const requested: string[] = [];
    page.on('request', (request) => {
      requested.push(new URL(request.url()).pathname);
    });
    const id = recordId();
    await seedRecords(page, { waterLogs: [water(id, 250)] });
    await createAccount(page, uniqueAccount('Phone'));
    await openToday(page);
    await expectSynced(page, [id]);
    // A signed-in boot does load the lazy sync code (the pattern above matches real chunk names). Polled: the harness's
    // own engine copy can already have pushed the seeded record while creating the account, so the app can look synced before its idle boot
    // step has fetched the lifecycle and then the engine chunk.
    await expect
      .poll(() => requested.some((path) => /\/assets\/engine-[\w-]+\.js$/.test(path)), {
        timeout: SYNC_TIMEOUT,
      })
      .toBe(true);

    expect(await signOutRemoveData(page)).toBe(true);
    const names = await page.evaluate(async () =>
      (await indexedDB.databases()).map((db) => db.name),
    );
    expect(names).not.toContain(DB_NAME);

    // The app starts again empty and signed out.
    await openToday(page);
    expect(await waterIds(page)).toEqual([]);
  });

  test('the Argon2id benchmark runs in this browser (§19 #3)', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    const ms = await benchmarkKdf(page);
    expect(ms).toBeGreaterThan(0);
    // Read by the hand-off note (json reporter); the iPhone measurement waits for a real device.
    testInfo.annotations.push({ type: 'argon2id-ms', description: String(Math.round(ms)) });
  });

  test.describe(() => {
    test.use({ allowedConsoleErrors: OFFLINE_FETCH });

    test('two devices converge: sign up, Merge, offline edits on both, reconnect', async ({
      page,
      context,
      browser,
    }, testInfo) => {
      test.setTimeout(480_000);
      const ip = clientIpHeaders(testInfo);
      await context.setExtraHTTPHeaders(ip(0));
      const account = uniqueAccount('Phone');

      // Device A: local data, then a new account; the app pushes it.
      const a1 = recordId();
      await seedRecords(page, { waterLogs: [water(a1, 300)] });
      trackApiRequests(page);
      await createAccount(page, account);
      await settleSync(page, [a1]);
      await openToday(page);
      await expectSynced(page, [a1]);

      // Device B: its own local data, then sign in with Merge; the app pulls A's and pushes its own.
      // The same device profile as A, on its own storage (a second device).
      const { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } =
        testInfo.project.use;
      const contextB = await browser.newContext({
        ...(baseURL === undefined ? {} : { baseURL }),
        ...(viewport === undefined ? {} : { viewport }),
        ...(userAgent === undefined ? {} : { userAgent }),
        ...(deviceScaleFactor === undefined ? {} : { deviceScaleFactor }),
        ...(isMobile === undefined ? {} : { isMobile }),
        ...(hasTouch === undefined ? {} : { hasTouch }),
        serviceWorkers: 'block',
        extraHTTPHeaders: ip(1),
      });
      const watchB = watchConsoleErrors(contextB);
      try {
        const pageB = await contextB.newPage();
        const b1 = recordId();
        await seedRecords(pageB, { waterLogs: [water(b1, 400)] });
        trackApiRequests(pageB);
        await signInMerge(pageB, { ...account, deviceName: 'Laptop' });
        await settleSync(pageB, [a1, b1]);
        await openToday(pageB);
        await expectSynced(pageB, [a1, b1]);

        // A picks up B's record on its next start.
        await openToday(page);
        await expectSynced(page, [a1, b1]);

        // Both go offline and each records something.
        await goOffline(page);
        await goOffline(pageB);
        const a2 = recordId();
        const b2 = recordId();
        await seedRecords(page, { waterLogs: [water(a2, 500)] });
        await seedRecords(pageB, { waterLogs: [water(b2, 600)] });
        await openToday(page);
        await openToday(pageB);
        await expect.poll(() => outboxCount(page), { timeout: SYNC_TIMEOUT }).toBe(1);
        await expect.poll(() => outboxCount(pageB), { timeout: SYNC_TIMEOUT }).toBe(1);

        // Both engines finish loading first: the toggle in `goOnline` must not cut their code.
        await engineLoaded(page);
        await engineLoaded(pageB);

        // Reconnect: A pushes first, then B pushes and pulls, then A pulls on its next trigger.
        await goOnline(context, page);
        await expect.poll(() => outboxCount(page), { timeout: SYNC_TIMEOUT }).toBe(0);
        await goOnline(contextB, pageB);
        await expectSynced(pageB, [a1, a2, b1, b2]);
        await goOnline(context, page);
        await expectSynced(page, [a1, a2, b1, b2]);

        // Same records, field for field.
        const byId = (rows: { id: string }[]): string =>
          JSON.stringify([...rows].sort((x, y) => x.id.localeCompare(y.id)));
        expect(byId(await readStore(pageB, 'waterLogs'))).toBe(
          byId(await readStore(page, 'waterLogs')),
        );
      } finally {
        await contextB.close();
      }
      expect(watchB.csp, 'CSP console errors on device B').toEqual([]);
      expect(unexpectedErrors(watchB.errors, OFFLINE_FETCH), 'console errors on device B').toEqual(
        [],
      );
    });

    /**
     * SYNC-LOAD: the connection drops after the engine chunk arrived but before chunks it statically imports did.
     * WebKit keeps a failed static dependency of an `import()` for the life of the page, so only a loader that imports
     * nothing until every file has arrived can finish once the connection is back.
     */
    test('the engine loads after the connection drops on its code, without a reload', async ({
      page,
      context,
      browser,
    }, testInfo) => {
      test.setTimeout(480_000);
      const ip = clientIpHeaders(testInfo);
      await context.setExtraHTTPHeaders(ip(0));
      const account = uniqueAccount('Phone');
      const a1 = recordId();
      await seedRecords(page, { waterLogs: [water(a1, 300)] });
      await createAccount(page, account);
      await openToday(page);
      await expectSynced(page, [a1]);

      // A second record waits in the outbox, then the app starts while the engine's own code can't download.
      await goOffline(page);
      const a2 = recordId();
      await seedRecords(page, { waterLogs: [water(a2, 500)] });
      const engineCode = /\/assets\/(transport|logical-keys)-[\w-]+\.js$/;
      let cut = 0;
      await page.route(engineCode, (route) => {
        cut += 1;
        return route.abort('internetdisconnected');
      });
      await openToday(page);
      // Not zero: the pattern still names real chunks of the engine.
      await expect.poll(() => cut, { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);
      await page.waitForLoadState('networkidle');
      expect(await outboxCount(page)).toBe(1);

      // The connection is back. No reload from here on.
      await page.unroute(engineCode);
      let navigations = 0;
      page.on('framenavigated', (frame) => {
        if (frame === page.mainFrame()) navigations += 1;
      });
      await goOnline(context, page);
      await expectSynced(page, [a1, a2]);
      expect(navigations).toBe(0);

      // The server holds both records, once each: a new empty device receives exactly them.
      const { baseURL, viewport, userAgent, isMobile, hasTouch } = testInfo.project.use;
      const contextB = await browser.newContext({
        ...(baseURL === undefined ? {} : { baseURL }),
        ...(viewport === undefined ? {} : { viewport }),
        ...(userAgent === undefined ? {} : { userAgent }),
        ...(isMobile === undefined ? {} : { isMobile }),
        ...(hasTouch === undefined ? {} : { hasTouch }),
        serviceWorkers: 'block',
        extraHTTPHeaders: ip(1),
      });
      try {
        const pageB = await contextB.newPage();
        await signInMerge(pageB, { ...account, deviceName: 'Laptop' });
        await openToday(pageB);
        await expectSynced(pageB, [a1, a2]);
      } finally {
        await contextB.close();
      }
    });

    test('leaving the page resends the pending batch with keepalive (§19 #5)', async ({
      page,
      browserName,
    }, testInfo) => {
      // §19 #5 asks for WebKit. In Chromium, Playwright's page routes never saw the keepalive request a leaving
      // document sends (observed in B4b), so the assertion can't be made there.
      test.skip(browserName !== 'webkit', 'Keepalive on pagehide is verified in WebKit (§19 #5).');
      test.setTimeout(240_000);
      await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
      await page.addInitScript(markKeepaliveFetches, KEEPALIVE_MARK);
      const a1 = recordId();
      await seedRecords(page, { waterLogs: [water(a1, 300)] });
      await createAccount(page, uniqueAccount('Phone'));
      await openToday(page);
      await expectSynced(page, [a1]);

      // Ordinary pushes fail (pulls still work), so the engine keeps its persisted batch; only a keepalive gets through.
      let failedPushes = 0;
      let pushFailed: (() => void) | undefined;
      const keepalives: { bytes: number; status: number }[] = [];
      await page.route('**/api/sync/push', async (route) => {
        const request = route.request();
        if ((await request.headerValue(KEEPALIVE_MARK)) === null) {
          failedPushes += 1;
          await route.abort('internetdisconnected');
          pushFailed?.();
          pushFailed = undefined;
          return;
        }
        const headers = Object.fromEntries(
          Object.entries(request.headers()).filter(([name]) => name !== KEEPALIVE_MARK),
        );
        const response = await route.fetch({ headers });
        keepalives.push({
          bytes: request.postDataBuffer()?.byteLength ?? 0,
          status: response.status(),
        });
        await route.fulfill({ response });
      });

      const a2 = recordId();
      await seedRecords(page, { waterLogs: [water(a2, 500)] });
      await openToday(page);
      await expect.poll(() => failedPushes, { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);
      expect(await outboxCount(page)).toBe(1);

      // Leave right after a failed push. That push ends the engine's run, and the retry waits at least about 1.6 s
      // (BACKOFF_BASE_MS with jitter), so no pull is in flight when the page goes: WebKit reports a fetch cancelled by
      // navigation as "Fetch API cannot load … due to access control checks", which the console guard would catch.
      await new Promise<void>((resolve) => {
        pushFailed = resolve;
      });
      // Leaving the page (a real pagehide) sends the batch with keepalive; the server accepts it.
      await page.goto('/today');
      await expect.poll(() => keepalives.length, { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);
      for (const sent of keepalives) {
        expect(sent.status).toBe(200);
        expect(sent.bytes).toBeGreaterThan(0);
        expect(sent.bytes).toBeLessThanOrEqual(KEEPALIVE_MAX_BYTES);
      }

      // The next ordinary push replays the same batch and clears the outbox.
      await page.unroute('**/api/sync/push');
      await expectSynced(page, [a1, a2]);
    });
  });
});
