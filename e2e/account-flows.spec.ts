import { mkdirSync } from 'node:fs';
import type { BrowserContext, Page, Request } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { initialClock, stamp } from '@castiron/core/sync';
import { openAccountFlow, openToday } from './support/account-nav';
import { clientIpHeaders } from './support/client-ip';
import { seedRecords } from './support/seed';
import {
  expect,
  expectNoAxeViolations,
  test,
  unexpectedErrors,
  watchConsoleErrors,
} from './support/test';

// Block SW so `page.route` and `seedRecords` work deterministically against the real Node server.
test.use({ serviceWorkers: 'block' });

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

const PASSPHRASE_A = 'quiet orbit lantern maple drift';
const PASSPHRASE_B = 'amber canyon velvet ribbon tide';
/** Dedicated RFC 5737 address outside clientIpHeaders slots or used exclusively for the deliberate 429 test. */
const DEDICATED_429_IP = '203.0.113.254';
/** Start of the browser's 401 "Failed to load resource" line, up to the origin of the failed URL. */
const REVOKED_401_PREFIX =
  String.raw`^console\.error: Failed to load resource: the server responded with a status of 401 ` +
  String.raw`\(Unauthorized\) \(https?:\/\/[^/]+`;
/**
 * After Device A revokes Device B, B's sync engine may pull before `contextB.close()`; the server answers 401 and the
 * browser logs it (KNOWN_ISSUES K88). B also stays on Account & Sync, which fetches the account summary
 * (GET /api/account) again whenever a sync finishes, so that request can land after the revoke and get the same 401
 * (K101). Allowed only in errors logged after the revoke click; same pattern as the journey spec
 * `journeys/account-sync.spec.ts`.
 */
const REVOKED_401_ALLOWANCE = [
  /^console\.error: Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(https?:\/\/[^/]+\/api\/sync\//,
  new RegExp(String.raw`${REVOKED_401_PREFIX}\/api\/account:\d+\)$`),
];

async function shoot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync('.shots/B8', { recursive: true });
  await page.screenshot({ path: `.shots/B8/${name}.png`, fullPage: false });
}

function uniqueUsername(prefix = 'acct'): string {
  const rand = Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  return `${prefix}${rand}`;
}

function waterRecord(idSuffix: string, ml: number): Record<string, unknown> {
  return {
    id: `00000000-0000-4000-8000-${idSuffix.padStart(12, '0')}`,
    day: '2026-12-06',
    loggedAt: Date.parse('2026-12-06T12:00:00Z'),
    amount: { value: ml, unit: 'ml' },
  };
}

async function readStoreIds(page: Page, storeName: string): Promise<string[]> {
  return page.evaluate(
    (store) =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          reject(new Error(String(req.error)));
        };
        req.onsuccess = () => {
          const db = req.result;
          const getAll = db.transaction(store, 'readonly').objectStore(store).getAll();
          getAll.onsuccess = () => {
            db.close();
            resolve((getAll.result as { id: string }[]).map((r) => r.id).sort());
          };
          getAll.onerror = () => {
            db.close();
            reject(new Error(String(getAll.error)));
          };
        };
      }),
    storeName,
  );
}

