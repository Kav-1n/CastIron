import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { writeEan13Y4m } from './fixtures/nutrition/ean13-y4m';
import { installOffStubs, scanShot } from './fixtures/nutrition/off';
import { localDay } from './fixtures/nutrition/records';
import { expect, test } from './support/test';

/**
 * B5b-1: the scanner reading a real (fake) camera, Chromium only. Chromium's fake capture device plays a generated
 * `.y4m` video of one EAN-13 barcode in a loop as the camera, so this test drives getUserMedia, the video element,
 * the frame grab, the barcode worker (zxing-wasm) and the lookup end to end with no hardware.
 *
 * WebKit has no such switch, so the camera path on iPhone Safari is a real-device check (docs/qa).
 *
 * The video is generated here, before the browser launches, into the OS temp directory (about 1.4 MB, never
 * committed): the launch flags below point Chromium at it, and a missing file is simply written again on the next run.
 */

test.skip(
  ({ browserName }) => browserName !== 'chromium',
  'The fake capture device is a Chromium flag; WebKit has none.',
);

/** EAN-13 of UPC-A 011110109569 (Kroger "Cookies N' Cream Deluxe Ice Cream", bundled USDA UPC shard 956). */
const FEED_GTIN = '0011110109569';
const FEED_FILE = join(tmpdir(), 'castiron-b5b1-fake-camera', 'ean13.y4m');
await writeEan13Y4m(FEED_GTIN, FEED_FILE);

test.use({
  serviceWorkers: 'block',
  permissions: ['camera'],
  launchOptions: {
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-video-capture=${FEED_FILE}`,
    ],
  },
});

const today = localDay();

declare global {
  interface Window {
    __cameraStreams?: MediaStream[];
  }
}

/** Records every stream the page opens, so the test can look at the tracks afterwards. */
async function recordStreams(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    if (!devices) return;
    const original = devices.getUserMedia.bind(devices);
    window.__cameraStreams = [];
    devices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      window.__cameraStreams?.push(stream);
      return stream;
    };
  });
}

function trackStates(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    (window.__cameraStreams ?? []).flatMap((stream) =>
      stream.getTracks().map((track) => track.readyState),
    ),
  );
}

test.describe('Barcode scanner (fake camera)', () => {
  test.beforeEach(() => {
    test.setTimeout(120_000);
  });

  test('[FD-3] the camera reads the barcode, finds the food in the USDA shard and stops the camera', async ({
    page,
    context,
  }, info) => {
    const off = await installOffStubs(context);
    await recordStreams(page);
    await page.goto(`/food/${today}/scan`);
    const scanner = page.getByTestId('scan-page');
    await expect(scanner).toBeVisible({ timeout: 20_000 });

    // The preview is live (the fake device produced a stream) and the scanner reads the barcode on its own.
    const result = page.getByTestId('scan-result');
    await expect(
      result.getByRole('heading', { name: /Cookies N' Cream Deluxe Ice Cream/ }),
    ).toBeVisible({
      timeout: 60_000,
    });
    // Desktop viewport: the scanner is a modal dialog, and React Aria marks the rest of the page (its <main> and
    // <h1>) `aria-hidden`, so these two page-level rules report false positives. Every other rule still runs.
    await expectAxeClean(page, { disableRules: ['landmark-one-main', 'page-has-heading-one'] });
    await scanShot(page, info, 'camera-result');

    // A hit ends the camera: every track is stopped while the picker is open.
    await expect.poll(() => trackStates(page)).toEqual(expect.arrayContaining(['ended']));
    expect((await trackStates(page)).every((state) => state === 'ended')).toBe(true);

    await result.getByRole('button', { name: /^Add to / }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });
});
