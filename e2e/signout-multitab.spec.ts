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
 *
 * K67: confirming the recovery kit writes `settings` (`markRecoveryKitChecked`), so the leading tab hears `dirty` and
 * syncs again (pull, then push) `DEBOUNCE_MS` after the confirmation. When the sign-out click came just before the
 * steal, that sync landed in the recording window. `twoTabs` therefore waits until the leader is idle: the debounced
 * pull has been sent, a push has carried the confirmation, no sync request is in flight and the outbox is empty. The
 * SyncBadge is no proof (it says Synced while rows are pending). Nothing after that writes a synced table, and
 * `signOutWhileWatching` checks the outbox is still empty when the recording starts.
 */

// page.route and the request events can't see requests a service worker makes, so keep the worker out of the pages.
test.use({ serviceWorkers: 'block' });

const PASSPHRASE = 'quiet orbit lantern maple drift';
const LOGOUT_DELAY_MS = 1_500;
/** The sync engine's debounce after a local write (`DEBOUNCE_MS` in apps/web/src/sync/engine.ts). */
const DEBOUNCE_MS = 2_000;
/** sessionStorage key for the times (page clock, ms) the page heard `{type: 'dirty'}` on `castiron-sync`. */
const DIRTY_TIMES_KEY = 'e2e:k67-dirty-at';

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

/** Creates an account in `page`; `confirmedAt` is the time just before the recovery kit confirmation was clicked. */
async function createAccount(page: Page): Promise<{ confirmedAt: number }> {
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
  const confirmedAt = Date.now();
  await page.getByRole('button', { name: 'Confirm recovery kit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  return { confirmedAt };
}

interface SyncTracker {
  /** Every `/api/sync/` request `page` sent while tracked, with the time the test saw it. */
  readonly seen: { at: number; method: string; path: string }[];
  /** The tracked requests that have neither finished nor failed. */
  inFlight: () => number;
  stop: () => void;
}

function trackSync(page: Page): SyncTracker {
  const seen: SyncTracker['seen'] = [];
  const open = new Set<Request>();
  const onRequest = (request: Request): void => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/sync/')) return;
    open.add(request);
    seen.push({ at: Date.now(), method: request.method(), path: url.pathname });
  };
  const onEnd = (request: Request): void => {
    open.delete(request);
  };
  page.on('request', onRequest);
  page.on('requestfinished', onEnd);
  page.on('requestfailed', onEnd);
  return {
    seen,
    inFlight: () => open.size,
    stop: () => {
      page.off('request', onRequest);
      page.off('requestfinished', onEnd);
      page.off('requestfailed', onEnd);
    },
  };
}

/** Rows in the shared `outbox` store. Unlike `waitForOutboxDrained`, an error fails instead of counting as empty. */
async function outboxCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('castiron');
        // A missing database must reject, not be created empty (v1, no `outbox` store) by this read.
        open.onupgradeneeded = () => {
          open.transaction?.abort();
        };
        open.onerror = () => {
          reject(new Error(`open castiron: ${String(open.error)}`));
        };
        open.onsuccess = () => {
          const db = open.result;
          try {
            const count = db.transaction('outbox', 'readonly').objectStore('outbox').count();
            count.onsuccess = () => {
              db.close();
              resolve(count.result);
            };
            count.onerror = () => {
              db.close();
              reject(new Error(`count outbox: ${String(count.error)}`));
            };
          } catch (error) {
            db.close();
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        };
      }),
  );
}

/**
 * Records, in the page's sessionStorage (it survives a reload), every time the page hears `{type: 'dirty'}` on
 * `castiron-sync`. The engine of the same page hears its own writes the same way: a `BroadcastChannel` delivers to
 * every other channel object of that name in the origin, this one included.
 */
async function recordDirty(page: Page): Promise<void> {
  await page.addInitScript((key: string) => {
    // Only the app's own documents: an opaque origin (about:blank) has no usable sessionStorage.
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
    const channel = new BroadcastChannel('castiron-sync');
    channel.addEventListener('message', (event: MessageEvent<unknown>) => {
      const data = event.data as { type?: unknown } | null;
      if (data?.type !== 'dirty') return;
      const times = JSON.parse(sessionStorage.getItem(key) ?? '[]') as number[];
      times.push(Date.now());
      sessionStorage.setItem(key, JSON.stringify(times));
    });
  }, DIRTY_TIMES_KEY);
}

/** The last time (ms) the page heard `dirty` at or after `since`, or null if it has not. */
async function lastDirtySince(page: Page, since: number): Promise<number | null> {
  const times = await page.evaluate(
    (key: string) => JSON.parse(sessionStorage.getItem(key) ?? '[]') as number[],
    DIRTY_TIMES_KEY,
  );
  const after = times.filter((t) => t >= since);
  return after.length > 0 ? Math.max(...after) : null;
}

/**
 * Waits until the leading tab has finished the sync the recovery kit confirmation started: a pull sent at least
 * `DEBOUNCE_MS` after the last `dirty` the confirmation's write broadcast (the debounced run; the engine's timer
 * restarts on every `dirty`, so an earlier pull is another run), a push sent after the click (the confirmation's
 * `settings` row, whichever run carried it), no sync request in flight, and an empty outbox. Both clocks are the
 * same machine's wall clock, and the test sees a request only after the page sent it.
 */
async function waitForLeaderIdle(
  page: Page,
  leader: SyncTracker,
  confirmedAt: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const outbox = await outboxCount(page);
        const dirtyAt = await lastDirtySince(page, confirmedAt);
        return {
          debouncedPull:
            dirtyAt !== null &&
            leader.seen.some(
              (r) =>
                r.method === 'GET' && r.path === '/api/sync/pull' && r.at >= dirtyAt + DEBOUNCE_MS,
            ),
          pushed: leader.seen.some(
            (r) => r.method === 'POST' && r.path === '/api/sync/push' && r.at >= confirmedAt,
          ),
          inFlight: leader.inFlight(),
          outbox,
        };
      },
      { timeout: 30_000, message: 'the leading tab finishes the sync after the confirmation' },
    )
    .toEqual({ debouncedPull: true, pushed: true, inFlight: 0, outbox: 0 });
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
  await recordDirty(page);
  const leader = trackSync(page);
  try {
    const { confirmedAt } = await createAccount(page);
    await waitForLeaderIdle(page, leader, confirmedAt);
  } finally {
    leader.stop();
  }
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
  // Nothing was written since the leader went idle, so no debounced sync is pending.
  expect(await outboxCount(other)).toBe(0);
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
