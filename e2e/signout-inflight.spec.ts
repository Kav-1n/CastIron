import type { Page, Request, Route } from '@playwright/test';
import { clientIpHeaders } from './support/client-ip';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * K42: a request still in flight when the user signs out must be aborted by the app, not left for the next document
 * navigation to cancel (WebKit logs that as "Fetch API cannot load … due to access control checks"), and must never
 * reach the server after the session was revoked (a 401 the browser logs as a console error).
 *
 * Nothing here is timing-dependent: `page.route` holds the request open, so it is in flight for exactly as long as the
 * test says. The default console guard stays on, with no `allowedConsoleErrors`; it is what fails these tests when
 * the fix is missing.
 */

// page.route can't see requests a service worker makes, so keep the worker out of these pages.
test.use({ serviceWorkers: 'block' });

const PASSPHRASE = 'quiet orbit lantern maple drift';
const SYNC_TIMEOUT = 90_000;

function uniqueAccount(): { username: string; passphrase: string; deviceName: string } {
  const suffix = Math.random().toString(16).slice(2, 12).padEnd(10, '0');
  return { username: `e2e${suffix}`, passphrase: PASSPHRASE, deviceName: 'Phone' };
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

async function openToday(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 30_000,
  });
}

async function createAccount(page: Page): Promise<void> {
  const account = uniqueAccount();
  await page.goto('/account/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(account.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(account.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(account.deviceName);
  await page.getByRole('button', { name: 'Create account & upload local data' }).click();

  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  const groups = (
    await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
  ).map((g) => g.trim());
  expect(groups).toHaveLength(6);
  const prompt =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(prompt);
  if (!match) throw new Error(`Unexpected recovery kit prompt: ${prompt}`);
  const first = Number(match[1]);
  const second = Number(match[2]);
  await page.getByLabel(`Group ${String(first)}`).fill(groups[first - 1] ?? '');
  await page.getByLabel(`Group ${String(second)}`).fill(groups[second - 1] ?? '');
  await page.getByRole('button', { name: 'Confirm recovery kit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
}

/** Client-side navigation to the Account & Sync screen (the sidebar on desktop, More on the phone layout). */
async function openAccount(page: Page): Promise<void> {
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
}

/** From the Account & Sync screen to the Sign Out screen (client-side). */
async function openSignOut(page: Page): Promise<void> {
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Sign out/i })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sign Out' })).toBeVisible({
    timeout: 30_000,
  });
}

/** On the Sign Out screen: choose what happens to the data, confirm, and wait until the sign-out has finished. */
async function signOut(page: Page, removeData: boolean): Promise<void> {
  if (removeData) {
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
      .click();
  }
  const logout = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/auth/logout' &&
      response.request().method() === 'POST',
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  if (removeData) {
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Sign out & remove data' }).click();
    await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
      timeout: 30_000,
    });
  } else {
    await expect(page.getByText(/remain stored on this device/)).toBeVisible({ timeout: 30_000 });
  }
  await logout;
}

/**
 * Holds every request to `pattern` open until `release()`. Held requests are listed in `held`. Once released they
 * continue to the server unless the page aborted them meanwhile, which is what a slow request does.
 */
async function holdRequests(
  page: Page,
  pattern: string,
  method: string,
): Promise<{ held: Request[]; release: () => void }> {
  const held: Request[] = [];
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(pattern, async (route: Route) => {
    if (route.request().method() !== method) {
      await route.fallback();
      return;
    }
    held.push(route.request());
    await gate;
    // The page may have aborted the request while it was held; then there is nothing left to continue.
    await route.continue().catch(() => undefined);
  });
  return { held, release };
}

function pathOf(request: Request): string {
  return new URL(request.url()).pathname;
}

test.describe('K42 sign-out with requests in flight', () => {
  test('leaving the account screen aborts its summary request, so the final navigation cancels nothing', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const failed = new Set<Request>();
    page.on('requestfailed', (request) => {
      failed.add(request);
    });

    await createAccount(page);
    await openToday(page);
    // From here on the summary request never answers.
    const summary = await holdRequests(page, '**/api/account', 'GET');
    await openAccount(page);
    await expect.poll(() => summary.held.length, { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);

    // Leaving the screen aborts every summary request it started.
    await openSignOut(page);
    await expect
      .poll(() => summary.held.filter((request) => failed.has(request)).length, { timeout: 30_000 })
      .toBe(summary.held.length);

    await signOut(page, true);
    // The document navigation that used to cancel the leftover request (WebKit: a console error).
    await openToday(page);
    summary.release();
  });

  for (const removeData of [true, false]) {
    test(`a sync request in flight is aborted before the logout (${removeData ? 'remove data' : 'keep data'})`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(240_000);
      await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
      const events: string[] = [];
      let pushAborted: () => void = () => undefined;
      const pushAbortSeen = new Promise<void>((resolve) => {
        pushAborted = resolve;
      });
      page.on('requestfailed', (request) => {
        if (pathOf(request) === '/api/sync/push') {
          events.push('push aborted');
          pushAborted();
        }
      });
      // The browser reports a request and the failure of another one on separate channels, so their arrival order is
      // not the order they happened in. The logout therefore waits (bounded) until the abort has been reported before
      // it is let through and recorded; a logout sent while the push is still alive would time out here, and the
      // push would then reach the server with a revoked session.
      await page.route('**/api/auth/logout', async (route: Route) => {
        await Promise.race([
          pushAbortSeen,
          new Promise<void>((resolve) => setTimeout(resolve, 5_000)),
        ]);
        events.push('logout requested');
        await route.fallback();
      });

      await createAccount(page);
      // A local change that is not pushed yet: it sits in the outbox until the app boots and syncs.
      await seedRecords(page, { waterLogs: [water(recordId(), 250)] });
      const push = await holdRequests(page, '**/api/sync/push', 'POST');
      // The held push is released only once the logout has been answered: a request that is slow enough to reach the
      // server after the session was revoked. It must already be gone by then.
      page.on('response', (response) => {
        if (pathOf(response.request()) === '/api/auth/logout') push.release();
      });
      await openToday(page);
      await expect.poll(() => push.held.length, { timeout: SYNC_TIMEOUT }).toBeGreaterThan(0);

      await openAccount(page);
      await openSignOut(page);
      await signOut(page, removeData);

      expect(events.indexOf('push aborted'), events.join(' > ')).toBeGreaterThanOrEqual(0);
      expect(events.indexOf('push aborted')).toBeLessThan(events.indexOf('logout requested'));
      expect(events.filter((event) => event === 'push aborted')).toHaveLength(push.held.length);
      // Leave through a document navigation, as the user would; the guard checks nothing was left to cancel.
      await openToday(page);
    });
  }
});
