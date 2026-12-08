import type { Page, Request, Route } from '@playwright/test';
import { clientIpHeaders } from './support/client-ip';
import { expect, test } from './support/test';

/**
 * K52: while one tab signs out, no other tab of the app may send a sync request. Before the fix, the signing-out tab
 * released the sync Web Lock when it stopped its engine, the next tab in the queue became the leader and pulled, and
 * that pull could reach the server after the logout (a 401 the browser logs as a console error). Now the sign-out
 * takes the lock from every tab first (`steal`) and keeps it until its database changes are final.
 *
 * The logout is held for 1.5 s, and the other tab is told the network came back while it is held (the engine syncs
 * at once on `online` when it leads). Every request the other tab makes to `/api/sync/` from the sign-out click to
 * the end is recorded, and there must be none. The default console guard checks both pages, with no allowances.
 */

// page.route and the request events can't see requests a service worker makes, so keep the worker out of the pages.
test.use({ serviceWorkers: 'block' });

const PASSPHRASE = 'quiet orbit lantern maple drift';
const LOGOUT_DELAY_MS = 1_500;

function uniqueAccount(): { username: string; passphrase: string; deviceName: string } {
  const suffix = Math.random().toString(16).slice(2, 12).padEnd(10, '0');
  return { username: `e2e${suffix}`, passphrase: PASSPHRASE, deviceName: 'Laptop' };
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

/** The `castiron-sync` Web Lock as the browser sees it across the pages of this origin. */
async function syncLock(page: Page): Promise<{ held: number; pending: number }> {
  return page.evaluate(async () => {
    const state = await navigator.locks.query();
    const named = (list: LockInfo[] | undefined): number =>
      (list ?? []).filter((lock) => lock.name === 'castiron-sync').length;
    return { held: named(state.held), pending: named(state.pending) };
  });
}

/** Holds the page's logout for `LOGOUT_DELAY_MS`; `sent` resolves once the logout has been sent. */
async function delayLogout(page: Page): Promise<{ sent: Promise<void> }> {
  let sent = (): void => undefined;
  const held = new Promise<void>((resolve) => {
    sent = resolve;
  });
  await page.route('**/api/auth/logout', async (route: Route) => {
    sent();
    await new Promise<void>((resolve) => setTimeout(resolve, LOGOUT_DELAY_MS));
    await route.fallback();
  });
  return { sent: held };
}

/** Records every `/api/sync/` request `page` makes from now on. */
function recordSync(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/sync/'))
      seen.push(`${request.method()} ${url.pathname}${url.search}`);
  });
  return seen;
}

/** The network came back: a leading engine syncs at once. The page may be reloading after a removal. */
async function goOnline(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      window.dispatchEvent(new Event('online'));
    })
    .catch((error: unknown) => {
      if (!String(error).includes('Execution context was destroyed')) throw error;
    });
}

/**
 * One signed-in context with two pages: `first` was opened first and its engine holds the sync lock (it leads),
 * `second` was opened next and its engine waits for the lock.
 */
async function twoTabs(page: Page): Promise<{ first: Page; second: Page }> {
  await createAccount(page);
  await expect.poll(() => syncLock(page), { timeout: 30_000 }).toEqual({ held: 1, pending: 0 });
  const second = await page.context().newPage();
  await openToday(second);
  await expect.poll(() => syncLock(page), { timeout: 30_000 }).toEqual({ held: 1, pending: 1 });
  return { first: page, second };
}

/**
 * Signs out in `operator` and checks `other` sent no sync request from the click on, through the held logout, the
 * end of the sign-out, and one more `online` afterwards (a tab that leads next must see the signed-out state first).
 */
async function signOutWhileWatching(
  operator: Page,
  other: Page,
  removeData: boolean,
): Promise<void> {
  const logout = await delayLogout(operator);
  const requests = recordSync(other);
  const done = signOut(operator, removeData);
  await logout.sent;
  await goOnline(other);
  await done;
  await goOnline(other);
  // Nothing to wait for: the check is that no request comes. One second is several sync attempts' worth.
  await other.waitForTimeout(1_000);
  expect(requests).toEqual([]);
}

test.describe('K52 sign-out with a second tab open', () => {
  test('removing data in the leading tab: the waiting tab sends nothing', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const { first, second } = await twoTabs(page);
    await openSignOut(first);
    await signOutWhileWatching(first, second, true);
  });

  test('keeping data in the leading tab: the waiting tab sends nothing', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const { first, second } = await twoTabs(page);
    await openSignOut(first);
    await signOutWhileWatching(first, second, false);
  });

  test('signing out in a waiting tab: the leading tab steps down and sends nothing', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    const { first, second } = await twoTabs(page);
    await openAccount(second);
    await openSignOut(second);
    await signOutWhileWatching(second, first, false);
  });
});
