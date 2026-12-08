import {
  createAccountViaUi,
  signInViaUi,
  uniqueCredentials,
  waitForSyncStatus,
} from '../support/accounts';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import { localDay, makeWaterLog, returningSettings, seedJourney } from '../support/records';

/**
 * Journey 9: Multi-device account & E2EE sync (`AC-1`, `AC-2`, `AC-3`, `AC-4`, `TD-3`, `TR-9`).
 * Exercises two live browser contexts against the local Node server:
 * - Device A creates account + kit with local data (`localOnly` -> `syncing` -> `upToDate`)
 * - Device B signs in choosing Merge (and Device C verifies Replace/Discard)
 * - Offline edits on B + online edits on A converge identically on both
 * - Active workout started on A appears on B after sync (`TR-9`)
 * - A revokes B's session -> B transitions to `signedOut` (`Sign in to sync`)
 */

// Deliberate offline API/asset fetch aborts during Device B's simulated offline phase, plus expected 401 when Device B syncs after AC-4 revocation.
const OFFLINE_ALLOWANCE = [
  /^console\.error: Failed to load resource: (?:net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/(?:api\/|data\/|assets\/[\w.-]+\.js:)/,
];
const DEVICE_B_ALLOWANCE = [
  ...OFFLINE_ALLOWANCE,
  /^console\.error: Failed to load resource: the server responded with a status of 401 \(Unauthorized\) \(https?:\/\/[^/]+\/api\/sync\//,
];

test.use({
  serviceWorkers: 'block',
  allowedConsoleErrors: OFFLINE_ALLOWANCE,
});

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
  test.setTimeout(180_000);
  const today = localDay();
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
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
    await expect(page.getByText('300 ml').first()).toBeVisible({ timeout: 15_000 });
  });

  const deviceB = await newDevice({ slot: 1, allowedConsoleErrors: DEVICE_B_ALLOWANCE });

  await test.step('AC-2: Device B seeds local data and signs in choosing Merge', async () => {
    await seedJourney(deviceB.page, {
      settings: [returningSettings()],
      waterLogs: [waterB],
    });
    await signInViaUi(deviceB.page, credsB, { localData: 'merge', testInfo, ipSlot: 1 });
    await deviceB.page.goto('/today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    // Sync Device A to pull Device B's merged water log
    await page.goto('/diagnostics');
    await page.getByRole('button', { name: 'Sync now' }).click();
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await expect
      .poll(() => readStoreIds(page, 'waterLogs'))
      .toEqual(await readStoreIds(deviceB.page, 'waterLogs'));
    expect(await readStoreIds(deviceB.page, 'waterLogs')).toHaveLength(2);
  });

  await test.step('AC-3, TD-3 & TR-9: B edits offline, A starts an active workout, and both converge after reconnect', async () => {
    await deviceB.page.goto(`/food/${today}`);
    await expect(deviceB.page.getByTestId('water-panel')).toBeVisible({ timeout: 20_000 });
    // Route /api/** with internetdisconnected (matching e2e/sync.spec.ts) so lazy engine chunks can still run while API calls fail.
    await deviceB.page.route('**/api/**', (route) => route.abort('internetdisconnected'));
    await deviceB.page
      .getByTestId('water-panel')
      .getByRole('button', { name: 'Add 250 ml water' })
      .click();
    // On mobile (<1024px) SyncBadge lives on Today; use SPA navigation so the in-memory sync engine status persists.
    await deviceB.page.getByRole('link', { name: 'Today', exact: true }).first().click();
    await waitForSyncStatus(
      deviceB.page,
      /^Sync status: (?:Offline(?: · \d+ saved)?|Retrying sync)/,
      20_000,
    );

    // Device A starts an active workout online and completes a set
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    const activeUrl = page.url();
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
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    // Device B comes back online -> syncs offline water edit & pulls A's active workout
    await deviceB.page.unroute('**/api/**');
    await deviceB.context.setOffline(true);
    await deviceB.context.setOffline(false);
    await deviceB.page.goto('/diagnostics');
    await deviceB.page.getByRole('button', { name: 'Sync now' }).click();
    await deviceB.page.goto('/today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    await page.goto('/diagnostics');
    await page.getByRole('button', { name: 'Sync now' }).click();
    await page.goto('/today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await expect
      .poll(() => readStoreIds(page, 'waterLogs'))
      .toEqual(await readStoreIds(deviceB.page, 'waterLogs'));
    expect(await readStoreIds(page, 'waterLogs')).toHaveLength(3);

    // Verify A's active workout appears on B (TR-9)
    await deviceB.page.goto(activeUrl);
    await expect(
      deviceB.page.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
    ).toBeChecked({ timeout: 20_000 });
  });

  await test.step('AC-4 & TD-3: Device A revokes Device B session -> B enters signedOut state', async () => {
    await page.goto('/account/sessions');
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
    await deviceB.page.goto('/diagnostics');
    await deviceB.page.getByRole('button', { name: 'Sync now' }).click();
    await deviceB.page.goto('/today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Sign in to sync/, 20_000);
    await expectNoAxeViolations(page);
  });

  await test.step('AC-2 (Discard/Replace path): Device C signs in choosing Replace and discards local logs', async () => {
    const deviceC = await newDevice({ slot: 2, allowedConsoleErrors: OFFLINE_ALLOWANCE });
    await seedJourney(deviceC.page, {
      settings: [returningSettings()],
      waterLogs: [waterDiscard],
    });
    await signInViaUi(deviceC.page, credsC, { localData: 'replace', testInfo, ipSlot: 2 });
    await deviceC.page.goto('/today');
    await waitForSyncStatus(deviceC.page, /^Sync status: Synced/, 30_000);
    const idsC = await readStoreIds(deviceC.page, 'waterLogs');
    expect(idsC).toHaveLength(3);
    expect(idsC).not.toContain(waterDiscard['id']);
  });
});
