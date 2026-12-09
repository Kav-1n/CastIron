import type { Page, TestInfo } from '@playwright/test';
import {
  confirmRecoveryKit,
  signInViaUi,
  uniqueCredentials,
  waitForOutboxDrained,
  waitForSyncStatus,
  type AccountCredentials,
} from '../support/accounts';
import { clientIpHeaders } from '../support/client-ip';
import { applyClientIp } from '../support/devices';
import { expect, test } from '../support/test';
import {
  holdRequests,
  OFFLINE_ASSET_ERRORS,
  setTextScale,
  settle,
  shoot,
  startSession,
  THEMES,
  type Theme,
} from './support/capture';
import { SMALL_SIZES } from './support/small';

/**
 * @q3-1s: the signed-in account screens for the Q3-1s audit (docs/qa/Q3-1s.md, Q3-1-12). Run alone, one project
 * at a time (WebKit under `nice -n 10`):
 *   npx playwright test -c e2e/visual/playwright.visual.config.ts q3-1s-signed-in.visual.ts --project=<project>
 *     --trace=off
 * Each test signs up a throwaway account through the UI against the E2E server the visual config starts, with its
 * own client IP per phase for the auth rate limit, then walks the account flows to the end (delete and reset
 * included), the sync badge states and the signed-in /more and /settings.
 *
 * Sign-up needs the real clock: the pinned capture clock is far from the server's, and sessions and the sync
 * engine's clock check read real time. Images: `.shots/Q3/shell/q3-1s-*`.
 */

const PASSPHRASE_B = 'velvet cedar marrow copper orbit';
const PASSPHRASE_C = 'amber falcon ridge tundra pebble';

/**
 * Wrong passphrases, rejected sign-ins and the stubbed sync failures print resource errors; offline adds chunks.
 * WebKit reports a sync fetch cut short by a navigation or by going offline as an "access control checks" page error.
 * One pattern only: Playwright reads a two-item array in `test.use` as `[value, options]`.
 */
const ACCOUNT_ERRORS = [
  new RegExp(
    `${OFFLINE_ASSET_ERRORS[0]?.source ?? '$^'}|Failed to load resource:.*/api/` +
      '|^pageerror: Fetch API cannot load .*/api/sync/\\S* due to access control checks\\.$',
  ),
];

test.use({ allowedConsoleErrors: ACCOUNT_ERRORS });

interface Ctx {
  readonly page: Page;
  readonly info: TestInfo;
  readonly theme: Theme;
}

async function snap(
  { page, info, theme }: Ctx,
  slug: string,
  state: string,
  note: string,
  options: { readonly screenOnly?: boolean; readonly ready?: string | false } = {},
): Promise<void> {
  await settle(page, options.ready === undefined ? {} : { ready: options.ready });
  await shoot(page, info, {
    area: 'shell',
    slug: `q3-1s-${slug}`,
    state,
    theme,
    profile: 'seeded',
    note: `Q3-1s: ${note}`,
    ...(options.screenOnly === true ? { screenOnly: true } : {}),
  });
}

/**
 * Signs up through `/account/signup` like `createAccountViaUi`, but the seeded profile holds more records than one
 * sync run pushes (5 rounds of 200), so the run ends "Synced" with rows still queued (Q3-1s-1). Presses Sync now
 * until the outbox is empty.
 */