async function confirmRecoveryKitStep(page: Page, submitLabel: string): Promise<string> {
  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  const groups = (
    await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
  ).map((g) => g.trim());
  expect(groups).toHaveLength(6);

  const promptText =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(promptText);
  if (!match) throw new Error(`Missing group prompt: ${promptText}`);
  const firstIdx = Number(match[1]) - 1;
  const secondIdx = Number(match[2]) - 1;

  // Type lowercase to exercise Crockford case-insensitive matching in real browser UI
  await page
    .getByLabel(`Group ${String(firstIdx + 1)}`)
    .fill((groups[firstIdx] ?? '').toLowerCase());
  await page
    .getByLabel(`Group ${String(secondIdx + 1)}`)
    .fill((groups[secondIdx] ?? '').toLowerCase());
  await page.getByRole('button', { name: submitLabel }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  return groups.join('-');
}

async function createAccountViaUi(
  page: Page,
  username: string,
  passphrase: string,
  deviceName: string,
): Promise<string> {
  await page.goto('/account/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Passphrase', { exact: true }).fill(passphrase);
  await page.getByLabel('Device name', { exact: true }).fill(deviceName);
  await page.getByRole('button', { name: 'Create account & upload local data' }).click();
  return confirmRecoveryKitStep(page, 'Confirm recovery kit');
}

test.describe('account & sync flows (AC-1, AC-2, AC-3, AC-4, AC-5, AC-6)', () => {
  test('[AC-1] [AC-5] completes keyboard-only sign-up with generated 6-word passphrase, .txt kit without passphrase, upload, storage meter, and axe', async ({
    page,
    browserName,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    await page.setViewportSize({ width: 1440, height: 900 });

    await seedRecords(page, {
      ...RETURNING_SETTINGS,
      waterLogs: [waterRecord('101', 350)],
    });

    // State A on /account + axe check
    await page.goto('/account');
    await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible();
    await expect(page.getByText(/What the sync server cannot see:/i)).toBeVisible();
    await expectNoAxeViolations(page);
    await shoot(page, 'account-state-a-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot(page, 'account-state-a-390');
    await page.setViewportSize({ width: 1440, height: 900 });

    // Unknown $flow renders not-found
    await page.goto('/account/foo');
    await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible();

    // Open /account/signup and run axe on Step 1
    await page.goto('/account/signup');
    await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible();
    await expectNoAxeViolations(page);
    await shoot(page, 'account-signup-step1-1440');

    const username = uniqueUsername('kb');

    // Keyboard-only sign-up Step 1: focus Username, type, generate 6-word passphrase, submit
    const usernameInput = page.getByLabel('Username', { exact: true });
    await usernameInput.focus();
    await page.keyboard.type(username);

    const generateBtn = page.getByRole('button', { name: 'Generate 6-word passphrase' });
    await generateBtn.focus();
    await page.keyboard.press('Enter');

    const passInput = page.getByLabel('Passphrase', { exact: true });
    await expect.poll(async () => (await passInput.inputValue()).trim().split(' ').length).toBe(6);
    const generatedPassphrase = await passInput.inputValue();
    // Some EFF words are hyphenated (drop-down, felt-tip, t-shirt, yo-yo; ADR-0005).
    expect(generatedPassphrase).toMatch(/^[a-z]+(-[a-z]+)*( [a-z]+(-[a-z]+)*){5}$/);

    const submitStep1 = page.getByRole('button', {
      name: 'Create account & upload local data',
    });
    await submitStep1.focus();
    await page.keyboard.press('Enter');

    // Step 2: Save your recovery kit + axe check at 390x844
    await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
    await shoot(page, 'account-signup-kit-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot(page, 'account-signup-kit-390');
    await expectNoAxeViolations(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Verify downloaded .txt contains the recovery key and username, and NEVER contains the passphrase
    if (browserName === 'chromium') {
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Download kit (.txt)' }).click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toBe(`castiron-recovery-kit-${username}.txt`);
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
      }
      const kitText = Buffer.concat(chunks).toString('utf8');
      expect(kitText).toContain(`@${username}`);
      expect(kitText).not.toContain(generatedPassphrase);
    }

    // Keyboard-only 2-group confirmation
    const groups = (
      await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
    ).map((g) => g.trim());
    const promptText =
      (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
      '';
    const match = /Enter group (\d) and group (\d)/.exec(promptText);
    if (!match) throw new Error(`Missing prompt: ${promptText}`);
    const g1 = Number(match[1]);
    const g2 = Number(match[2]);

    const firstGroupInput = page.getByLabel(`Group ${String(g1)}`);
    await firstGroupInput.focus();
    await page.keyboard.type(groups[g1 - 1] ?? '');

    const secondGroupInput = page.getByLabel(`Group ${String(g2)}`);
    await secondGroupInput.focus();
    await page.keyboard.type(groups[g2 - 1] ?? '');

    const confirmBtn = page.getByRole('button', { name: 'Confirm recovery kit' });
    await confirmBtn.focus();
    await page.keyboard.press('Enter');

    // State B on /account: storage meter + synced record count + axe at 390x844
    await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(`@${username}`)).toBeVisible();
    await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
    await shoot(page, 'account-state-b-1440');
    await page.setViewportSize({ width: 390, height: 844 });
    await shoot(page, 'account-state-b-390');
    await expectNoAxeViolations(page);
  });

  test('[AC-2] [AC-3] signs in a second 390x844 context choosing Merge, lists active sessions, and revokes the second device', async ({
    page,
    browser,
  }, testInfo) => {
    test.setTimeout(240_000);
    const ip = clientIpHeaders(testInfo);
    await page.context().setExtraHTTPHeaders(ip(0));
    await page.setViewportSize({ width: 1440, height: 900 });

    const username = uniqueUsername('mrg');
    const aWater = waterRecord('201', 300);
    await seedRecords(page, { ...RETURNING_SETTINGS, waterLogs: [aWater] });
    await createAccountViaUi(page, username, PASSPHRASE_A, 'Desktop Mac');

    // Wait until Device A pushes its water log (in-app navigation avoids cutting off lazy loads on WebKit, TEST-AS177)
    await openToday(page);
    await expect
      .poll(async () => (await readStoreIds(page, 'outbox')).length, { timeout: 60_000 })
      .toBe(0);

    // Second context at 390x844 with its own local record
    const baseURL = testInfo.project.use.baseURL;
    const contextB: BrowserContext = await browser.newContext({
      ...(baseURL ? { baseURL } : {}),
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
      extraHTTPHeaders: ip(1),
    });
    const watchB = watchConsoleErrors(contextB);
    // Length of watchB.errors at the revoke click; REVOKED_401_ALLOWANCE applies only to errors after it.
    let revokeIndex: number;
    // K101 forced order: hold B's account summary requests (GET /api/account) until the revoke has committed, so at
    // least one always lands after it and gets the revoked device's 401, the case REVOKED_401_ALLOWANCE covers.
    let releaseSummary = (): void => undefined;
    const summaryHeld = new Promise<void>((resolve) => {
      releaseSummary = resolve;
    });
    try {
      const pageB = await contextB.newPage();
      // Summary requests B has sent that have not finished or failed yet.
      const summariesInFlight = new Set<Request>();
      const isSummary = (request: Request): boolean =>
        request.method() === 'GET' && new URL(request.url()).pathname === '/api/account';
      pageB.on('request', (request) => {
        if (isSummary(request)) summariesInFlight.add(request);
      });
      const settled = (request: Request): void => {
        summariesInFlight.delete(request);
      };
      pageB.on('requestfinished', settled);
      pageB.on('requestfailed', settled);
      await pageB.route(/\/api\/account$/, async (route) => {
        if (route.request().method() === 'GET') await summaryHeld;
        // The app aborts a summary request when a newer one starts or the page signs out; nothing is left to send.
        await route.continue().catch(() => undefined);
      });
      const bWater = waterRecord('202', 450);
      await seedRecords(pageB, { ...RETURNING_SETTINGS, waterLogs: [bWater] });

      await pageB.goto('/account/signin');
      await expect(pageB.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible();
      await expectNoAxeViolations(pageB);

      await pageB.getByLabel('Username', { exact: true }).fill(username);
      await pageB.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE_A);
      await pageB.getByLabel('Device name', { exact: true }).fill('Pocket iPhone');
      await pageB.getByRole('button', { name: 'Sign in' }).click();

      // Merge choice card defaults to Merge; run axe and continue
      await expect(pageB.getByText('This device already has local data')).toBeVisible({
        timeout: 60_000,
      });
      await expect(
        pageB.getByRole('radio', { name: /^Merge this device's data into my account/i }),
      ).toBeChecked();
      await expectNoAxeViolations(pageB);

      await pageB.getByRole('button', { name: 'Continue & sync' }).click();
      await expect(pageB.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
        timeout: 60_000,
      });

      await expect
        .poll(() => readStoreIds(pageB, 'waterLogs'), { timeout: 60_000 })
        .toEqual([String(aWater['id']), String(bWater['id'])].sort());

      // Device A opens /account/sessions in-app, inspects both sessions, runs axe at 390x844, and revokes Pocket iPhone
      await page.setViewportSize({ width: 390, height: 844 });
      await openAccountFlow(page, 'sessions', 'Active Sessions');
      await expect(page.getByText('Desktop Mac')).toBeVisible();
      await expect(page.getByText('Pocket iPhone')).toBeVisible();
      await expectNoAxeViolations(page);

      await page.getByRole('button', { name: 'Revoke' }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      // Modal dialog hides background landmarks; disable landmark-one-main & page-has-heading-one per test.ts
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
      revokeIndex = watchB.errors.length;
      await dialog.getByRole('button', { name: 'Revoke session' }).click();

      await expect(page.getByText('Pocket iPhone')).toBeHidden({ timeout: 30_000 });
      releaseSummary();
      // Let the released summary requests reach the server and their 401s reach B's console before closing.
      await expect.poll(() => summariesInFlight.size, { timeout: 15_000 }).toBe(0);
    } finally {
      releaseSummary();
      await contextB.close();
    }
    expect(watchB.csp).toEqual([]);
    expect(unexpectedErrors(watchB.errors.slice(0, revokeIndex), [])).toEqual([]);
    expect(unexpectedErrors(watchB.errors.slice(revokeIndex), REVOKED_401_ALLOWANCE)).toEqual([]);
  });

  test('[AC-4] changes passphrase, verifies kit, signs out keeping local data, and recovers with kit', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const ip = clientIpHeaders(testInfo);
    await page.context().setExtraHTTPHeaders(ip(0));
    await page.setViewportSize({ width: 390, height: 844 });

    const username = uniqueUsername('rec');
    await seedRecords(page, RETURNING_SETTINGS);
    const initialKit = await createAccountViaUi(page, username, PASSPHRASE_A, 'iPhone');

    // Change passphrase via /account link + axe
    await page
      .getByRole('main')
      .getByRole('link', { name: /Change passphrase/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Change Passphrase' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByLabel('Current passphrase', { exact: true }).fill(PASSPHRASE_A);
    await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE_B);
    await page.getByRole('button', { name: 'Update passphrase' }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
      timeout: 60_000,
    });

    // Verify recovery kit on /account/kit via /account link + axe
    await page
      .getByRole('main')
      .getByRole('link', { name: /Verify or rotate recovery kit/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Recovery Kit' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByLabel('Saved recovery key', { exact: true }).fill(initialKit);
    await page.getByRole('button', { name: 'Verify existing kit' }).click();
    await expect(page.getByText('Your recovery kit matches this account.')).toBeVisible({
      timeout: 60_000,
    });

    // Return to /account then Sign out keeping local data -> State C on /account + axe
    await page.getByRole('link', { name: /Back to Account/i }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: /^Sign out/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign Out' })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();

    // A sign-out the user chose is calm news with one "Sign in", not the session-ended warning (Q3-1s-4).
    await expect(page.getByText("You're signed out")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText('Signed out — local data is safe')).toHaveCount(0);
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Sign in', exact: true }),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Sign in again' })).toHaveCount(0);
    await expectNoAxeViolations(page);

    // Recover with kit on fresh IP slot + axe
    await page.context().setExtraHTTPHeaders(ip(1));
    await page.getByRole('button', { name: 'Use recovery kit' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Recover Account' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByLabel('Recovery key', { exact: true }).fill(initialKit);
    await page.getByRole('button', { name: 'Generate 6-word passphrase' }).click();
    await expect
      .poll(
        async () => (await page.getByLabel('New passphrase', { exact: true }).inputValue()).length,
      )
      .toBeGreaterThan(14);
    await page.getByRole('button', { name: 'Recover account' }).click();

    await confirmRecoveryKitStep(page, 'Confirm new recovery kit');
    await expect(page.getByText(`@${username}`)).toBeVisible();
  });

  test('[AC-4] resets encrypted account, deletes account keeping local data, and wipes database cleanly even with a second tab open', async ({
    page,
  }, testInfo) => {
    test.setTimeout(240_000);
    const ip = clientIpHeaders(testInfo);
    await page.context().setExtraHTTPHeaders(ip(0));
    await page.setViewportSize({ width: 1440, height: 900 });

    const username = uniqueUsername('rst');
    const localWater = waterRecord('401', 500);
    await seedRecords(page, { ...RETURNING_SETTINGS, waterLogs: [localWater] });
    await createAccountViaUi(page, username, PASSPHRASE_A, 'Studio Mac');

    // Reset encrypted account via /account link + axe at 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await page
      .getByRole('main')
      .getByRole('link', { name: /Reset encrypted account/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Reset Account' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByLabel('New passphrase', { exact: true }).fill(PASSPHRASE_B);
    await page.getByLabel('Confirmation phrase', { exact: true }).fill(`RESET ${username}`);
    await page.getByRole('button', { name: 'Reset encrypted account' }).click();
    await confirmRecoveryKitStep(page, 'Confirm new recovery kit');

    // Delete account keeping local copy via /account link + axe
    await page
      .getByRole('main')
      .getByRole('link', { name: /Delete account/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Delete Account' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByLabel('Current passphrase', { exact: true }).fill(PASSPHRASE_B);
    await page.getByRole('button', { name: 'Delete account permanently' }).click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete account', exact: true })
      .click({ timeout: 60_000 });
    await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
      timeout: 60_000,
    });
    expect(await readStoreIds(page, 'waterLogs')).toEqual([String(localWater['id'])]);

    // Create fresh account on slot 1, open second tab, and verify Remove-all leaves zero database & zero castiron.* keys
    await page.context().setExtraHTTPHeaders(ip(1));
    const username2 = uniqueUsername('wipe');
    await createAccountViaUi(page, username2, PASSPHRASE_A, 'Shared PC');

    const page2 = await page.context().newPage();
    await page2.goto('/today');
    await expect(page2.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await page2.waitForLoadState('networkidle');

    // Navigate SPA-side in tab 1 to /account/signout and Remove all data
    await page
      .getByRole('main')
      .getByRole('link', { name: /^Sign out/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: 'Sign Out' })).toBeVisible();
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
      .click();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Sign out & remove data' }).click();

    await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
      timeout: 30_000,
    });

    const wipeCheck = await page.evaluate(async () => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      keys: Object.keys(localStorage).filter((k) => k.startsWith('castiron.')),
    }));
    expect(wipeCheck.dbs).not.toContain('castiron');
    expect(wipeCheck.keys).toEqual([]);
    await page2.close();
  });

  test('[AC-6] shows 90-day recovery-kit reminder on Today and /account when seeded old, and clears both after verification', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    await page.setViewportSize({ width: 390, height: 844 });

    const username = uniqueUsername('kit');
    await seedRecords(page, RETURNING_SETTINGS);
    const savedKit = await createAccountViaUi(page, username, PASSPHRASE_A, 'iPhone');

    // Backdate recoveryKitCheckedAt to 95 days ago via Castiron's real /data JSON backup import UI
    const ninetyFiveDaysAgo = Date.now() - 95 * 24 * 60 * 60 * 1_000;
    const stampedSettings = stamp(
      'settings',
      null,
      {
        ...structuredClone(SETTINGS_DEFAULTS),
        id: SINGLETON_IDS.settings,
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        recoveryKitCheckedAt: ninetyFiveDaysAgo,
      },
      initialClock('e2e5eed000000001'),
      'e2e5eed000000001',
      Date.now() + 5_000,
    ).record;

    const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
    await bottomNav.getByRole('link', { name: 'More', exact: true }).click();
    await page
      .getByRole('main')
      .getByRole('link', { name: /Export & Import/i })
      .click();
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();

    await page.getByLabel('Choose Castiron JSON backup file').setInputFiles({
      name: 'kit-backdate.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          format: 'castiron-export',
          version: 1,
          exportedAt: new Date().toISOString(),
          app: { version: '0.1.0' },
          tables: { settings: [stampedSettings] },
        }),
        'utf8',
      ),
    });
    await page.getByRole('button', { name: 'Merge into my data' }).click();
    await expect(page.getByText(/Imported 1 record/i)).toBeVisible();

    // Today shows account.kitCheck card
    await bottomNav.getByRole('link', { name: 'Today', exact: true }).click();
    await expect(page.getByText('Time for a quick recovery-kit check')).toBeVisible({
      timeout: 30_000,
    });

    // /account also shows the card; Verify my kit navigates to /account/kit and clears both
    await bottomNav.getByRole('link', { name: 'More', exact: true }).click();
    // LOST-CLICK forced order: the storage summary (GET /api/account) answers while the button is held down. Nothing
    // above the button may move then, or the release lands off it and the press is lost.
    let releaseSummary = (): void => undefined;
    const summaryGate = new Promise<void>((resolve) => {
      releaseSummary = resolve;
    });
    await page.route('**/api/account', async (route) => {
      await summaryGate;
      // A newer fetch aborts the one held here; then there is nothing left to continue.
      await route.continue().catch(() => undefined);
    });
    await page
      .getByRole('main')
      .getByRole('link', { name: /Account & Sync/i })
      .click();
    await expect(page.getByText('Time for a quick recovery-kit check')).toBeVisible();
    const verify = page.getByRole('button', { name: 'Verify my kit' });
    await verify.hover();
    // The card, not the button: a pressed button is drawn slightly smaller.
    const card = page.getByRole('region', { name: 'Recovery-kit check' });
    const placed = await card.boundingBox();
    await page.mouse.down();
    releaseSummary();
    await expect(page.getByText(/of 50 MB used/i)).toBeVisible();
    expect(await card.boundingBox()).toEqual(placed);
    await page.mouse.up();

    await expect(page.getByRole('heading', { level: 1, name: 'Recovery Kit' })).toBeVisible();
    await page.getByLabel('Saved recovery key', { exact: true }).fill(savedKit);
    await page.getByRole('button', { name: 'Verify existing kit' }).click();
    await expect(page.getByText('Your recovery kit matches this account.')).toBeVisible({
      timeout: 60_000,
    });

    await page.getByRole('link', { name: /Back to Account/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    await expect(page.getByText('Time for a quick recovery-kit check')).toBeHidden();

    await bottomNav.getByRole('link', { name: 'Today', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expect(page.getByText('Time for a quick recovery-kit check')).toBeHidden();
    await page.waitForLoadState('networkidle');
  });

  test('ACCOUNT-SHIFT: the storage meter keeps one height before and after the answer, at 320 px and 200 % text', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    await seedRecords(page, RETURNING_SETTINGS);
    await createAccountViaUi(page, uniqueUsername('meter'), PASSPHRASE_A, 'iPhone');
    await page.waitForLoadState('networkidle');

    let gate = Promise.resolve();
    await page.route('**/api/account', async (route) => {
      await gate;
      // A newer fetch or a navigation aborts a held one; then there is nothing left to answer.
      try {
        const response = await route.fetch();
        const body = (await response.json()) as Record<string, unknown>;
        await route.fulfill({
          response,
          // The longest text the 50 MB quota can produce.
          json: { ...body, bytesUsed: 10_380_000, recordCount: 1_234_567 },
        });
      } catch {
        await route.abort().catch(() => undefined);
      }
    });

    for (const width of [320, 390, 1440]) {
      for (const text of ['100%', '200%']) {
        await page.setViewportSize({ width, height: 844 });
        let release = (): void => undefined;
        gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        await page.goto('/account');
        await page.evaluate((size) => {
          document.documentElement.style.fontSize = size;
        }, text);
        const meter = page.getByRole('meter', { name: 'Encrypted storage' });
        await expect(meter).toHaveAttribute('aria-valuetext', 'Storage use not loaded yet');
        const before = (await meter.boundingBox())?.height;
        release();
        await expect(meter).toHaveAttribute('aria-valuetext', /1,234,567 records$/);
        const after = (await meter.boundingBox())?.height;
        expect(after, `meter height at ${String(width)} px, ${text} text`).toBe(before);
        // Nothing spills out sideways.
        expect(await meter.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.waitForLoadState('networkidle');
      }
    }
  });

  test('ACCOUNT-SHIFT: the status card keeps its height while the sync status loads, at 320 px and 200 % text', async ({
    page,
  }, testInfo) => {
    test.setTimeout(180_000);
    await page.context().setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    await seedRecords(page, RETURNING_SETTINGS);
    const username = uniqueUsername('line');
    // Long and without a space, so it can only fit the column by breaking inside the word.
    const device = 'KavinsIphoneFifteenProMax';
    await createAccountViaUi(page, username, PASSPHRASE_A, device);
    await page.waitForLoadState('networkidle');

    // Forced order: the sync engine's code is held, so the page is drawn with the default status; then the sync
    // requests are held, so the engine stops at "syncing" with the change still queued. The app imports no sync code
    // before its preload links load, so the link is what is held: WebKit can answer it from its memory cache, with no
    // request for a route to hold.
    await page.addInitScript(() => {
      // eslint-disable-next-line @typescript-eslint/unbound-method -- called below with the element as `this`.
      const append = HTMLHeadElement.prototype.append;
      const held = new Promise<void>((resolve) => {
        (window as unknown as { releaseSyncCode: () => void }).releaseSyncCode = resolve;
      });
      HTMLHeadElement.prototype.append = function (...nodes: (Node | string)[]): void {
        const sync = nodes.some(
          (node) => node instanceof HTMLLinkElement && node.href.includes('/assets/lifecycle-'),
        );
        if (!sync) {
          append.apply(this, nodes);
          return;
        }
        void held.then(() => {
          append.apply(this, nodes);
        });
      };
    });
    let server = Promise.resolve();
    await page.route('**/api/sync/**', async (route) => {
      await server;
      await route.continue().catch(() => undefined);
    });
    const gate = () => {
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { held, release };
    };

    const sizes = [
      [320, '200%'],
      [320, '100%'],
      [390, '200%'],
      [390, '100%'],
    ] as const;
    for (const [index, [width, text]] of sizes.entries()) {
      await page.setViewportSize({ width, height: 844 });
      // Signed in, so the record is queued for upload.
      await seedRecords(page, { waterLogs: [waterRecord(`70${String(index)}`, 250)] });
      const serverGate = gate();
      server = serverGate.held;
      await page.goto('/account', { waitUntil: 'domcontentloaded' });
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, text);
      const card = page.getByRole('region', { name: `@${username}` });
      const line = page.getByTestId('account-status-line');
      const height = async () => {
        await page.evaluate(() => document.fonts.ready);
        return (await card.boundingBox())?.height;
      };
      const at = `at ${String(width)} px, ${text} text`;
      // Lines of text in the status column that leave it or reach under "Sync now".
      const strayText = () =>
        line.evaluate((status) => {
          const column = status.closest('div');
          const button = column?.parentElement?.querySelector('button')?.getBoundingClientRect();
          if (!column || !button) return ['no column or button'];
          const box = column.getBoundingClientRect();
          const stray: string[] = [];
          const walker = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(node);
            for (const rect of range.getClientRects()) {
              const under =
                rect.right > button.left &&
                rect.left < button.right &&
                rect.bottom > button.top &&
                rect.top < button.bottom;
              if (under || rect.right > box.right + 0.5) stray.push(node.textContent ?? '');
            }
          }
          return stray;
        });

      await expect(line).toHaveText('Waiting for first sync');
      const waiting = await height();
      expect.soft(await strayText(), `text outside the column while waiting ${at}`).toEqual([]);
      await page.evaluate(() => {
        (window as unknown as { releaseSyncCode: () => void }).releaseSyncCode();
      });
      await expect(line).toHaveText(/^Syncing \d+ changes?…$/);
      await expect(card.getByText(/^\d+ local changes? queued$/)).toBeVisible();
      expect.soft(await height(), `card height while syncing ${at}`).toBe(waiting);
      serverGate.release();
      await expect(line).toHaveText('Synced just now');
      await expect(card.getByText(`Device: ${device}`)).toBeVisible();
      await expect(page.getByRole('meter', { name: 'Encrypted storage' })).toHaveAttribute(
        'aria-valuetext',
        /of 50 MB used/,
      );
      expect.soft(await height(), `card height when synced ${at}`).toBe(waiting);
      expect.soft(await strayText(), `text outside the column when synced ${at}`).toEqual([]);
      await page.waitForLoadState('networkidle');
    }
  });

  test.describe('deliberate HTTP 4xx/429 & offline error handling', () => {
    // Browser fetch logs intentional 4xx/429 responses from /api/auth/* as Failed to load resource,
    // and `context.setOffline(true)` can catch an idle boot chunk download in WebKit (`sync.spec.ts:32`).
    // Keep as a 1-element array: Playwright's `test.use` treats 2-element arrays as `[value, options]` tuples.
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: (?:the server responded with a status of (?:400|401|403|413|426|429) .*\/api\/auth\/|(?:net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/(?:api\/|assets\/[\w.-]+\.js:))/,
      ],
    });

    test('[AC-1] renders offline banner, distinct 426/400/413/403/401 pipeline error copy, and real 429 lockout copy on dedicated IP', async ({
      page,
      context,
    }) => {
      test.setTimeout(180_000);
      await context.setExtraHTTPHeaders({ 'X-Forwarded-For': DEDICATED_429_IP });
      await page.setViewportSize({ width: 390, height: 844 });

      await page.goto('/account/signin');
      await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible();
      // Wait for boot idle catalog & housekeeping fetches so setOffline(true) doesn't abort them
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);

      // 1. Offline banner & disabled submit button
      await context.setOffline(true);
      await expect(
        page.getByText(
          "You're offline. Account changes need an internet connection—your local data is unaffected.",
        ),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeDisabled();
      await context.setOffline(false);
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();

      await page.getByLabel('Username', { exact: true }).fill('lockoutprobe');
      await page.getByLabel('Passphrase', { exact: true }).fill('wrong passphrase attempt');

      // 2. Intercept /api/auth/prelogin with 426, 400, 413, 403, 401 (verify 403 is not retried)
      const probes: readonly {
        status: number;
        code: string;
        expected: string;
        expectNotRecognisedHidden?: boolean;
      }[] = [
        {
          status: 426,
          code: 'update_required',
          expected: 'A newer version of Castiron is required to sync. Update the app to continue.',
          expectNotRecognisedHidden: true,
        },
        {
          status: 400,
          code: 'bad_request',
          expected:
            "Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics.",
          expectNotRecognisedHidden: true,
        },
        {
          status: 413,
          code: 'payload_too_large',
          expected:
            'This item is too large to sync (over 40 KB). Split large recipes into two smaller ones.',
          expectNotRecognisedHidden: true,
        },
        {
          status: 403,
          code: 'forbidden',
          expected: 'The server blocked this request for security. Reload Castiron and try again.',
          expectNotRecognisedHidden: true,
        },
        {
          status: 401,
          code: 'unauthorized',
          expected: "Username or passphrase wasn't recognised.",
        },
      ];

      for (const probe of probes) {
        let hitCount = 0;
        await page.route('**/api/auth/prelogin', async (route) => {
          hitCount += 1;
          await route.fulfill({
            status: probe.status,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { code: probe.code, message: probe.code },
              ...(probe.status === 426 ? { minClientVersion: '9.9.9' } : {}),
            }),
          });
        });
        await page.getByRole('button', { name: 'Sign in' }).click();
        await expect(page.getByText(probe.expected)).toBeVisible();
        if (probe.expectNotRecognisedHidden) {
          await expect(page.getByText(/wasn't recognised/i)).toBeHidden();
        }
        if (probe.status === 403) {
          expect(hitCount).toBe(1);
        }
        await page.unroute('**/api/auth/prelogin');
      }

      // 3. Real 429 rate_limited lockout after repeated wrong sign-ins against the real B3 server
      for (let attempt = 0; attempt < 11; attempt += 1) {
        await page.getByRole('button', { name: 'Sign in' }).click();
        const lockout = page.getByText(/Too many attempts\. Try again in /i);
        const wrong = page.getByText("Username or passphrase wasn't recognised.");
        await expect(lockout.or(wrong)).toBeVisible({ timeout: 30_000 });
        if (await lockout.isVisible()) {
          break;
        }
      }
      await expect(
        page.getByText(/Too many attempts\. Try again in \d+ minutes?\./i),
      ).toBeVisible();
    });
  });
});

/** Q3-1-3: the flow header is the shared PageHeader; at 200% text its title, back link and actions still fit. */
async function measureFlowHeader(
  page: Page,
  backName: RegExp,
  actionName?: string,
): Promise<{
  readonly h1Text: string;
  readonly h1Clipped: boolean;
  readonly back: { readonly width: number; readonly height: number } | null;
  readonly action: {
    readonly left: number;
    readonly right: number;
    readonly height: number;
  } | null;
  readonly vw: number;
  readonly overflow: number;
}> {
  const header = page.locator('main header').first();
  const h1 = header.locator('h1');
  await expect(h1).toBeVisible({ timeout: 15_000 });
  const backBox = await header.getByRole('link', { name: backName }).boundingBox();
  const actionBox = actionName
    ? await header.getByRole('button', { name: actionName }).boundingBox()
    : null;
  const dims = await h1.evaluate((el) => ({
    text: el.textContent,
    clipped: el.scrollWidth > el.clientWidth,
    vw: document.documentElement.clientWidth,
    // The header's own boxes and text only: page content below it is out of this check's scope.
    overflow: (() => {
      const header = el.closest('header');
      if (!header) return 0;
      let right = header.getBoundingClientRect().right;
      for (const node of header.querySelectorAll('*'))
        right = Math.max(right, node.getBoundingClientRect().right);
      const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        right = Math.max(right, range.getBoundingClientRect().right);
      }
      return Math.ceil(right - document.documentElement.clientWidth);
    })(),
  }));
  return {
    h1Text: dims.text,
    h1Clipped: dims.clipped,
    back: backBox ? { width: backBox.width, height: backBox.height } : null,
    action: actionBox
      ? { left: actionBox.x, right: actionBox.x + actionBox.width, height: actionBox.height }
      : null,
    vw: dims.vw,
    overflow: dims.overflow,
  };
}

