/**
 * SYNC-IMPORT-FAIL: the account operations live in a lazy chunk (`account-*.js`) that `@/sync` loads on first use. When
 * that load fails (a dropped connection, a chunk gone after a deploy), Sign in must answer at once with the existing
 * server message and give the button back, not go idle with nothing said. With the chunk let through, the next tap on
 * the same page signs in: `@/sync` keeps no failed import, and Chromium and WebKit both fetch the chunk again.
 */
import { createAccountViaUi, uniqueCredentials, waitForSyncStatus } from './support/accounts';
import { applyClientIp } from './support/devices';
import { expect, test } from './support/journey';
import { seedRecords } from './support/seed';

// Block the service worker so `page.route` sees every chunk request.
test.use({ serviceWorkers: 'block' });

const RETURNING = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};
const ACCOUNT_CHUNK = /\/assets\/account-[\w-]+\.js$/;
const SERVER_COPY =
  'The sync server had a problem. Your data is safe on this device; try again later.';

test.describe('account code fails to load (SYNC-IMPORT-FAIL)', () => {
  // The test aborts the account chunk on purpose; Chromium logs that one failed load (WebKit logs it at info level).
  test.use({
    allowedConsoleErrors: [
      /^console\.error: Failed to load resource: net::ERR_INTERNET_DISCONNECTED \(https?:\/\/[^/]+\/assets\/account-[\w-]+\.js:/,
    ],
  });

  test('Sign in shows the server message at once, then signs in on the next tap', async ({
    page,
    newDevice,
  }, info) => {
    test.setTimeout(240_000);
    const creds = uniqueCredentials(info, { prefix: 'sif' });

    // The account to sign in to, made on another device whose chunks load normally.
    const other = await newDevice();
    await seedRecords(other.page, RETURNING);
    await createAccountViaUi(other.page, creds);
    await other.close();

    await applyClientIp(page.context(), info, 0);
    let chunkLoads = 0;
    let blockChunk = true;
    await page.route(ACCOUNT_CHUNK, async (route) => {
      chunkLoads += 1;
      if (blockChunk) await route.abort('internetdisconnected');
      else await route.continue();
    });
    await seedRecords(page, RETURNING);
    await page.goto('/account/signin');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible();
    await page.getByLabel('Username', { exact: true }).fill(creds.username);
    await page.getByLabel('Passphrase', { exact: true }).fill(creds.passphrase);
    await page.getByLabel('Device name', { exact: true }).fill(creds.deviceName);

    const signInButton = page.getByRole('button', { name: 'Sign in', exact: true });
    await signInButton.click();
    await expect(page.getByText(SERVER_COPY)).toBeVisible();
    await expect(signInButton).toBeEnabled();
    await expect(signInButton).toHaveText('Sign in');
    expect(chunkLoads).toBe(1);

    // The connection is back: the same button on the same page signs in.
    blockChunk = false;
    await signInButton.click();
    const accountHeading = page.getByRole('heading', { level: 1, name: /Account & Sync/i });
    const mergePrompt = page.getByText('This device already has local data');
    await expect(accountHeading.or(mergePrompt)).toBeVisible({ timeout: 60_000 });
    if (await mergePrompt.isVisible()) {
      await page.getByRole('button', { name: 'Continue & sync' }).click();
      await expect(accountHeading).toBeVisible({ timeout: 60_000 });
    }
    expect(chunkLoads).toBe(2);
    await expect(page.getByText(SERVER_COPY)).toHaveCount(0);
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
    await page.waitForLoadState('networkidle');
  });
});