async function signUp(ctx: Ctx, prefix: string): Promise<AccountCredentials> {
  const { page, info } = ctx;
  await startSession(page, { profile: 'seeded', theme: ctx.theme, realClock: true });
  const creds = uniqueCredentials(info, { prefix });
  await applyClientIp(page.context(), info, 0);
  await page.goto('/account/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(creds.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(creds.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(creds.deviceName);
  await page.getByRole('button', { name: 'Create account & upload local data' }).click();
  await confirmRecoveryKit(page, 'Confirm recovery kit');
  await expect(page.getByText('Encrypted storage')).toBeVisible({ timeout: 30_000 });
  await drainOutbox(page, async (queued) => {
    await snap(
      ctx,
      'account',
      'synced-queued',
      `"Synced" after sign-up, ${String(queued)} rows queued.`,
      {
        screenOnly: true,
      },
    );
  });
  await page.waitForLoadState('networkidle');
  return creds;
}

/** On /account: waits for "Synced", then presses Sync now while rows stay queued (one run pushes at most 1000). */
async function drainOutbox(
  page: Page,
  onFirstQueued?: (queued: number) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await waitForSyncStatus(page, /^Sync status: Synced/, 60_000);
    const queued = await outboxCount(page);
    if (queued === 0) break;
    if (i === 0 && onFirstQueued) await onFirstQueued(queued);
    await page.getByRole('button', { name: 'Sync now' }).click();
  }
  await waitForOutboxDrained(page, 60_000);
  await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
}

/** The number of rows in the local sync outbox. */
async function outboxCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          resolve(-1);
        };
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('outbox')) {
            db.close();
            resolve(0);
            return;
          }
          const count = db.transaction('outbox', 'readonly').objectStore('outbox').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => {
            db.close();
            resolve(-1);
          };
        };
      }),
  );
}

async function openFlow(page: Page, flow: string, heading: string): Promise<void> {
  await page.goto(`/account/${flow}`);
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
    timeout: 30_000,
  });
}

async function backOnAccount(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 60_000,
  });
}

/** Reads the six groups of the recovery kit step on screen. */
async function kitGroups(page: Page): Promise<string[]> {
  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  return (
    await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
  ).map((g) => g.trim());
}

/** The two group numbers the kit step asks for. */
async function kitPrompt(page: Page): Promise<[number, number]> {
  const text =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(text);
  if (!match) throw new Error(`Missing recovery-kit group prompt: ${text}`);
  return [Number(match[1]), Number(match[2])];
}

/** Captures the kit step (as shown, then with a wrong group), then confirms it with the right groups. */
async function walkKitStep(ctx: Ctx, slug: string, submitLabel: string): Promise<string> {
  const { page } = ctx;
  const groups = await kitGroups(page);
  await snap(ctx, slug, 'new-kit', 'the new recovery kit step, as it opens.');
  const [first, second] = await kitPrompt(page);
  await page.getByLabel(`Group ${String(first)}`).fill('ZZZZZ');
  await page.getByLabel(`Group ${String(second)}`).fill(groups[second - 1] ?? '');
  await page.getByLabel(`Group ${String(second)}`).blur();
  await snap(ctx, slug, 'new-kit-mismatch', 'the kit step with one wrong group typed.');
  await page.getByLabel(`Group ${String(first)}`).fill(groups[first - 1] ?? '');
  await page.getByRole('button', { name: submitLabel }).click();
  await backOnAccount(page);
  return groups.join('-');
}

