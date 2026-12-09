import {
  createAccountViaUi,
  signInViaUi,
  triggerSyncNowViaBadge,
  uniqueCredentials,
  waitForOutboxDrained,
  waitForSyncStatus,
} from '../support/accounts';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import { browserUtcDay, makeWaterLog, returningSettings, seedJourney } from '../support/records';

/**
 * Journey 9: Multi-device account & E2EE sync (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `TD-3`, `TR-9`).
 * Exercises two live browser contexts against the local Node server:
 * - Device A creates account + kit with local data (`localOnly` -> `Synced`)
 * - Device B signs in choosing Merge (and Device C verifies Replace/Discard)
 * - Offline edits on B + online edits on A converge identically on both
 * - Active workout started on A appears on B after sync (`TR-9`)
 * - A revokes B's session -> B transitions to `signedOut` (`Sign in to sync`)
 */

// Deliberate offline API/asset fetch aborts scoped ONLY to Device B's offline block, plus expected 401 on Device B's post-revoke sync.
const OFFLINE_ALLOWANCE = [
  /^console\.error: Failed to load resource: (?:net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/(?:api\/|data\/|assets\/[\w.-]+\.js:)/,
];
const REVOKED_401_ALLOWANCE = [
  /^console\.error: Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(https?:\/\/[^/]+\/api\/sync\//,
];

// Keep real browser clock here because multi-device sync/auth validates HLC and session timestamps against the live Node server; pin UTC timezone cleanly.
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

/** Client-side SPA navigation between primary tabs without hard-reloading mid-sync (prevents WebKit aborted fetch pageerrors). */
async function goPrimaryTabViaUi(
  page: import('@playwright/test').Page,
  tab: 'Today' | 'Food' | 'Train',
): Promise<void> {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  if (await sidebar.isVisible()) {
    await sidebar.getByRole('link', { name: tab, exact: true }).click();
    return;
  }
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  if (!(await bottomNav.isVisible())) {
    const back = page.getByRole('link', { name: /^Back to / }).first();
    await back.click();
    await expect(bottomNav).toBeVisible({ timeout: 15_000 });
  }
  await bottomNav.getByRole('link', { name: tab, exact: true }).click();
}

/** Navigates to `/account/sessions` via in-app SPA links on desktop and mobile. */
async function goSessionsViaUi(page: import('@playwright/test').Page): Promise<void> {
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
    timeout: 15_000,
  });
  await page.getByRole('link', { name: /Active sessions/i }).click();
}

/** Triggers Sync now via in-app SPA navigation and returns to Today. */
async function syncInPlaceViaBadge(page: import('@playwright/test').Page): Promise<void> {
  await triggerSyncNowViaBadge(page);
  await goPrimaryTabViaUi(page, 'Today');
}

