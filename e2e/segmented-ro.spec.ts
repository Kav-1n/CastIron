import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  BENCH_PROGRESSION,
  EX,
  FULL_PROFILE,
  sessions,
  settingsRow,
} from './fixtures/progress/records';
import { localDay } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expectSegmentedControlIsolatedFromColumn } from './support/segmentedRo';
import { expect, test } from './support/test';

/**
 * SEGCTRL-RO (batch 19): deterministic ResizeObserver loop regression tests for all 7 risky SegmentedControl
 * call sites identified in `docs/notes/FIX-RO-LOOP-review.md` Item 5. Each test verifies that growing the
 * control's surrounding multi-child column from inside a ResizeObserver callback raises no
 * "ResizeObserver loop completed with undelivered notifications." error on Chromium or WebKit.
 */

const PHOTO_FIXTURES = join(process.cwd(), 'e2e', 'fixtures', 'body');
const BEFORE_B64 = readFileSync(join(PHOTO_FIXTURES, 'before.jpg')).toString('base64');
const AFTER_B64 = readFileSync(join(PHOTO_FIXTURES, 'after.png')).toString('base64');

/**
 * Seeds two progress photos directly into IndexedDB so `PhotosPage` and `ComparePanel` render with real images.
 * On Linux/Windows Playwright WebKit, IndexedDB cannot persist `Blob` values (UnknownError), so we store
 * `ArrayBuffer` payloads and wrap `URL.createObjectURL` in the test page to convert them into `Blob`s on read.
 */
async function seedTwoPhotos(page: Page, browserName: string): Promise<void> {
  const needsArrayBuffer =
    browserName === 'webkit' && (process.platform === 'linux' || process.platform === 'win32');

  if (needsArrayBuffer) {
    await page.addInitScript(() => {
      const origCreate = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (obj: Blob | MediaSource): string => {
        if (obj instanceof ArrayBuffer) {
          const bytes = new Uint8Array(obj);
          const isPng =
            bytes.length >= 4 &&
            bytes[0] === 0x89 &&
            bytes[1] === 0x50 &&
            bytes[2] === 0x4e &&
            bytes[3] === 0x47;
          return origCreate(new Blob([obj], { type: isPng ? 'image/png' : 'image/jpeg' }));
        }
        return origCreate(obj);
      };
    });
  }

  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
  });

  await page.evaluate(
    async ({ b1, b2, useBuffer }) => {
      const decode = (b64: string, mime: string) => {
        const bin = atob(b64);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) arr[i] = bin.charCodeAt(i);
        return useBuffer ? arr.buffer : new Blob([arr], { type: mime });
      };
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('castiron');
        req.onerror = () => {
          reject(req.error ?? new Error('open castiron failed'));
        };
        req.onsuccess = () => {
          resolve(req.result);
        };
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('photos', 'readwrite');
        const store = tx.objectStore('photos');
        const p1 = decode(b1, 'image/jpeg');
        const p2 = decode(b2, 'image/png');
        store.put({
          id: '00000000-0000-4000-8000-000000009001',
          day: '2026-11-10',
          takenAt: Date.parse('2026-11-10T08:00:00Z'),
          pose: 'front',
          blob: p1,
          thumb: p1,
          width: 400,
          height: 533,
        });
        store.put({
          id: '00000000-0000-4000-8000-000000009002',
          day: '2026-12-01',
          takenAt: Date.parse('2026-12-01T08:00:00Z'),
          pose: 'front',
          blob: p2,
          thumb: p2,
          width: 400,
          height: 533,
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('put photos failed'));
        };
      });
    },
    { b1: BEFORE_B64, b2: AFTER_B64, useBuffer: needsArrayBuffer },
  );
}

test('ExerciseDetail: Chart metric control does not watch the growing column', async ({ page }) => {
  test.slow();
  const lifts = sessions(BENCH_PROGRESSION);
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    workouts: lifts.workouts,
    sets: lifts.sets,
  });
  await page.goto(`/progress/exercise/${EX.bench}`);
  await expect(page.getByRole('radiogroup', { name: 'Chart metric' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator('[data-ui="chart-canvas"] canvas').first()).toBeVisible({
    timeout: 20_000,
  });

  await expectSegmentedControlIsolatedFromColumn(page, 'Chart metric');
});

test('PhotosPage: Pose filter control does not watch the page column', async ({
  page,
  browserName,
}) => {
  test.slow();
  await seedTwoPhotos(page, browserName);
  await page.goto('/body/photos');
  await expect(page.getByRole('radiogroup', { name: 'Pose' })).toBeVisible({ timeout: 20_000 });

  await expectSegmentedControlIsolatedFromColumn(page, 'Pose');
});

test('ComparePanel: Compare layout control does not watch the compare section', async ({
  page,
  browserName,
}) => {
  test.slow();
  await seedTwoPhotos(page, browserName);
  await page.goto('/body/photos?compare=true');
  await expect(page.getByRole('radiogroup', { name: 'Compare layout' })).toBeVisible({
    timeout: 20_000,
  });

  await expectSegmentedControlIsolatedFromColumn(page, 'Compare layout');
});

test('FoodFields: Entry mode control does not watch the multi-field column', async ({ page }) => {
  test.slow();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
  });
  await page.goto('/food/library/foods/new');
  await expect(page.getByRole('radiogroup', { name: 'Entry mode' })).toBeVisible({
    timeout: 20_000,
  });

  await expectSegmentedControlIsolatedFromColumn(page, 'Entry mode');
});

test('DiarySettingsSection: Diary view control does not watch the settings section', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
  });
  await page.goto('/settings/diary');
  await expect(page.getByRole('radiogroup', { name: 'Diary view' })).toBeVisible({
    timeout: 20_000,
  });

  await expectSegmentedControlIsolatedFromColumn(page, 'Diary view');
});

test('TrainingSettingsSection: Effort tracking control does not watch the card column', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
  });
  await page.goto('/settings/training');
  await expect(page.getByRole('radiogroup', { name: 'Effort tracking mode' })).toBeVisible({
    timeout: 20_000,
  });

  await expectSegmentedControlIsolatedFromColumn(page, 'Effort tracking mode');
});

test('AddFoodPage (Mine): Show filter control does not watch the list column', async ({ page }) => {
  test.slow();
  const today = localDay();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
  });
  await page.goto(`/food/${today}/add?tab=mine`);
  await expect(page.getByRole('radiogroup', { name: 'Show' })).toBeVisible({ timeout: 20_000 });

  await expectSegmentedControlIsolatedFromColumn(page, 'Show');
});