test.describe('@q3-1s signed-in account flows', () => {
  for (const theme of THEMES) {
    test(`overview, passphrase, kit, sessions, sign-out, reset and delete (${theme})`, async ({
      page,
    }, info) => {
      test.setTimeout(480_000);
      const ctx: Ctx = { page, info, theme };
      const creds = await signUp(ctx, 'q1s');
      const { username } = creds;

      // /account, State B.
      await page.goto('/account');
      await backOnAccount(page);
      await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
      await waitForSyncStatus(page, /^Sync status: Synced/);
      await snap(ctx, 'account', 'signed-in', 'signed-in /account (State B), synced.');

      // /account/sessions, one device.
      await openFlow(page, 'sessions', 'Active Sessions');
      await expect(page.getByText('This device')).toBeVisible({ timeout: 30_000 });
      await snap(ctx, 'account-sessions', 'loaded', 'sessions with this device only.');

      // /account/passphrase: form, empty submit, weak new passphrase, wrong current, done.
      await applyClientIp(page.context(), info, 1);
      await openFlow(page, 'passphrase', 'Change Passphrase');
      await snap(ctx, 'account-passphrase', 'form', 'change passphrase, as it opens.');
      await page.getByRole('button', { name: 'Update passphrase' }).click();
      await expect(page.getByText('Enter your current passphrase.')).toBeVisible();
      await expect(page.getByText('Enter a new passphrase.')).toBeVisible();
      await snap(ctx, 'account-passphrase', 'error-empty', 'submitted empty.');
      await page.getByLabel('New passphrase', { exact: true }).fill('short pass');
      await page.getByLabel('Current passphrase', { exact: true }).focus();
      await snap(ctx, 'account-passphrase', 'error-weak', 'a new passphrase under 15 characters.');
      await page.getByLabel('Current passphrase', { exact: true }).fill('not my passphrase at all');
      await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE_B);
      await page.getByRole('button', { name: 'Update passphrase' }).click();
      await expect(page.getByRole('button', { name: 'Update passphrase' })).toBeEnabled({
        timeout: 60_000,
      });
      await snap(ctx, 'account-passphrase', 'error-wrong', 'a wrong current passphrase.');
      await page.getByLabel('Current passphrase', { exact: true }).fill(creds.passphrase);
      await page.getByRole('button', { name: 'Update passphrase' }).click();
      await backOnAccount(page);
      await snap(ctx, 'account', 'done-passphrase', 'back on /account after the change (toast).');

      // /account/kit: form, wrong key, verified, rotate empty, new kit, mismatch, done.
      await applyClientIp(page.context(), info, 2);
      await openFlow(page, 'kit', 'Recovery Kit');
      await snap(ctx, 'account-kit', 'form', 'verify or rotate the kit, as it opens.');
      await page
        .getByLabel('Saved recovery key', { exact: true })
        .fill('ABCDE-FGH12-34567-89ABC-DEFGH-JKMNP');
      await page.getByRole('button', { name: 'Verify existing kit' }).click();
      await expect(page.getByRole('button', { name: 'Verify existing kit' })).toBeEnabled({
        timeout: 60_000,
      });
      await snap(ctx, 'account-kit', 'error-verify', 'a recovery key that does not match.');
      await page.getByRole('button', { name: 'Generate a new recovery kit' }).click();
      await snap(ctx, 'account-kit', 'error-rotate', 'Generate pressed with no passphrase.');
      await page.getByLabel('Current passphrase', { exact: true }).fill(PASSPHRASE_B);
      await page.getByRole('button', { name: 'Generate a new recovery kit' }).click();
      const newKey = await walkKitStep(ctx, 'account-kit', 'Confirm new recovery kit');
      await snap(ctx, 'account', 'done-kit', 'back on /account after rotating the kit (toast).');
      await openFlow(page, 'kit', 'Recovery Kit');
      await page.getByLabel('Saved recovery key', { exact: true }).fill(newKey);
      await page.getByRole('button', { name: 'Verify existing kit' }).click();
      await expect(page.getByText('Your recovery kit matches this account.')).toBeVisible({
        timeout: 60_000,
      });
      await snap(ctx, 'account-kit', 'verified', 'the saved key matches.');

      // /account/signout: form, remove chosen, confirm dialog; cancelled (sign-out itself is in the sync test).
      await openFlow(page, 'signout', 'Sign Out');
      await snap(ctx, 'account-signout', 'form', 'sign out, as it opens.');
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
        .click();
      await snap(ctx, 'account-signout', 'remove', '"Remove all data" chosen.');
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(
        page.getByRole('alertdialog', { name: 'Remove all data from this device?' }),
      ).toBeVisible();
      await snap(ctx, 'account-signout', 'confirm', 'the remove-data confirm dialog.', {
        screenOnly: true,
      });
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();

      // /account/reset: form, typo, ready, new kit, mismatch, done.
      await applyClientIp(page.context(), info, 3);
      await openFlow(page, 'reset', 'Reset Account');
      await snap(ctx, 'account-reset', 'form', 'reset, as it opens.');
      // Q3F-1s: case and spacing no longer matter, so the typo is a real mismatch, explained on the field.
      const confirmField = page.getByLabel('Confirmation phrase', { exact: true });
      await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE_C);
      await confirmField.fill(`RESET ${username.slice(0, -1)}`);
      await page.getByRole('button', { name: 'Reset encrypted account' }).click();
      await expect(page.getByText(/^That doesn't match\./)).toBeVisible();
      await snap(ctx, 'account-reset', 'typo', 'a mistyped confirm phrase, submitted.');
      await confirmField.fill(`reset ${username}`);
      await snap(ctx, 'account-reset', 'ready', 'the confirm phrase typed in lower case.');
      await page.getByRole('button', { name: 'Reset encrypted account' }).click();
      await walkKitStep(ctx, 'account-reset', 'Confirm new recovery kit');
      await snap(ctx, 'account', 'done-reset', 'back on /account after the reset (toast).');
      await drainOutbox(page);

      // /account/delete: form, empty, wrong passphrase, local copy off, done.
      await applyClientIp(page.context(), info, 4);
      await openFlow(page, 'delete', 'Delete Account');
      await snap(ctx, 'account-delete', 'form', 'delete, as it opens.');
      await page.getByRole('button', { name: 'Delete account permanently' }).click();
      await snap(ctx, 'account-delete', 'error-empty', 'submitted with no passphrase.');
      await page.getByLabel('Current passphrase', { exact: true }).fill('not my passphrase at all');
      await page.getByRole('button', { name: 'Delete account permanently' }).click();
      await expect(page.getByRole('button', { name: 'Delete account permanently' })).toBeEnabled({
        timeout: 60_000,
      });
      await snap(ctx, 'account-delete', 'error-wrong', 'a wrong passphrase.');
      const keep = page.getByRole('switch', { name: /Keep a local copy/i });
      await page.locator('label').filter({ has: keep }).click();
      await expect(keep).not.toBeChecked();
      await snap(ctx, 'account-delete', 'wipe', '"Keep a local copy" switched off.');
      await page.locator('label').filter({ has: keep }).click();
      await expect(keep).toBeChecked();
      await page.getByLabel('Current passphrase', { exact: true }).fill(PASSPHRASE_C);
      await page.getByRole('button', { name: 'Delete account permanently' }).click();
      const confirmDelete = page.getByRole('alertdialog', {
        name: `Delete @${username} permanently?`,
      });
      await expect(confirmDelete).toBeVisible({ timeout: 60_000 });
      await snap(ctx, 'account-delete', 'confirm', 'the delete confirm dialog.', {
        screenOnly: true,
      });
      await confirmDelete.getByRole('button', { name: 'Delete account', exact: true }).click();
      await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
        timeout: 60_000,
      });
      await snap(ctx, 'account', 'done-delete', 'after deleting, keeping the local copy (toast).');
    });
  }
});

