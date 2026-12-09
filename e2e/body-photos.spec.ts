import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * B7a2 [BD-3] progress photos (add, privacy of the stored file, compare, delete with Undo) and the Numbers-light part
 * of [WB-2] on Compare, at 390x844 and 1440x900. Images come from `e2e/fixtures/body/` (synthetic, CC0, see its
 * README); the over-25 MB file is built in memory. Specs open their own routes, never '/' (B7a1's first-run redirect).
 */

const VIEWPORTS = [
  { name: '390', width: 390, height: 844, gridColumns: 3 },
  { name: '1440', width: 1440, height: 900, gridColumns: 5 },
] as const;

const FIXTURES = join(process.cwd(), 'e2e', 'fixtures', 'body');
const EXIF_JPEG = join(FIXTURES, 'exif-gps.jpg');
const BEFORE_JPEG = join(FIXTURES, 'before.jpg');
const AFTER_PNG = join(FIXTURES, 'after.png');
const CORRUPT_JPEG = join(FIXTURES, 'corrupt.jpg');

const EARLY = '2026-11-10';
const LATE = '2026-12-01';

/** Flat 80 kg weigh-ins around both photo days, so Compare can show a trend weight for each. */
function weighIns() {
  return ['2026-11-08', '2026-11-09', EARLY, '2026-11-28', '2026-11-30', LATE].map((d) => ({
    id: randomUUID(),
    kind: 'weight',
    day: d,
    loggedAt: Date.parse(`${d}T07:00:00`),
    measure: { value: 80, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  }));
}

function settingsRow(numbersLight: boolean) {
  return {
    id: SINGLETON_IDS.settings,
    ...structuredClone(SETTINGS_DEFAULTS),
    wellbeing: { numbersLight },
  };
}

interface StoredPhoto {
  readonly day: string;
  readonly pose: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly isJpeg: boolean;
  /** An APP1 (0xFFE1, EXIF or XMP) segment before the image data. */
  readonly hasApp1: boolean;
  readonly thumbBytes: number;
}

/** Reads the `photos` store with raw IndexedDB and inspects each stored JPEG's marker segments. */
async function readPhotos(page: Page): Promise<StoredPhoto[]> {
  return page.evaluate(
    () =>
      new Promise<StoredPhoto[]>((resolve, reject) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          reject(new Error(open.error?.message ?? 'open failed'));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction('photos', 'readonly').objectStore('photos').getAll();
          request.onerror = () => {
            db.close();
            reject(new Error(request.error?.message ?? 'getAll failed'));
          };
          request.onsuccess = () => {
            db.close();
            const rows = request.result as {
              day: string;
              pose: string;
              width: number;
              height: number;
              blob: Blob;
              thumb: Blob;
            }[];
            void Promise.all(
              rows.map(async (row) => {
                const data = new Uint8Array(await row.blob.arrayBuffer());
                const isJpeg = data[0] === 0xff && data[1] === 0xd8;
                let hasApp1 = false;
                let at = 2;
                while (isJpeg && at + 4 <= data.length) {
                  if (data[at] !== 0xff) break;
                  const marker = data[at + 1] as number;
                  if (marker === 0xe1) hasApp1 = true;
                  if (marker === 0xda) break; // start of scan: only image data follows
                  at += 2 + (((data[at + 2] as number) << 8) | (data[at + 3] as number));
                }
                return {
                  day: row.day,
                  pose: row.pose,
                  width: row.width,
                  height: row.height,
                  bytes: data.length,
                  isJpeg,
                  hasApp1,
                  thumbBytes: row.thumb.size,
                };
              }),
            ).then(resolve, reject);
          };
        };
      }),
  );
}

function toasts(page: Page): Locator {
  return page.getByRole('region', { name: 'Notifications' });
}

async function openAddSheet(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Add photo' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add photo' });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks a file in the Add photo sheet for the given day (the sheet saves as soon as a file is chosen). */
async function addPhoto(
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
  dayText: string,
) {
  const dialog = await openAddSheet(page);
  await dialog.getByLabel('Date').fill(dayText);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  return dialog;
}

// Playwright's WebKit on Windows and Linux cannot persist a Blob in IndexedDB (a probe in the page aborts with
// UnknownError "Error preparing Blob/File data to be stored in object store"; ArrayBuffers work). Photos are stored as
// Blobs, so the specs that save one are skipped in WebKit on those platforms (macOS WebKit is unchecked and still
// runs them); the empty, corrupt and oversize paths still run in WebKit everywhere.
const NO_WEBKIT_BLOB_STORAGE: readonly string[] = ['win32', 'linux'];

function skipWithoutBlobStorage(browserName: string) {
  test.skip(
    browserName === 'webkit' && NO_WEBKIT_BLOB_STORAGE.includes(process.platform),
    'Playwright WebKit on Windows and Linux cannot store Blobs in IndexedDB (UnknownError); covered in Chromium and on the real-iPhone checklist',
  );
}

