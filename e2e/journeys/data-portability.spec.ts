import { join } from 'node:path';
import type { Download } from '@playwright/test';
import {
  createAccountViaUi,
  signOutRemoveDataViaUi,
  uniqueCredentials,
  waitForSyncStatus,
} from '../support/accounts';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  FIXTURE_OATS,
  localDay,
  makeDiaryEntry,
  makeWaterLog,
  makeWeightMetric,
  returningSettings,
  seedJourney,
} from '../support/records';

/**
 * Journey 11: Data Portability (`DP-1`, `DP-2`, `DP-3`, `AC-4`, `AC-3`, `PR-2`).
 * Exports JSON and CSVs, signs out with "remove data", imports JSON to restore everything, proves re-import
 * is idempotent, imports while signed in and verifies records reach a second device, and imports B8's Strong CSV
 * fixture so it appears in History and Progress.
 */
test.use({ serviceWorkers: 'block' });

const STRONG_CSV = join(process.cwd(), 'e2e', 'fixtures', 'data', 'strong.csv');

async function readDownloadBuffer(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

test('[DP-1] [DP-2] [DP-3] [AC-4] [AC-3] [PR-2] export JSON & CSV, wipe on sign-out, idempotent import, sync to second device, and Strong CSV to Progress', async ({
  page,
  newDevice,
}, testInfo) => {
  test.setTimeout(180_000);
  const today = localDay();
  const credsA = uniqueCredentials(testInfo, { prefix: 'dpa', deviceName: 'Export Device' });
  const credsB = { ...credsA, deviceName: 'Import Sync Device' };

  await seedJourney(page, {
    settings: [returningSettings()],
    diaryEntries: [makeDiaryEntry(FIXTURE_OATS, { day: today, grams: 80 })],
    waterLogs: [makeWaterLog(today, 500)],
    bodyMetrics: [makeWeightMetric(today, 79.5)],
  });

  let exportedJsonBuffer: Buffer = Buffer.alloc(0);

  await test.step('DP-1: export JSON and CSVs while signed in', async () => {
    await createAccountViaUi(page, credsA, { testInfo, ipSlot: 0 });
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);

    await page.goto('/data');
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoAxeViolations(page);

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
  });

  await test.step('AC-4 & DP-2: sign out removing data wipes local DB, and JSON import restores + is idempotent', async () => {
    await signOutRemoveDataViaUi(page);

    await page.goto('/data');
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'castiron-export.json',
      mimeType: 'application/json',
      buffer: exportedJsonBuffer,
    });
    await expect(page.getByRole('button', { name: /Import/i }).first()).toBeVisible({
      timeout: 15_000,
    });
    await page
      .getByRole('button', { name: /Import/i })
      .first()
      .click();
    await expect(page.getByText(/Imported/i).first()).toBeVisible({ timeout: 20_000 });

    // Second import changes nothing ("Nothing new")
    await page.locator('input[type="file"][accept*="json"]').setInputFiles({
      name: 'castiron-export.json',
      mimeType: 'application/json',
      buffer: exportedJsonBuffer,
    });
    await expect(page.getByText(/Nothing new/i).first()).toBeVisible({ timeout: 20_000 });

    // Restored diary entry and weight appear across Food and Body
    await page.goto(`/food/${today}`);
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.goto('/body');
    await expect(page.getByText(/79\.5 kg/).first()).toBeVisible({ timeout: 15_000 });
  });

  await test.step('DP-3, AC-3 & PR-2: signed-in Strong CSV import reaches History, Progress, and a second device', async () => {
    const deviceB = await newDevice({ slot: 1 });
    await createAccountViaUi(deviceB.page, credsB, { testInfo, ipSlot: 1 });
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);

    // Import Strong CSV on Device B while signed in -> verify in History & Progress -> verify synced to a fresh device C
    await deviceB.page.goto('/data');
    await deviceB.page.locator('input[type="file"][accept*="csv"]').setInputFiles(STRONG_CSV);
    await expect(deviceB.page.getByText(/Strong/i).first()).toBeVisible({ timeout: 15_000 });

    // Map any unmatched exercise via custom exercise if shown, then import
    const createCustomBtns = deviceB.page.getByRole('button', { name: /Create custom/i });
    const nUnmatched = await createCustomBtns.count();
    for (let i = 0; i < nUnmatched; i += 1) {
      await createCustomBtns.first().click();
    }
    await deviceB.page.getByRole('button', { name: /Import workouts/i }).click();
    await expect(
      deviceB.page.getByRole('region', { name: 'Notifications' }).getByText(/Imported/i),
    ).toBeVisible({ timeout: 20_000 });

    await deviceB.page.goto('/train/history');
    await expect(deviceB.page.getByRole('heading', { level: 1, name: /History/i })).toBeVisible({
      timeout: 15_000,
    });
    await expect(deviceB.page.getByRole('list').first()).toContainText(/\d+ set/i, {
      timeout: 15_000,
    });

    await deviceB.page.goto('/progress/exercise/fx:Barbell_Bench_Press_-_Medium_Grip');
    await expect(deviceB.page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });

    // Wait for Device B to sync, then pull on Device C (same account)
    await waitForSyncStatus(deviceB.page, /^Sync status: Synced/, 30_000);
    const deviceC = await newDevice({ slot: 2 });
    const { signInViaUi } = await import('../support/accounts');
    await signInViaUi(deviceC.page, credsB, { testInfo, ipSlot: 2 });
    await deviceC.page.goto('/train/history');
    await expect(deviceC.page.getByRole('list').first()).toContainText(/\d+ set/i, {
      timeout: 20_000,
    });
  });
});