async function readStoreIds(
  page: import('@playwright/test').Page,
  storeName: string,
): Promise<string[]> {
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
            const rows = (getAll.result as { id: string; deleted?: boolean }[]).filter(
              (r) => !r.deleted,
            );
            resolve(rows.map((r) => r.id).sort());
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

test('[AC-1] [AC-2] [AC-3] [AC-4] [TD-3] [TR-9] two-device account sync, merge/discard, offline convergence, active workout sync, and session revocation', async ({
  page,
  newDevice,
}, testInfo) => {
  // Multi-device Argon2id signup/sign-in, convergence, active workout sync, and session revoke needs 240s.
  test.setTimeout(240_000);
  const today = await browserUtcDay(page);
  const credsA = uniqueCredentials(testInfo, { prefix: 'synca', deviceName: 'Device A' });
  const credsB = { ...credsA, deviceName: 'Device B' };
  const credsC = { ...credsA, deviceName: 'Device C' };

  const waterA = makeWaterLog(today, 300);
  const waterB = makeWaterLog(today, 450);
  const waterDiscard = makeWaterLog(today, 999);

  await test.step('AC-1 & TD-3: Device A starts localOnly, creates account & kit, and reaches Synced', async () => {
    await seedJourney(page, {
      settings: [returningSettings()],
      waterLogs: [waterA],
    });
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Local only/);

    await createAccountViaUi(page, credsA, { testInfo, ipSlot: 0 });
    await goPrimaryTabViaUi(page, 'Today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
    await expect(page.getByText('300 ml').first()).toBeVisible({ timeout: 15_000 });
  });

  // Device B starts with ZERO console allowance; offline and post-revoke 401 allowances are scoped strictly via withAllowedErrors.
  const deviceB = await newDevice({ slot: 1 });

  await test.step('AC-2: Device B seeds local data and signs in choosing Merge', async () => {
    await seedJourney(deviceB.page, {
      settings: [returningSettings()],
      waterLogs: [waterB],
    });
    await signInViaUi(deviceB.page, credsB, { localData: 'merge', testInfo, ipSlot: 1 });
    await goPrimaryTabViaUi(deviceB.page, 'Today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    // Sync Device A in-place via SyncBadge to pull Device B's merged water log
    await syncInPlaceViaBadge(page);
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await expect
      .poll(() => readStoreIds(page, 'waterLogs'))
      .toEqual(await readStoreIds(deviceB.page, 'waterLogs'));
    expect(await readStoreIds(deviceB.page, 'waterLogs')).toHaveLength(2);
  });

  await test.step('AC-3, TD-3 & TR-9: B edits offline, A starts an active workout, and both converge after reconnect', async () => {
    await goPrimaryTabViaUi(deviceB.page, 'Food');
    await expect(deviceB.page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 20_000,
    });
    const waterPanelB = deviceB.page.getByTestId('water-panel');
    await expect(waterPanelB).toContainText('750 ml', { timeout: 20_000 });
    // Wait for DiaryPage totals/entries above WaterPanel to replace their loading skeletons so WebKit does not shift the button mid-click.
    await expect(deviceB.page.getByLabel("Loading this day's totals")).toHaveCount(0, {
      timeout: 20_000,
    });
    await expect(deviceB.page.getByText('Nothing logged yet today')).toBeVisible({
      timeout: 20_000,
    });
    await deviceB.withAllowedErrors(OFFLINE_ALLOWANCE, async () => {
      // Route /api/** with internetdisconnected (matching e2e/sync.spec.ts) so lazy engine chunks can still run while API calls fail.
      await deviceB.page.route('**/api/**', (route) => route.abort('internetdisconnected'));
      const addWaterBtnB = waterPanelB.getByRole('button', { name: 'Add 250 ml water' });
      await addWaterBtnB.scrollIntoViewIfNeeded();
      await addWaterBtnB.click();
      await expect(waterPanelB).toContainText('1,000 ml', {
        timeout: 15_000,
      });
      // On mobile (<1024px) SyncBadge lives on Today; use SPA navigation so the in-memory sync engine status persists.
      await goPrimaryTabViaUi(deviceB.page, 'Today');
      // Trigger push if debouncer is still queued under server load, or wait for offline/retrying status.
      await waitForSyncStatus(
        deviceB.page,
        /^Sync status: (?:Offline(?: · \d+ saved)?|Retrying sync)/,
        30_000,
      );
      await deviceB.page.unroute('**/api/**');
    });

    // Device A starts an active workout online and completes a set
    await goPrimaryTabViaUi(page, 'Train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Add exercise' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Add exercise' });
    await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Bench Press');
    await picker
      .getByRole('button', { name: /Barbell Bench Press/i })
      .first()
      .click();
    await expect(picker).toBeHidden();
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
    const skip = page.getByRole('button', { name: /^Skip$/i });
    await expect(skip).toBeVisible({ timeout: 10_000 });
    await skip.click();
    await waitForOutboxDrained(page);
    await goPrimaryTabViaUi(page, 'Today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    // Device B comes back online -> syncs offline water edit & pulls A's active workout
    await syncInPlaceViaBadge(deviceB.page);
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    await syncInPlaceViaBadge(page);
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await expect
      .poll(() => readStoreIds(page, 'waterLogs'))
      .toEqual(await readStoreIds(deviceB.page, 'waterLogs'));
    expect(await readStoreIds(page, 'waterLogs')).toHaveLength(3);

    // Verify A's active workout appears on B (TR-9) via the workout bar's Resume (exact name, so the hub card's
    // "Resume workout" can never match it)
    await goPrimaryTabViaUi(deviceB.page, 'Train');
    await deviceB.page
      .getByRole('region', { name: 'Active workout and rest timer' })
      .getByRole('button', { name: 'Resume', exact: true })
      .click({ timeout: 20_000 });
    await expect(deviceB.page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/, { timeout: 20_000 });
    await expect(deviceB.page.getByLabel('Workout name')).toBeVisible({ timeout: 20_000 });
    await waitForOutboxDrained(deviceB.page);
    await expect(
      deviceB.page.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
    ).toBeChecked({ timeout: 20_000 });
  });

  await test.step('AC-4 & TD-3: Device A revokes Device B session -> B enters signedOut state', async () => {
    await goSessionsViaUi(page);
    await expect(page.getByRole('heading', { level: 1, name: 'Sessions' })).toBeVisible({
      timeout: 15_000,
    });
    const deviceBItem = page.getByRole('listitem').filter({ hasText: credsB.deviceName });
    await expect(deviceBItem).toBeVisible({ timeout: 15_000 });
    await deviceBItem.getByRole('button', { name: 'Revoke' }).click();
    const confirmRevoke = page.getByRole('alertdialog');
    await expect(confirmRevoke).toBeVisible();
    await confirmRevoke.getByRole('button', { name: 'Revoke' }).click();
    await expect(deviceBItem).toHaveCount(0, { timeout: 15_000 });

    // Trigger sync on Device B -> hits 401 -> Sync status becomes "Sign in to sync" (signedOut)
    await deviceB.withAllowedErrors(REVOKED_401_ALLOWANCE, async () => {
      await goPrimaryTabViaUi(deviceB.page, 'Today');
      await syncInPlaceViaBadge(deviceB.page);
      await waitForSyncStatus(deviceB.page, /^Sync status: Sign in to sync/, 20_000);
    });
    await expectNoAxeViolations(page);
  });

  await test.step('AC-2 (Discard/Replace path): Device C signs in choosing Replace and discards local logs', async () => {
    const deviceC = await newDevice({ slot: 2 });
    await seedJourney(deviceC.page, {
      settings: [returningSettings()],
      waterLogs: [waterDiscard],
    });
    await signInViaUi(deviceC.page, credsC, { localData: 'replace', testInfo, ipSlot: 2 });
    const idsC = await readStoreIds(deviceC.page, 'waterLogs');
    expect(idsC).toHaveLength(3);
    expect(idsC).not.toContain(waterDiscard['id']);
  });
});