test.describe('@q3-1s sync states, sessions and the signed-in shell', () => {
  test('sync badge states, two sessions, /more and /settings (dark)', async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(480_000);
    const ctx: Ctx = { page, info, theme: 'dark' };
    const creds = await signUp(ctx, 'q1sy');
    const desktop = info.project.name === 'desktop-chromium';

    // Signed-in /more and /settings (synced badge).
    await page.goto('/more');
    await waitForSyncStatus(page, /^Sync status: Synced/);
    await snap(ctx, 'more', 'signed-in', 'signed-in /more, synced.');
    await page.goto('/settings');
    await snap(ctx, 'settings', 'signed-in', 'signed-in /settings.');
    await page.goto('/settings/privacy');
    await snap(ctx, 'settings-privacy', 'signed-in', 'signed-in privacy settings.');
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Synced/);
    await snap(ctx, 'today', 'synced', 'Today with the synced badge.', { screenOnly: true });

    // Syncing: hold the pull the engine runs at boot.
    const gate = await holdRequests(page, /\/api\/sync\/pull/);
    await page.goto('/account');
    await gate.requested;
    await waitForSyncStatus(page, /^Sync status: Syncing/);
    await snap(ctx, 'account', 'syncing', 'the boot pull held: syncing.', { screenOnly: true });
    gate.release();
    await waitForSyncStatus(page, /^Sync status: Synced/);
    await page.unroute(/\/api\/sync\/pull/);

    // A second device, then revoke it. Desktop only: on WebKit the second context's first pull fails with an
    // "access control checks" page error under the capture server, so the two-session states come from desktop.
    if (desktop) {
      const second = await browser.newContext({
        ...(info.project.use.baseURL === undefined ? {} : { baseURL: info.project.use.baseURL }),
        extraHTTPHeaders: clientIpHeaders(info)(9),
        serviceWorkers: 'block',
        viewport: { width: 390, height: 844 },
      });
      try {
        const other = await second.newPage();
        await signInViaUi(other, { ...creds, deviceName: 'Pocket iPhone' });
      } finally {
        await second.close();
      }
      await applyClientIp(page.context(), info, 1);
      await openFlow(page, 'sessions', 'Active Sessions');
      await expect(page.getByText('Pocket iPhone')).toBeVisible({ timeout: 30_000 });
      await snap(ctx, 'account-sessions', 'two-devices', 'two sessions listed.');
      await page.getByRole('button', { name: 'Revoke' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await snap(ctx, 'account-sessions', 'confirm', 'the revoke confirm dialog.', {
        screenOnly: true,
      });
      await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke session' }).click();
      await expect(page.getByText('Pocket iPhone')).toBeHidden({ timeout: 30_000 });
      await snap(ctx, 'account-sessions', 'revoked', 'after revoking (toast).');
    }

    // Offline: on /account, then a flow opened in the app (no reload while offline).
    await page.goto('/account');
    await backOnAccount(page);
    await waitForSyncStatus(page, /^Sync status: Synced/);
    // The capture runs without a service worker: open both flows once online so their lazy chunks are loaded.
    for (const name of [/Delete account/i, /Change passphrase/i]) {
      await page.getByRole('main').getByRole('link', { name }).click();
      await page.getByRole('link', { name: /Back to Account/i }).click();
      await backOnAccount(page);
    }
    await page.context().setOffline(true);
    // Q3F-1s: the engine hears the browser's offline event, so the badge says Offline at once (Q3-1s-5).
    await expect(page.getByRole('button', { name: 'Sync now' })).toBeDisabled({ timeout: 30_000 });
    await waitForSyncStatus(page, /^Sync status: Offline/, 10_000);
    await snap(ctx, 'account', 'offline', 'signed in and offline.');
    await page
      .getByRole('main')
      .getByRole('link', { name: /Delete account/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Delete Account' })).toBeVisible();
    await snap(ctx, 'account-delete', 'offline', 'the delete flow offline.');
    await page.getByRole('link', { name: /Back to Account/i }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: /Change passphrase/i })
      .click();
    await snap(ctx, 'account-passphrase', 'offline', 'the passphrase flow offline.');
    await page.context().setOffline(false);

    // Retrying: the server answers 500.
    await page.route(/\/api\/sync\/pull/, (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'server_error', message: 'Server error' } }),
      }),
    );
    await page.goto('/account');
    await waitForSyncStatus(page, /^Sync status: Retrying/);
    await snap(ctx, 'account', 'retrying', 'the pull fails with 500: retrying.');
    await page.unroute(/\/api\/sync\/pull/);

    // Needs attention: the server reports the storage quota as full.
    await page.route(/\/api\/sync\/pull/, (route) =>
      route.fulfill({
        status: 507,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'quota_exceeded', message: 'Quota exceeded' } }),
      }),
    );
    await page.goto('/account');
    await waitForSyncStatus(page, /^Sync status: Sync needs attention/);
    await snap(ctx, 'account', 'sync-error', 'quota full: the needs-attention state and banner.');
    await page.goto(desktop ? '/today' : '/more');
    await waitForSyncStatus(page, /^Sync status: Sync needs attention/);
    await snap(
      ctx,
      desktop ? 'today' : 'more',
      'sync-error',
      'the needs-attention badge in the shell.',
      {
        screenOnly: true,
      },
    );
    await page.unroute(/\/api\/sync\/pull/);

    // Session ended (401): State C.
    await page.route(/\/api\/sync\/pull/, (route) =>
      route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'unauthorized', message: 'Unauthorized' } }),
      }),
    );
    await page.goto('/account');
    await waitForSyncStatus(page, /^Sync status: Sign in to sync/);
    await expect(page.getByText('Signed out — local data is safe')).toBeVisible({
      timeout: 30_000,
    });
    await snap(ctx, 'account', 'session-ended', 'the session ended (401): State C.');
    await page.unroute(/\/api\/sync\/pull/);
  });

  test('sign out keeping local data (dark)', async ({ page }, info) => {
    test.setTimeout(300_000);
    const ctx: Ctx = { page, info, theme: 'dark' };
    await signUp(ctx, 'q1so');
    await openFlow(page, 'signout', 'Sign Out');
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await backOnAccount(page);
    await snap(ctx, 'account', 'signed-out', 'after "Sign out" keeping data (toast, State C).');
  });
});

