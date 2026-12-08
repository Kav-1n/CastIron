import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Download, Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import {
  expect,
  expectNoAxeViolations,
  test,
  unexpectedErrors,
  watchConsoleErrors,
} from './support/test';

test.use({ serviceWorkers: 'block' });

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

const STRONG_CSV_FIXTURE = join(process.cwd(), 'e2e', 'fixtures', 'data', 'strong.csv');
const BEFORE_JPEG_FIXTURE = join(process.cwd(), 'e2e', 'fixtures', 'body', 'before.jpg');

async function readDownloadBuffer(download: Download): Promise<Buffer> {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

async function shoot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync('.shots/B8', { recursive: true });
  await page.screenshot({ path: `.shots/B8/${name}.png`, fullPage: false });
}

async function countWorkoutsInDb(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          reject(new Error(String(req.error)));
        };
        req.onsuccess = () => {
          const db = req.result;
          const getAll = db.transaction('workouts', 'readonly').objectStore('workouts').getAll();
          getAll.onsuccess = () => {
            db.close();
            const live = (getAll.result as { deleted?: boolean }[]).filter((r) => !r.deleted);
            resolve(live.length);
          };
          getAll.onerror = () => {
            db.close();
            reject(new Error(String(getAll.error)));
          };
        };
      }),
  );
}

