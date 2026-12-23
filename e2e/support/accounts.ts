import { randomBytes } from 'node:crypto';
import type { Page, TestInfo } from '@playwright/test';
import { checkUsername } from '@castiron/core/text';
import { applyClientIp } from './devices';
import { expect } from './test';

export interface AccountCredentials {
  readonly username: string;
  readonly passphrase: string;
  readonly deviceName: string;
}

export const DEFAULT_TEST_PASSPHRASE = 'quiet orbit lantern maple drift';

/**
 * Generates a unique, valid username (`packages/core/src/text/username.ts`) scoped to project, worker,
 * `repeatEachIndex`, and a random hex suffix so parallel and repeated tests never collide in the server's DB.
 */
export function uniqueCredentials(
  testInfo: TestInfo,
  options: {
    readonly prefix?: string;
    readonly deviceName?: string;
    readonly passphrase?: string;
  } = {},
): AccountCredentials {
  const proj = testInfo.project.name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 6);
  const rawPrefix = (options.prefix ?? 'q1')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 6);
  const workerPart = String(testInfo.workerIndex);
  const repeatPart = String(testInfo.repeatEachIndex);
  const rand = randomBytes(4).toString('hex');
  const candidate = `${rawPrefix || 'q1'}${proj || 'e2e'}w${workerPart}r${repeatPart}${rand}`.slice(
    0,
    32,
  );
  const check = checkUsername(candidate);
  if (!check.ok) {
    throw new Error(`Generated invalid username "${candidate}": ${check.reason}`);
  }
  return {
    username: check.username,
    passphrase: options.passphrase ?? DEFAULT_TEST_PASSPHRASE,
    deviceName: options.deviceName ?? `${testInfo.project.name}-w${workerPart}`,
  };
}

/** Completes B8's mandatory Step 2 recovery-kit confirmation and waits for `/account` to settle. */
export async function confirmRecoveryKit(
  page: Page,
  submitLabel = 'Confirm recovery kit',
): Promise<string> {
  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  const groups = (
    await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
  ).map((g) => g.trim());
  expect(groups).toHaveLength(6);

  const promptText =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(promptText);
  if (!match) throw new Error(`Missing recovery-kit group prompt: ${promptText}`);
  const firstIdx = Number(match[1]) - 1;
  const secondIdx = Number(match[2]) - 1;

  await page.getByLabel(`Group ${String(firstIdx + 1)}`).fill(groups[firstIdx] ?? '');
  await page.getByLabel(`Group ${String(secondIdx + 1)}`).fill(groups[secondIdx] ?? '');
  await page.getByRole('button', { name: submitLabel }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  return groups.join('-');
}

/** Creates an account through `/account/signup` and confirms the recovery kit. */
export async function createAccountViaUi(
  page: Page,
  creds: AccountCredentials,
  options: { readonly testInfo?: TestInfo; readonly ipSlot?: number } = {},
): Promise<{ readonly recoveryKey: string }> {
  if (options.testInfo) {
    await applyClientIp(page.context(), options.testInfo, options.ipSlot ?? 0);
  }
  await page.goto('/account/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(creds.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(creds.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(creds.deviceName);
  await page.getByRole('button', { name: 'Create account & upload local data' }).click();
  const recoveryKey = await confirmRecoveryKit(page, 'Confirm recovery kit');
  await expect(page.getByText('Encrypted storage')).toBeVisible({ timeout: 30_000 });
  await waitForOutboxDrained(page);
  await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
  await page.waitForLoadState('networkidle');
  return { recoveryKey };
}

/** Polls IndexedDB until the local `outbox` store is empty so navigations don't abort in-flight sync fetches on WebKit. */
export async function waitForOutboxDrained(page: Page, timeout = 30_000): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const req = indexedDB.open('castiron');
              req.onerror = () => {
                resolve(0);
              };
              req.onsuccess = () => {
                const db = req.result;
                try {
                  if (!db.objectStoreNames.contains('outbox')) {
                    db.close();
                    resolve(0);
                    return;
                  }
                  const countReq = db
                    .transaction('outbox', 'readonly')
                    .objectStore('outbox')
                    .count();
                  countReq.onsuccess = () => {
                    db.close();
                    resolve(countReq.result);
                  };
                  countReq.onerror = () => {
                    db.close();
                    resolve(0);
                  };
                } catch {
                  db.close();
                  resolve(0);
                }
              };
            }),
        ),
      { timeout },
    )
    .toBe(0);
}