test.describe('@q3-1s small and 200% text', () => {
  const routes = [
    { slug: 'account', path: '/account', heading: /Account & Sync/i },
    { slug: 'account-kit', path: '/account/kit', heading: 'Recovery Kit' },
    { slug: 'account-passphrase', path: '/account/passphrase', heading: 'Change Passphrase' },
    { slug: 'account-sessions', path: '/account/sessions', heading: 'Active Sessions' },
    { slug: 'account-signout', path: '/account/signout', heading: 'Sign Out' },
    { slug: 'account-delete', path: '/account/delete', heading: 'Delete Account' },
    { slug: 'account-reset', path: '/account/reset', heading: 'Reset Account' },
  ] as const;

  test('signed-in account screens at 320 and with 200% text', async ({ page }, info) => {
    test.skip(
      info.project.name !== 'iphone-webkit',
      'Phone sizes are captured on the iPhone project.',
    );
    test.setTimeout(480_000);
    const ctx: Ctx = { page, info, theme: 'dark' };
    const creds = await signUp(ctx, 'q1ss');
    for (const size of SMALL_SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      for (const route of routes) {
        await page.goto(route.path);
        await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible({
          timeout: 30_000,
        });
        await settle(page);
        await setTextScale(page, size.scale);
        await snap(ctx, route.slug, size.state, `${route.path} at ${String(size.width)} px.`);
      }
      // The irreversible confirms at this size.
      await page.goto('/account/signout');
      await settle(page);
      await setTextScale(page, size.scale);
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
        .click();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await snap(ctx, 'account-signout', `${size.state}-confirm`, 'the remove-data dialog.', {
        screenOnly: true,
      });
      // Q3F-1s: the dialog body scrolls and its buttons stay on screen at 200% text, so Cancel is pressed.
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden();
      await page.goto('/account/delete');
      await settle(page);
      await setTextScale(page, size.scale);
      await page.getByRole('button', { name: 'Delete account permanently' }).click();
      await snap(ctx, 'account-delete', `${size.state}-error`, 'delete submitted empty.');
      await page.getByLabel('Current passphrase', { exact: true }).fill(creds.passphrase);
      await page.getByRole('button', { name: 'Delete account permanently' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 60_000 });
      await snap(ctx, 'account-delete', `${size.state}-confirm`, 'the delete dialog.', {
        screenOnly: true,
      });
      await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByRole('alertdialog')).toBeHidden();
    }
  });
});
