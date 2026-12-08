import { join } from 'node:path';
import type { Download } from '@playwright/test';
import {
  createAccountViaUi,
  signOutRemoveDataViaUi,
  uniqueCredentials,
  waitForOutboxDrained,
  waitForSyncStatus,
} from '../support/accounts';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  browserUtcDay,
  buildCastironExportFile,
  FIXTURE_OATS,
  makeDiaryEntry,
  makeWaterLog,
  makeWeightMetric,
  returningSettings,
  seedJourney,
} from '../support/records';

/**
 * Journey 11: Data Portability (`DP-1`, `DP-2`, `DP-3`, `AC-4`, `AC-3`, `PR-2`).
 * On Chromium, exports real JSON and CSV files, signs out with "remove data", and re-imports that JSON to
 * restore diary, water, weight, and settings (proving re-import idempotency); on WebKit, where Playwright does
 * not expose a download stream for `saveDownloadFile`, imports a synthetic backup built with `buildCastironExportFile`.
 * Then imports while signed in and verifies records reach History, Progress, and a second device via Strong CSV.
 */
// Keep real browser clock here because signed-in E2EE sync validates HLC and auth timestamps against the live Node server; pin UTC timezone cleanly.
test.use({ serviceWorkers: 'block', timezoneId: 'UTC' });

const STRONG_CSV = join(process.cwd(), 'e2e', 'fixtures', 'data', 'strong.csv');

async function readDownloadBuffer(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

/** Navigates primary tabs via Sidebar or Bottom navigation without unloading active sync fetches. */
async function goTabViaUi(
  page: import('@playwright/test').Page,
  tab: 'Today' | 'Train' | 'More',
): Promise<void> {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  if (await sidebar.isVisible()) {
    await sidebar.getByRole('link', { name: tab, exact: true }).click();
    return;
  }
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  for (let i = 0; i < 3 && !(await bottomNav.isVisible()); i += 1) {
    await page
      .getByRole('link', { name: /^Back to / })
      .first()
      .click();
  }
  await expect(bottomNav).toBeVisible({ timeout: 15_000 });
  await bottomNav.getByRole('link', { name: tab, exact: true }).click();
}

/** Navigates to `/data` via Sidebar or More hub without hard reloads. */
async function goDataViaUi(page: import('@playwright/test').Page): Promise<void> {
  const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
  if (await sidebar.isVisible()) {
    await sidebar.getByRole('link', { name: 'Data', exact: true }).click();
    return;
  }
  await goTabViaUi(page, 'More');
  await page
    .getByRole('main')
    .getByRole('link', { name: /Export & Import/i })
    .click();
}

/** Navigates to `/train/history` via Train hub without hard reloads. */
async function goTrainHistoryViaUi(page: import('@playwright/test').Page): Promise<void> {
  await goTabViaUi(page, 'Train');
  await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
    timeout: 15_000,
  });
  await page
    .getByRole('main')
    .getByRole('link', { name: /^History/i })
    .first()
    .click();
}

/** Navigates to `/progress/exercise/fx:Barbell_Bench_Press_-_Medium_Grip` via Exercises without hard reloads. */
async function goBenchProgressViaUi(page: import('@playwright/test').Page): Promise<void> {
  await goTabViaUi(page, 'Train');
  await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
    timeout: 15_000,
  });
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Exercises/i })
    .first()
    .click();
  await expect(page).toHaveURL(/\/train\/exercises/, { timeout: 15_000 });
  await page.getByPlaceholder('Search by name or alias').fill('Barbell Bench Press');
  await page
    .getByRole('list', { name: 'Exercise results' })
    .getByRole('link', { name: /^Barbell Bench Press\b/i })
    .first()
    .click();
  const fullHistory = page.getByRole('link', { name: 'Full history' });
  await expect(fullHistory).toBeVisible({ timeout: 20_000 });
  await fullHistory.click();
}