/** Signs in through `/account/signin`, handling the local-data Merge or Replace prompt if displayed. */
export async function signInViaUi(
  page: Page,
  creds: AccountCredentials,
  options: {
    readonly localData?: 'merge' | 'replace';
    readonly keepPhotos?: boolean;
    readonly testInfo?: TestInfo;
    readonly ipSlot?: number;
  } = {},
): Promise<void> {
  if (options.testInfo) {
    await applyClientIp(page.context(), options.testInfo, options.ipSlot ?? 0);
  }
  await page.goto('/account/signin');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(creds.username);
  await page.getByLabel('Passphrase', { exact: true }).fill(creds.passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(creds.deviceName);
  await page.getByRole('button', { name: 'Sign in' }).click();

  const choiceHeading = page.getByText('This device already has local data');
  const accountHeading = page.getByRole('heading', { level: 1, name: /Account & Sync/i });
  await expect(choiceHeading.or(accountHeading)).toBeVisible({ timeout: 60_000 });

  if (await choiceHeading.isVisible()) {
    if (options.localData === 'replace') {
      await page
        .locator('label')
        .filter({
          has: page.getByRole('radio', {
            name: /Use my account's data and replace this device's local logs/i,
          }),
        })
        .click();
      if (options.keepPhotos === false) {
        await page
          .locator('label')
          .filter({
            has: page.getByRole('switch', { name: /Keep local progress photos on this device/i }),
          })
          .click();
      }
    }
    await page.getByRole('button', { name: 'Continue & sync' }).click();
    await expect(accountHeading).toBeVisible({ timeout: 60_000 });
  }
  // The figure, not the meter's label: the label is there before `GET /api/account` has answered.
  await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
  await waitForOutboxDrained(page);
  await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
  await page.waitForLoadState('networkidle');
}

/** Signs out via `/account/signout` choosing "Remove all data from this device" and confirms the wipe dialog. */
export async function signOutRemoveDataViaUi(page: Page): Promise<void> {
  await page.goto('/account/signout');
  await expect(page.getByRole('heading', { level: 1, name: 'Sign Out' })).toBeVisible({
    timeout: 30_000,
  });
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
    .click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Remove all data from this device?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Sign out & remove data' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
    timeout: 30_000,
  });
}

/**
 * Waits for the shell's visible `SyncBadge` button (`Sync status: …`) to show the expected state label.
 * Avoids fixed sleeps when waiting for background sync convergence or offline transitions.
 */
export async function waitForSyncStatus(
  page: Page,
  expected: RegExp | string,
  timeout = 30_000,
): Promise<void> {
  // NAV-A P8: on the phone /more title row the badge is a link to Account & Sync, elsewhere a button.
  const badge = page
    .getByRole('button', { name: /^Sync status:/ })
    .or(page.getByRole('link', { name: /^Sync status:/ }))
    .first();
  await expect(badge).toBeVisible({ timeout });
  const pattern =
    typeof expected === 'string' ? new RegExp(`^Sync status: ${expected}`, 'i') : expected;
  await expect(badge).toHaveAccessibleName(pattern, { timeout });
}

/** Triggers "Sync now" via SPA navigation to Diagnostics (desktop) or Account (mobile) and waits for completion. */
export async function triggerSyncNowViaBadge(page: Page): Promise<void> {
  const syncNow = page.getByRole('button', { name: 'Sync now' });
  if (!(await syncNow.isVisible().catch(() => false))) {
    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    if (await sidebar.isVisible()) {
      await sidebar.getByRole('link', { name: 'Diagnostics', exact: true }).click();
    } else {
      const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
      await bottomNav.getByRole('link', { name: 'More', exact: true }).click();
      await page
        .getByRole('main')
        .getByRole('link', { name: /^Diagnostics/i })
        .click();
    }
  }
  await expect(syncNow).toBeEnabled({ timeout: 20_000 });
  const pullDone = page
    .waitForResponse((res) => res.url().includes('/api/sync/pull'), { timeout: 30_000 })
    .catch(() => undefined);
  await syncNow.click();
  await pullDone;
  await expect(syncNow).toBeEnabled({ timeout: 30_000 });
  await waitForOutboxDrained(page);
  await page.waitForLoadState('networkidle');
}
