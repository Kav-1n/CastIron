import { statSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { createAccountViaUi, uniqueCredentials, waitForSyncStatus } from '../support/accounts';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import { browserUtcDay, returningSettings, seedJourney, shiftDay } from '../support/records';
import { finishWorkout } from '../support/finish';

/**
 * Journey 7: Progress & Body (`BD-1`, `BD-2`, `BD-3`, `PR-3`, `PR-5`, `PR-6`, `DP-1`, `AC-3`).
 * Weigh-ins and waist measurements drive Body & Progress trends with accessible text summaries and data tables;
 * workouts drive weekly volume; progress photos never upload or sync (zero upload requests, bounded non-GET
 * payloads, and omitted from synced JSON backup) and appear in the separate photo ZIP export (Chromium only
 * for Blob storage per KNOWN_ISSUES K30).
 */
// Keep real browser clock here because BD-3 signs up and syncs against the live Node server (ADR-0007 HLC/auth clocks); pin UTC timezone cleanly.
test.use({ serviceWorkers: 'block', timezoneId: 'UTC' });

const BEFORE_JPEG = join(process.cwd(), 'e2e', 'fixtures', 'body', 'before.jpg');
const BEFORE_JPEG_BYTES = statSync(BEFORE_JPEG).size;

test('[BD-1] [BD-2] [BD-3] [PR-3] [PR-5] [PR-6] [DP-1] [AC-3] weigh-ins, measurements, volume, and device-only photos', async ({
  page,
  browserName,
}, testInfo) => {
  // Multi-step body metrics, workout volume, photo upload, E2EE sync, and ZIP/JSON export needs slow timeout.
  test.slow();
  const today = await browserUtcDay(page);
  const prevDay = shiftDay(today, -3);

  await seedJourney(page, {
    settings: [
      returningSettings({
        profile: {
          equationSex: 'male',
          birthYearMonth: '1993-01',
          heightCm: 180,
          activityPal: 1.55,
          lifeStage: 'none',
        },
      }),
    ],
  });

  await test.step('BD-1 & BD-2: log weigh-ins and waist measurement on /body', async () => {
    await page.goto('/body?sheet=weight');
    const weightDlg = page.getByRole('dialog', { name: 'Log weigh-in' });
    await expect(weightDlg).toBeVisible({ timeout: 15_000 });
    await weightDlg.getByRole('textbox', { name: /^Weight/ }).fill('82.4');
    await weightDlg.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(weightDlg).toBeHidden();
    await expect(page.getByText(/82\.4 kg/).first()).toBeVisible();

    await page.goto('/body?sheet=measure');
    const measureDlg = page.getByRole('dialog', { name: /Log measurement/i });
    await expect(measureDlg).toBeVisible();
    await measureDlg.getByRole('button', { name: /Measurement/ }).click();
    await page.getByRole('option', { name: 'Waist' }).click();
    await measureDlg.getByRole('textbox', { name: /^Waist/ }).fill('84.5');
    await measureDlg.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(measureDlg).toBeHidden();
    await expect(page.getByText(/84\.5 cm/).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  await test.step('PR-5 & PR-6: Progress overview renders body trend with text summary and keyboard data table', async () => {
    await page.goto('/progress');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
      timeout: 20_000,
    });
    const bodyCard = page.getByTestId('overview-body');
    await expect(bodyCard).toContainText('Trend', { timeout: 20_000 });
    await bodyCard.getByRole('button', { name: /show data table/i }).click();
    await expect(bodyCard.getByRole('grid', { name: /Weight trend data table/i })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  await test.step('PR-3: logging a workout drives weekly volume on Progress', async () => {
    await page.goto('/train');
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
    if (await skip.isVisible()) await skip.click();
    await finishWorkout(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
      timeout: 20_000,
    });

    await page.goto('/progress/volume');
    const table = page.getByRole('grid', { name: 'Hard sets and freshness by muscle' });
    await expect(table).toBeVisible({ timeout: 20_000 });
    await expect(
      table
        .getByRole('row')
        .filter({ has: page.getByRole('rowheader', { name: 'Chest', exact: true }) }),
    ).toContainText('1 set');
    await expectNoAxeViolations(page);
  });

  await test.step('BD-3, AC-3 & DP-1: progress photo never uploads/syncs and exports in the photo ZIP', async () => {
    if (browserName !== 'chromium') {
      // Playwright WebKit on Linux cannot store Blobs in IndexedDB (KNOWN_ISSUES K30); empty state still runs.
      await page.goto('/body/photos');
      await expect(page.getByText(/stay on this device and are never synced/)).toBeVisible();
      return;
    }

    await page.goto('/body/photos');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress photos' })).toBeVisible();
    await page.getByRole('button', { name: 'Add photo' }).first().click();
    const addDialog = page.getByRole('dialog', { name: 'Add photo' });
    await addDialog.getByLabel('Date').fill(prevDay);
    await addDialog.locator('input[type="file"]').setInputFiles(BEFORE_JPEG);
    await expect(addDialog).toBeHidden({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /Front photo/ })).toBeVisible();

    // Sign up & sync: inspect every non-GET request while signed in so photos never upload or enter push payloads
    interface NonGetCapture {
      readonly method: string;
      readonly pathname: string;
      readonly contentType: string;
      readonly bodyBytes: number;
    }
    const nonGetRequests: NonGetCapture[] = [];
    const onNonGetRequest = (req: import('@playwright/test').Request) => {
      if (req.method() === 'GET') return;
      const pathname = new URL(req.url()).pathname;
      const contentType = (req.headers()['content-type'] ?? '').toLowerCase();
      nonGetRequests.push({
        method: req.method(),
        pathname,
        contentType,
        bodyBytes: req.postDataBuffer()?.byteLength ?? 0,
      });
    };
    page.on('request', onNonGetRequest);

    const pushBodies: string[] = [];
    await page.route('**/api/sync/push', async (route) => {
      pushBodies.push(route.request().postData() ?? '');
      await route.continue();
    });

    const creds = uniqueCredentials(testInfo, { prefix: 'photo' });
    await createAccountViaUi(page, creds, { testInfo, ipSlot: 0 });
    await waitForSyncStatus(page, /^Sync status: Synced/, 30_000);
    page.off('request', onNonGetRequest);

    expect(pushBodies.length).toBeGreaterThan(0);
    expect(nonGetRequests.length).toBeGreaterThan(0);
    for (const req of nonGetRequests) {
      expect(req.pathname).not.toMatch(/upload|photo|media|image/i);
      expect(req.contentType).not.toMatch(/image\/|multipart\/form-data/i);
      expect(
        req.bodyBytes,
        `${req.method} ${req.pathname} (${req.bodyBytes} B) must stay below photo size (${BEFORE_JPEG_BYTES} B)`,
      ).toBeLessThan(BEFORE_JPEG_BYTES);
    }

    // Export photos ZIP offline/locally (DP-1) and verify the archive contains photos.json + JPEG bytes
    await page.goto('/data');
    const zipPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export photos (1)' }).click();
    const zipDl = await zipPromise;
    expect(zipDl.suggestedFilename()).toMatch(/^castiron-photos-\d{4}-\d{2}-\d{2}\.zip$/);
    const zipStream = await zipDl.createReadStream();
    const zipChunks: Buffer[] = [];
    for await (const c of zipStream)
      zipChunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
    const unzipped = unzipSync(new Uint8Array(Buffer.concat(zipChunks)));
    const zipEntries = Object.keys(unzipped);
    expect(zipEntries).toContain('photos.json');
    const jpegEntry = zipEntries.find((name) => /\.(?:jpe?g)$/i.test(name));
    if (!jpegEntry) throw new Error('Expected a JPEG photo entry in castiron-photos ZIP');
    expect(unzipped[jpegEntry]?.byteLength ?? 0).toBeGreaterThan(1000);

    // Export JSON and verify photos are not part of the synced JSON tables
    const jsonPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    const jsonDl = await jsonPromise;
    const stream = await jsonDl.createReadStream();
    const chunks: Buffer[] = [];
    for await (const c of stream)
      chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
      tables: Record<string, unknown[]>;
    };
    expect(parsed.tables['photos']).toBeUndefined();
  });
});