/** Waits until the sheet's enter animation is over: the dialog and every ancestor are fully opaque. */
async function sheetOpaque(dialog: Locator) {
  await expect
    .poll(() =>
      dialog.evaluate((el) => {
        let alpha = 1;
        for (let node: Element | null = el; node; node = node.parentElement) {
          alpha *= Number(getComputedStyle(node).opacity);
        }
        return alpha;
      }),
    )
    .toBe(1);
}

async function shoot(page: Page, name: string, width: number) {
  // WebKit's screenshot injects an inline style that the app's strict CSP blocks, and the console guard reports it.
  // The images are review evidence only, so they are taken in Chromium.
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  await page.screenshot({ path: `.shots/B7a2/${name}-${String(width)}.png`, fullPage: false });
}

for (const vp of VIEWPORTS) {
  test.describe(`progress photos at ${vp.name}`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize({ width: vp.width, height: vp.height });
    });

    test(`[BD-3] shows the privacy callout and an empty state; the file input has no capture (${vp.name})`, async ({
      page,
    }) => {
      await page.goto('/body/photos');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress photos' })).toBeVisible();
      await expect(page.getByText(/stay on this device and are never synced/)).toBeVisible();
      await expect(page.getByText('No progress photos yet')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Compare' })).toBeDisabled();
      await shoot(page, 'body-photos-empty', vp.width);
      await expectNoAxeViolations(page);

      const dialog = await openAddSheet(page);
      const input = dialog.locator('input[type="file"]');
      await expect(input).toHaveAttribute('accept', 'image/*');
      await expect(input).not.toHaveAttribute('capture', /.*/);
      await sheetOpaque(dialog);
      await shoot(page, 'body-photos-add-sheet', vp.width);
      // React Aria marks #root inert while the sheet is open, so the page's own landmark and heading are hidden.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
    });

    test(`[BD-3] stores a downscaled JPEG with no EXIF or GPS, and labels the thumbnail (${vp.name})`, async ({
      page,
      browserName,
    }) => {
      skipWithoutBlobStorage(browserName);
      await page.goto('/body/photos');
      const dialog = await addPhoto(page, EXIF_JPEG, EARLY);
      await expect(dialog).toBeHidden();
      await expect(toasts(page)).toContainText('Photo saved');

      const thumb = page.getByRole('button', { name: 'Front photo, November 10, 2026' });
      await expect(thumb).toBeVisible();
      await expect(thumb).toHaveAccessibleName('Front photo, November 10, 2026');

      const stored = await readPhotos(page);
      expect(stored).toHaveLength(1);
      const photo = stored[0] as StoredPhoto;
      expect(photo.day).toBe(EARLY);
      expect(photo.isJpeg).toBe(true);
      expect(photo.hasApp1).toBe(false);
      expect(Math.max(photo.width, photo.height)).toBe(2048);
      expect(photo.thumbBytes).toBeGreaterThan(0);
      // The fixture does carry an APP1 segment, so the check above is meaningful.
      const original = await import('node:fs').then((fs) => fs.readFileSync(EXIF_JPEG));
      expect(original.includes(Buffer.from([0xff, 0xe1]))).toBe(true);

      const columns = await page
        .getByTestId('photo-grid')
        .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(vp.gridColumns);
      await shoot(page, 'body-photos-grid', vp.width);
      await expectNoAxeViolations(page);
    });

    test(`[BD-3] the pose filter lives in the URL and survives a reload (${vp.name})`, async ({
      page,
    }) => {
      await page.goto('/body/photos?pose=side');
      const pose = page.getByRole('radiogroup', { name: 'Pose' });
      await expect(pose.getByRole('radio', { name: 'Side' })).toBeChecked();
      // Let the app's background fetches finish: WebKit reports one aborted by a navigation as a page error.
      await page.waitForLoadState('networkidle');
      await page.reload();
      await expect(pose.getByRole('radio', { name: 'Side' })).toBeChecked();

      await pose.getByRole('radio', { name: 'Back' }).click({ force: true });
      await expect
        .poll(() => new URL(page.url()).pathname + new URL(page.url()).search)
        .toBe('/body/photos?pose=back');

      // An unknown value is dropped.
      await page.waitForLoadState('networkidle');
      await page.goto('/body/photos?pose=sideways');
      await expect(pose.getByRole('radio', { name: 'All' })).toBeChecked();
    });

    test(`[BD-3] a corrupt file and a file over 25 MB are refused and nothing is written (${vp.name})`, async ({
      page,
    }) => {
      await page.goto('/body/photos');
      const dialog = await addPhoto(page, CORRUPT_JPEG, EARLY);
      await expect(dialog.getByText("This image couldn't be read.")).toBeVisible();
      await shoot(page, 'body-photos-unreadable', vp.width);
      expect(await readPhotos(page)).toHaveLength(0);

      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'huge.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.alloc(26 * 1024 * 1024, 0x41),
      });
      await expect(dialog.getByText("This image couldn't be read.")).toBeVisible();
      expect(await readPhotos(page)).toHaveLength(0);
      await expect(page.getByText('No progress photos yet')).toBeVisible();
    });

    test(`[BD-3] compares two photos with dates and the trend weight, side by side and as a slider (${vp.name})`, async ({
      page,
      browserName,
    }) => {
      skipWithoutBlobStorage(browserName);
      await seedRecords(page, { bodyMetrics: weighIns() });
      await page.goto('/body/photos');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress photos' })).toBeVisible();
      await expect(
        (await addPhoto(page, BEFORE_JPEG, EARLY)).and(page.getByRole('dialog')),
      ).toBeHidden();
      await expect(
        page.getByRole('button', { name: 'Front photo, November 10, 2026' }),
      ).toBeVisible();
      await addPhoto(page, AFTER_PNG, LATE);
      await expect(
        page.getByRole('button', { name: 'Front photo, December 1, 2026' }),
      ).toBeVisible();

      await page.getByRole('button', { name: 'Compare' }).click();
      const compare = page.getByRole('region', { name: 'Compare photos' });
      await expect(compare).toBeVisible();
      await expect(compare.locator('figcaption').first()).toContainText('November 10, 2026');
      await expect(compare.locator('figcaption').first()).toContainText(/80(\.0)? kg/);
      await expect(compare.locator('figcaption').nth(1)).toContainText('December 1, 2026');
      await expect(compare.locator('figcaption').nth(1)).toContainText(/80(\.0)? kg/);
      await shoot(page, 'body-photos-compare', vp.width);
      await expectNoAxeViolations(page);

      await compare.getByRole('radio', { name: 'Slider' }).click({ force: true });
      await expect(compare.getByRole('slider', { name: /Reveal the right photo/ })).toBeVisible();
      await shoot(page, 'body-photos-compare-slider', vp.width);
      await expectNoAxeViolations(page);
    });

    test(`[WB-2] Compare omits the trend weight in Numbers-light (${vp.name})`, async ({
      page,
      browserName,
    }) => {
      skipWithoutBlobStorage(browserName);
      await seedRecords(page, { bodyMetrics: weighIns(), settings: [settingsRow(true)] });
      await page.goto('/body/photos');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress photos' })).toBeVisible();
      await addPhoto(page, BEFORE_JPEG, EARLY);
      await expect(
        page.getByRole('button', { name: 'Front photo, November 10, 2026' }),
      ).toBeVisible();
      await addPhoto(page, AFTER_PNG, LATE);
      await expect(
        page.getByRole('button', { name: 'Front photo, December 1, 2026' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Compare' }).click();
      const compare = page.getByRole('region', { name: 'Compare photos' });
      await expect(compare.locator('figcaption').first()).toContainText('November 10, 2026');
      await expect(compare).not.toContainText(/\d\s?(kg|lb)/);
      await shoot(page, 'body-photos-compare-numbers-light', vp.width);
    });

    test(`[BD-3] deletes after a confirmation and Undo restores the photo (${vp.name})`, async ({
      page,
      browserName,
    }) => {
      skipWithoutBlobStorage(browserName);
      await page.goto('/body/photos');
      await addPhoto(page, BEFORE_JPEG, EARLY);
      const thumb = page.getByRole('button', { name: 'Front photo, November 10, 2026' });
      await expect(thumb).toBeVisible();
      const before = await readPhotos(page);

      // Cancel keeps it.
      await thumb.click();
      await page.getByRole('button', { name: 'Delete photo' }).click();
      const confirm = page.getByRole('alertdialog', { name: 'Delete this photo?' });
      await expect(confirm).toBeVisible();
      await shoot(page, 'body-photos-delete-confirm', vp.width);
      await confirm.getByRole('button', { name: 'Cancel' }).click();
      await expect(confirm).toBeHidden();
      expect(await readPhotos(page)).toHaveLength(1);

      // Delete, then Undo.
      await page.getByRole('button', { name: 'Delete photo' }).click();
      await page
        .getByRole('alertdialog', { name: 'Delete this photo?' })
        .getByRole('button', { name: 'Delete' })
        .click();
      await expect(toasts(page)).toContainText('Photo deleted');
      await expect(thumb).toHaveCount(0);
      expect(await readPhotos(page)).toHaveLength(0);
      await toasts(page).getByRole('button', { name: 'Undo' }).click();
      await expect(thumb).toBeVisible();
      const after = await readPhotos(page);
      expect(after).toHaveLength(1);
      expect(after[0]?.bytes).toBe(before[0]?.bytes);
    });
  });
}

test('[BD-3] (Q3-4-16) Progress photos uses PageHeader without truncating the title at 320 px with 200% text', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '200%-text reflow guard runs on desktop-chromium');
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/body/photos', { waitUntil: 'networkidle' });
  const heading = page.getByRole('heading', { level: 1, name: 'Progress photos' });
  await expect(heading).toBeVisible();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const fits = await heading.evaluate((node) => ({
    clipped: node.scrollWidth > node.clientWidth + 1,
    ellipsis: getComputedStyle(node).textOverflow === 'ellipsis',
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  expect(fits).toEqual({ clipped: false, ellipsis: false, overflowX: false });
});