test('[DP-1] [DP-2] [DP-3] [AC-4] [AC-3] [PR-2] Chromium JSON & CSV export-to-import round trip (WebKit uses synthetic backup), wipe on sign-out, idempotent import, and Strong CSV sync', async ({
  page,
  newDevice,
  browserName,
}, testInfo) => {
  // Multi-device export/wipe/import, CSV upload, and cross-device E2EE sync verification needs 240s.
  test.setTimeout(240_000);
  const today = await browserUtcDay(page);
  const credsA = uniqueCredentials(testInfo, { prefix: 'dpa', deviceName: 'Export Device' });
  const credsB = uniqueCredentials(testInfo, { prefix: 'dpb', deviceName: 'Import Sync Device' });

  const seededDiary = makeDiaryEntry(FIXTURE_OATS, { day: today, grams: 80 });
  const seededWater = makeWaterLog(today, 500);
  const seededWeight = makeWeightMetric(today, 79.5);
  const seededSettings = returningSettings({
    units: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kj' },
  });

  await seedJourney(page, {
    settings: [seededSettings],
    diaryEntries: [seededDiary],
    waterLogs: [seededWater],
    bodyMetrics: [seededWeight],
  });

  let exportedJsonBuffer: Buffer = Buffer.alloc(0);

  await test.step('DP-1: export JSON and CSVs while signed in', async () => {
    await createAccountViaUi(page, credsA, { testInfo, ipSlot: 0 });
    await goTabViaUi(page, 'Today');
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await goDataViaUi(page);
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoAxeViolations(page);

    if (browserName === 'chromium') {
      const jsonPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export JSON' }).click();
      const jsonDl = await jsonPromise;
      expect(jsonDl.suggestedFilename()).toMatch(/^castiron-export-\d{4}-\d{2}-\d{2}\.json$/);
      exportedJsonBuffer = await readDownloadBuffer(jsonDl);

      const diaryPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Food diary (.csv)' }).click();
      const diaryDl = await diaryPromise;
      expect(diaryDl.suggestedFilename()).toBe('diary.csv');
      expect((await readDownloadBuffer(diaryDl)).toString('utf8')).toContain(FIXTURE_OATS.name);
    } else {
      await page.getByRole('button', { name: 'Export JSON' }).click();
      await expect(
        page.getByText(/^Saved castiron-export-\d{4}-\d{2}-\d{2}\.json\.$/),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Food diary (.csv)' }).click();
      await expect(page.getByText(/^Saved diary\.csv/)).toBeVisible();
      exportedJsonBuffer = Buffer.from(
        JSON.stringify(
          buildCastironExportFile({
            settings: [seededSettings],
            diaryEntries: [seededDiary],
            waterLogs: [seededWater],
            bodyMetrics: [seededWeight],
          }),
        ),
        'utf8',
      );
    }
  });

  await test.step('AC-4 & DP-2: sign out removing data wipes local DB, and JSON import restores + is idempotent', async () => {
    await waitForOutboxDrained(page);
    await page.waitForLoadState('networkidle');
    await signOutRemoveDataViaUi(page);

    await goDataViaUi(page);
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();
    const jsonPayload = {
      name: 'castiron-export.json',
      mimeType: 'application/json',
      buffer: exportedJsonBuffer,
    };
    await page.getByLabel('Choose Castiron JSON backup file').setInputFiles(jsonPayload);
    await expect(page.getByText(/Found /i)).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Merge into my data' }).click();
    await expect(page.getByText(/Imported \d+ records?/i)).toBeVisible({ timeout: 20_000 });

    // Second import changes nothing ("Nothing new to import")
    await page.getByLabel('Choose Castiron JSON backup file').setInputFiles(jsonPayload);
    await page.getByRole('button', { name: 'Merge into my data' }).click();
    await expect(page.getByText('Nothing new to import')).toBeVisible({ timeout: 20_000 });

    // Restored diary entry, water, changed energy setting (kJ), and weight appear across Food and Body
    await page.goto(`/food/${today}`);
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('water-panel')).toContainText('500 ml');
    await expect(page.getByTestId('macro-summary').first()).toContainText(/(?:\b|\d)kJ\b/i);
    await page.goto('/body');
    await expect(page.getByText(/79\.5 kg/).first()).toBeVisible({ timeout: 15_000 });
  });

  await test.step('DP-3, AC-3 & PR-2: signed-in Strong CSV import reaches History, Progress, and a second device', async () => {
    const deviceB = await newDevice({ slot: 1 });
    await createAccountViaUi(deviceB.page, credsB, { testInfo, ipSlot: 1 });
    await goTabViaUi(deviceB.page, 'Today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    // Ensure exercise catalog is ready before CSV import so Barbell Bench Press auto-matches
    await expect
      .poll(
        () =>
          deviceB.page.evaluate(
            () =>
              new Promise<boolean>((resolve) => {
                const req = indexedDB.open('castiron');
                req.onerror = () => {
                  resolve(false);
                };
                req.onsuccess = () => {
                  const db = req.result;
                  try {
                    const getReq = db
                      .transaction('meta', 'readonly')
                      .objectStore('meta')
                      .get('catalog');
                    getReq.onsuccess = () => {
                      db.close();
                      resolve((getReq.result as { value?: unknown } | undefined)?.value != null);
                    };
                    getReq.onerror = () => {
                      db.close();
                      resolve(false);
                    };
                  } catch {
                    db.close();
                    resolve(false);
                  }
                };
              }),
          ),
        { timeout: 30_000 },
      )
      .toBe(true);

    // Import Strong CSV on Device B while signed in -> verify in History & Progress -> verify synced to a fresh device C
    await goDataViaUi(deviceB.page);
    await deviceB.page
      .getByLabel('Choose Strong or Hevy workout CSV file')
      .setInputFiles(STRONG_CSV);
    await expect(deviceB.page.getByText(/Strong CSV · strong\.csv/i)).toBeVisible({
      timeout: 15_000,
    });

    await deviceB.page.getByRole('button', { name: 'Create custom exercise' }).click();
    await deviceB.page.getByRole('button', { name: 'Import 1 workout' }).click();
    await expect(deviceB.page.getByText('Imported 1 workout (5 sets)')).toBeVisible({
      timeout: 20_000,
    });
    await waitForOutboxDrained(deviceB.page);

    await goTrainHistoryViaUi(deviceB.page);
    await expect(deviceB.page.getByRole('heading', { level: 1, name: /History/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(deviceB.page.getByRole('main')).toContainText(
      /Upper Body Strength.*4 working sets/i,
      {
        timeout: 15_000,
      },
    );

    await goBenchProgressViaUi(deviceB.page);
    await expect(deviceB.page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(deviceB.page.getByText(/85 kg/i).first()).toBeVisible({ timeout: 20_000 });

    // Wait for Device B to sync, then pull on Device C (same account)
    await goTabViaUi(deviceB.page, 'Today');
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);
    await deviceB.page.waitForLoadState('networkidle');
    const deviceC = await newDevice({ slot: 2 });
    const { signInViaUi } = await import('../support/accounts');
    await signInViaUi(deviceC.page, credsB, { testInfo, ipSlot: 2 });
    await goTrainHistoryViaUi(deviceC.page);
    await expect(deviceC.page.getByRole('main')).toContainText(
      /Upper Body Strength.*4 working sets/i,
      {
        timeout: 20_000,
      },
    );
    await deviceB.page.waitForLoadState('networkidle');
    await deviceC.page.waitForLoadState('networkidle');
  });
});