test.describe('data export, JSON backup import, and workout CSV import (DP-1, DP-2, DP-3)', () => {
  test('[DP-1] [DP-2] exports JSON, CSVs, and Photos ZIP with exact filenames, imports JSON into a fresh context, reports Nothing new on re-import, and passes axe', async ({
    page,
    browser,
    browserName,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    await seedRecords(page, {
      ...RETURNING_SETTINGS,
      waterLogs: [
        {
          id: '00000000-0000-4000-8000-000000000701',
          day: '2026-12-06',
          loggedAt: Date.parse('2026-12-06T09:00:00Z'),
          amount: { value: 500, unit: 'ml' },
        },
      ],
      bodyMetrics: [
        {
          id: '00000000-0000-4000-8000-000000000702',
          kind: 'weight',
          day: '2026-12-06',
          loggedAt: Date.parse('2026-12-06T08:00:00Z'),
          measure: { value: 80.5, unit: 'kg' },
          note: '',
          excludeFromTrend: false,
        },
      ],
    });

    await page.goto('/data');
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();
    // Direct reload on /data continues serving the SPA shell (msg_62d233870749)
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();
    await expect(
      page.getByText(
        'Exports are unencrypted files so you can read and move them anywhere — store them somewhere safe.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'No photos stored' })).toBeDisabled();
    await expectNoAxeViolations(page);
    await shoot(page, 'data-1440');

    // Also verify 390x844 mobile layout passes axe
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoAxeViolations(page);
    await shoot(page, 'data-390');
    await page.setViewportSize({ width: 1440, height: 900 });

    if (browserName === 'chromium') {
      // Add 1 progress photo through /body/photos UI (Playwright Linux WebKit cannot store Blobs in IndexedDB)
      await page.goto('/body/photos');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress photos' })).toBeVisible();
      await page.getByRole('button', { name: 'Add photo' }).first().click();
      const addDialog = page.getByRole('dialog', { name: 'Add photo' });
      await expect(addDialog).toBeVisible();
      await addDialog.locator('input[type="file"]').setInputFiles(BEFORE_JPEG_FIXTURE);
      await expect(addDialog).toBeHidden({ timeout: 30_000 });

      await page.goto('/data');
      await expect(page.getByRole('button', { name: 'Export photos (1)' })).toBeEnabled();

      const jsonDlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export JSON' }).click();
      const jsonDl = await jsonDlPromise;
      expect(jsonDl.suggestedFilename()).toMatch(/^castiron-export-\d{4}-\d{2}-\d{2}\.json$/);
      const jsonBytes = await readDownloadBuffer(jsonDl);

      const setsDlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Workouts & sets (.csv)' }).click();
      expect((await setsDlPromise).suggestedFilename()).toBe('sets.csv');

      const diaryDlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Food diary (.csv)' }).click();
      expect((await diaryDlPromise).suggestedFilename()).toBe('diary.csv');

      const bodyDlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Body metrics (.csv)' }).click();
      expect((await bodyDlPromise).suggestedFilename()).toBe('body.csv');

      const zipDlPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export photos (1)' }).click();
      expect((await zipDlPromise).suggestedFilename()).toMatch(
        /^castiron-photos-\d{4}-\d{2}-\d{2}\.zip$/,
      );

      // DP-2: Import the exported JSON backup into a brand-new context, then re-import -> "Nothing new to import"
      const baseURL = testInfo.project.use.baseURL;
      const freshCtx = await browser.newContext({
        ...(baseURL ? { baseURL } : {}),
        viewport: { width: 1440, height: 900 },
        serviceWorkers: 'block',
      });
      const watchFresh = watchConsoleErrors(freshCtx);
      try {
        const freshPage = await freshCtx.newPage();
        await freshPage.goto('/data');
        await expect(
          freshPage.getByRole('heading', { level: 1, name: /Export & Import/i }),
        ).toBeVisible();

        const filePayload = {
          name: jsonDl.suggestedFilename(),
          mimeType: 'application/json',
          buffer: jsonBytes,
        };

        await freshPage.getByLabel('Choose Castiron JSON backup file').setInputFiles(filePayload);
        await expect(freshPage.getByText(/Found /i)).toBeVisible();
        await freshPage.getByRole('button', { name: 'Merge into my data' }).click();
        await expect(freshPage.getByText(/Imported \d+ records?/i)).toBeVisible();

        // Second import of identical file reports "Nothing new to import"
        await freshPage.getByLabel('Choose Castiron JSON backup file').setInputFiles(filePayload);
        await freshPage.getByRole('button', { name: 'Merge into my data' }).click();
        await expect(freshPage.getByText('Nothing new to import')).toBeVisible();
      } finally {
        await freshCtx.close();
      }
      expect(watchFresh.csp).toEqual([]);
      expect(unexpectedErrors(watchFresh.errors, [])).toEqual([]);
    } else {
      // WebKit: click JSON and CSV exports and verify status messages cleanly
      await page.getByRole('button', { name: 'Export JSON' }).click();
      await expect(
        page.getByText(/^Saved castiron-export-\d{4}-\d{2}-\d{2}\.json\.$/),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Body metrics (.csv)' }).click();
      await expect(page.getByText(/^Saved body\.csv/)).toBeVisible();
    }
  });

  test('[DP-3] imports Strong CSV fixture with one auto-matched and one unmatched exercise, resolves via custom exercise, and Undo removes all imported records', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, RETURNING_SETTINGS);

    await page.goto('/data');
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();
    // Direct reload on /data continues serving the SPA shell (msg_62d233870749)
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible();

    // Wait for boot catalog load so Barbell Bench Press auto-matches against the 142 catalog exercises
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              new Promise<boolean>((resolve) => {
                const req = indexedDB.open('castiron');
                req.onerror = () => {
                  resolve(false);
                };
                req.onsuccess = () => {
                  const db = req.result;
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
                };
              }),
          ),
        { timeout: 30_000 },
      )
      .toBe(true);

    await page
      .getByLabel('Choose Strong or Hevy workout CSV file')
      .setInputFiles(STRONG_CSV_FIXTURE);

    // Barbell Bench Press auto-matched; Viking Landmine Press requires resolution
    await expect(page.getByText(/Strong CSV · strong\.csv/i)).toBeVisible();
    await expect(page.getByText('Auto-matched (1)')).toBeVisible();
    await expect(page.getByText('Review unmatched exercises (1)')).toBeVisible();
    await expect(page.getByText('Viking Landmine Press', { exact: true })).toBeVisible();

    const importBtn = page.getByRole('button', { name: 'Import 1 workout' });
    await expect(importBtn).toBeDisabled();

    await page.getByRole('button', { name: 'Create custom exercise' }).click();
    await expect(importBtn).toBeEnabled();
    await importBtn.click();

    await expect(page.getByText('Imported 1 workout (5 sets)')).toBeVisible();
    expect(await countWorkoutsInDb(page)).toBe(1);

    // Undo toast removes the imported workout, sets, and custom exercise in one batch
    await page
      .getByRole('region', { name: 'Notifications' })
      .getByRole('button', { name: 'Undo' })
      .click();
    await expect.poll(() => countWorkoutsInDb(page)).toBe(0);
  });
});