async function setTextSize(page: Page, zoom: '100%' | '200%'): Promise<void> {
  await page.evaluate((z) => {
    document.documentElement.style.fontSize = z === '100%' ? '' : z;
  }, zoom);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test.describe('account flow header (Q3-1-3, Q3-1-17)', () => {
  test('uses the shared header with a sentence-case title that fits at 320 and 390 px with 200% text', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_SETTINGS);
    for (const [path, title] of [
      ['/account/signin', 'Sign in'],
      ['/account/signup', 'Create account'],
    ] as const) {
      for (const width of [320, 390] as const) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(path);
        await setTextSize(page, '200%');
        const tag = `${path} @ ${String(width)}/200%`;
        const m = await measureFlowHeader(page, /Back to Account/);
        expect.soft(m.h1Text, `${tag}: sentence-case title`).toBe(title);
        expect.soft(m.h1Clipped, `${tag}: title not clipped`).toBe(false);
        expect.soft(m.overflow, `${tag}: header inside the screen`).toBeLessThanOrEqual(0);
        expect.soft(m.back, `${tag}: back link`).not.toBeNull();
        expect.soft(m.back?.width ?? 0, `${tag}: back link width`).toBeGreaterThanOrEqual(44);
        expect.soft(m.back?.height ?? 0, `${tag}: back link height`).toBeGreaterThanOrEqual(44);
        const pinned = await page.locator('main header').first().getAttribute('data-pinned');
        expect.soft(pinned, `${tag}: the shared sticky header`).not.toBeNull();
      }
    }
  });
});
