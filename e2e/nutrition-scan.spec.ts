import type { BrowserContext, Page } from '@playwright/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import {
  OFF_CHECK_LABEL_CODE,
  OFF_FOUND_BRAND,
  OFF_FOUND_CODE,
  OFF_FOUND_NAME,
  OFF_NOT_FOUND_CODE,
  installOffStubs,
  offSettings,
  scanShot,
  type OffStub,
  type ProductAnswer,
} from './fixtures/nutrition/off';
import { localDay } from './fixtures/nutrition/records';
import { toast } from './fixtures/nutrition/toast';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * B5b-1: the barcode scanner on every project, driven through the keyboard path (the manual barcode field): no
 * camera exists in these browsers, so the scanner opens with the field focused. The camera itself is
 * `nutrition-scan-camera.spec.ts`.
 *
 * Every Open Food Facts request is stubbed (`installOffStubs`) and each test asserts none went unstubbed; nothing
 * reaches the live API. The USDA shard answers come from the real bundled `/data/upc/` files.
 */

// page.route can't see requests a service worker makes; keep the worker out so every request is routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();

/**
 * Axe options for a view with a modal dialog open. React Aria's modal marks the rest of the page `aria-hidden`
 * (the page's `<main>` and `<h1>` with it), so these two page-level rules report false positives; every other rule
 * still runs. Views with no modal open are checked with no exceptions (`expectScannerAxeClean`).
 */
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

/** The scanner is a dialog from 1024px up (`DESKTOP_QUERY`) and a full page below it. */
async function expectScannerAxeClean(page: Page): Promise<void> {
  const width = page.viewportSize()?.width ?? 0;
  await expectAxeClean(page, width < 1024 ? undefined : MODAL_AXE);
}

// Every test below stubs Open Food Facts through `stubOff`, and each is checked afterwards for a request nothing
// stubbed (a failed assertion earlier in a test can't skip this check).
let stubs: OffStub | undefined;
async function stubOff(
  context: BrowserContext,
  initial: Readonly<Record<string, ProductAnswer>> = {},
): Promise<OffStub> {
  stubs = await installOffStubs(context, initial);
  return stubs;
}
test.afterEach(() => {
  const unstubbed = stubs?.unstubbed ?? [];
  stubs = undefined;
  expect(unstubbed).toEqual([]);
});

/** UPC-A 011110109569: Kroger "Cookies N' Cream Deluxe Ice Cream" in the bundled USDA UPC shard 956. */
const SHARD_UPC_A = '011110109569';
const SHARD_NAME = /Cookies N' Cream Deluxe Ice Cream/;

const scanner = (page: Page) => page.getByTestId('scan-page');

async function openScanner(page: Page, search = ''): Promise<void> {
  await page.goto(`/food/${today}/scan${search}`);
  await expect(scanner(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('textbox', { name: 'Barcode number' })).toBeVisible();
}

async function lookUp(page: Page, digits: string): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Barcode number' });
  await field.fill(digits);
  await field.press('Enter');
}

test.describe('Barcode scanner (manual entry)', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('[FD-3] a USDA shard hit opens the serving picker and logs, with no Open Food Facts request', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context);
    await openScanner(page);
    await expect(page.getByRole('heading', { name: 'Scan barcode' })).toBeVisible();
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'scanner');

    await lookUp(page, SHARD_UPC_A);
    const result = page.getByTestId('scan-result');
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result.getByRole('heading', { name: SHARD_NAME })).toBeVisible();
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'result');

    await result.getByRole('button', { name: /^Add to / }).click();
    await expect(toast(page, /^Added Cookies N' Cream Deluxe Ice Cream/)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(page.getByRole('button', { name: /^Edit Cookies N' Cream/ })).toBeVisible();

    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] a shard miss asks before any Open Food Facts request, and "Create custom food" carries the barcode', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context);
    await openScanner(page);
    await lookUp(page, OFF_NOT_FOUND_CODE);

    const consent = page.getByTestId('off-consent');
    await expect(consent).toBeVisible({ timeout: 20_000 });
    await expect(consent).toContainText('openfoodfacts.org');
    expect(off.all()).toBe(0);
    await expectAxeClean(page, MODAL_AXE); // the consent dialog is a modal on every size
    await scanShot(page, info, 'consent');

    await consent.getByRole('button', { name: 'Create custom food' }).click();
    await expect(page).toHaveURL(/\/food\/library\/foods\/new\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('barcode')).toBe(`0${OFF_NOT_FOUND_CODE}`);
    expect(url.searchParams.get('returnTo')).toBe(`/food/${today}`);
    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] "Look up once" sends one plain request, shows the food with its licence line, and a repeat works offline', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context, { [OFF_FOUND_CODE]: 'found' });
    await openScanner(page);
    await lookUp(page, OFF_FOUND_CODE);
    await page.getByTestId('off-consent').getByRole('button', { name: 'Look up once' }).click();

    const result = page.getByTestId('scan-result');
    await expect(result.getByRole('heading', { name: OFF_FOUND_NAME })).toBeVisible({
      timeout: 20_000,
    });
    await expect(result).toContainText(OFF_FOUND_BRAND);
    await expect(result).toContainText('Open Database License (ODbL)');
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'off-result');

    // One GET, no credentials and no referrer; only the fields it needs.
    expect(off.products).toHaveLength(1);
    const [request] = off.products;
    const sent = new URL(request?.url ?? '');
    expect(sent.hostname).toBe('world.openfoodfacts.org');
    expect(sent.searchParams.get('fields')).toContain('nutriments');
    expect(request?.headers['cookie']).toBeUndefined();
    expect(request?.headers['referer']).toBeUndefined();

    // Cancel, go offline, and look the same code up again: the cached copy answers with no request.
    await result.getByRole('button', { name: 'Cancel' }).click();
    await context.setOffline(true);
    await lookUp(page, OFF_FOUND_CODE);
    await expect(
      page.getByTestId('scan-result').getByRole('heading', { name: OFF_FOUND_NAME }),
    ).toBeVisible({ timeout: 20_000 });
    expect(off.products).toHaveLength(1);
    await context.setOffline(false);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] store codes and price-embedded codes get a calm card and no request', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context);
    await openScanner(page);

    // 41234567890: an 11-digit UPC-A body (number system 4, store-assigned): the check digit is worked out.
    await lookUp(page, '41234567890');
    const card = page.getByTestId('scan-card');
    await expect(card.getByRole('heading', { name: 'Store barcode' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('off-consent')).toHaveCount(0);
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'store-code');
    await card.getByRole('button', { name: 'Scan again' }).click();

    // 21234567890: number system 2 (variable measure): the custom food link carries no barcode.
    await lookUp(page, '21234567890');
    await expect(card.getByRole('heading', { name: 'Store barcode' })).toBeVisible();
    await card.getByRole('button', { name: 'Create custom food' }).click();
    await expect(page).toHaveURL(/\/food\/library\/foods\/new/);
    expect(new URL(page.url()).searchParams.has('barcode')).toBe(false);

    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] bad digits explain themselves and a coupon code is no food', async ({
    page,
    context,
  }) => {
    const off = await stubOff(context);
    await openScanner(page);
    await lookUp(page, '1234');
    await expect(page.getByText(/8, 11, 12, 13 or 14 digits/)).toBeVisible();
    await lookUp(page, '012345678900');
    await expect(page.getByText(/digits don't match/)).toBeVisible();
    // A GS1 coupon code (prefix 981) is no food.
    await lookUp(page, '9812345678902');
    const coupon = page.getByTestId('scan-card');
    await expect(coupon.getByRole('heading', { name: 'Not a food barcode' })).toBeVisible();
    // Nothing to save for a coupon: no custom-food action, only another scan or a name search.
    await expect(coupon.getByRole('button', { name: 'Scan again' })).toBeVisible();
    await expect(coupon.getByRole('button', { name: 'Search foods' })).toBeVisible();
    await expect(coupon.getByRole('button', { name: 'Create custom food' })).toHaveCount(0);
    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-4] a label that does not add up warns, logs with the flag, and shows the badge', async ({
    page,
    context,
  }, info) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context, { [OFF_CHECK_LABEL_CODE]: 'checkLabel' });
    await openScanner(page);
    await lookUp(page, OFF_CHECK_LABEL_CODE);

    const result = page.getByTestId('scan-result');
    await expect(result).toBeVisible({ timeout: 20_000 });
    await expect(result.getByRole('status')).toContainText(
      "Check the label — calories and macros don't quite match",
    );
    await expect(result.getByRole('button', { name: /^Fix/ })).toBeVisible();
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'check-label');

    // "allow" skips the consent dialog: one request, no question.
    expect(off.products).toHaveLength(1);
    await result.getByRole('button', { name: /^Add to / }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`), { timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Edit Chocolate bar, caramel/ })).toBeVisible();
    await expect(page.getByText('Check the label').first()).toBeVisible();
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] with the data manifest unreachable the scan says it is offline instead of asking about Open Food Facts', async ({
    page,
    context,
  }) => {
    // A network failure of the manifest (offline before the files are cached): no consent dialog, no request.
    // The page's own fetch is patched, so its manifest read rejects without a request.
    await page.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/data/manifest.json'))
          return Promise.reject(new TypeError('Failed to fetch'));
        return original(input, init);
      };
    });
    // The catalog load runs in a module worker (PERF-K99) with its own fetch, which the init script can't patch.
    // Unless its manifest request fails too, it stores the catalog, and the scan then reads the shard folder from
    // that stored copy and asks about Open Food Facts. The route aborts the worker's request like a dropped network;
    // with service workers blocked it sees every request, on every project.
    let workerManifestAborts = 0;
    await context.route('**/data/manifest.json', async (route) => {
      workerManifestAborts += 1;
      await route.abort('internetdisconnected');
    });
    const off = await stubOff(context);
    await openScanner(page);
    // Only the worker's request reaches the route (the page's fetch never sends one). Waiting for it also settles
    // the order: the catalog load can no longer store a catalog when the code is looked up.
    await expect.poll(() => workerManifestAborts, { timeout: 20_000 }).toBeGreaterThan(0);
    await lookUp(page, OFF_FOUND_CODE);
    const card = page.getByTestId('scan-card');
    await expect(card).toContainText("You're offline", { timeout: 20_000 });
    await expect(card.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByTestId('off-consent')).toHaveCount(0);
    expect(off.all()).toBe(0);
  });

  test('[FD-3] a denied setting never asks and never sends', async ({ page, context }) => {
    await seedRecords(page, { settings: [offSettings('deny')] });
    const off = await stubOff(context);
    await openScanner(page);
    await lookUp(page, OFF_FOUND_CODE);
    const card = page.getByTestId('scan-card');
    await expect(card).toContainText('Open Food Facts lookups are off in your privacy settings.', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('off-consent')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Privacy settings' })).toBeVisible();
    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });
});

test.describe('Barcode scanner (opening and closing)', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('[FD-3] Scan from Add food opens the scanner and closing it returns focus to Scan', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context);
    await page.goto(`/food/${today}/add?tab=search`);
    const scan = page.getByRole('button', { name: 'Scan a barcode' });
    await expect(scan).toBeVisible({ timeout: 20_000 });
    await scan.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/scan`));
    await expect(scanner(page)).toBeVisible();
    // The keyboard path: the field has focus, a digit string and Enter find a food, Escape or Close leaves.
    await expect(page.getByRole('textbox', { name: 'Barcode number' })).toBeFocused();
    await scanShot(page, info, 'scanner-from-add');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add`));
    await expect(scanner(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Scan a barcode' })).toBeFocused();
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] the scanner is full screen on a phone and a dialog on desktop, and Escape closes it', async ({
    page,
    context,
  }, info) => {
    await stubOff(context);
    await openScanner(page);
    const box = await scanner(page).boundingBox();
    const viewport = page.viewportSize();
    if (viewport && viewport.width <= 500) {
      expect(Math.round(box?.width ?? 0)).toBe(viewport.width);
      expect(Math.round(box?.height ?? 0)).toBe(viewport.height);
      // Full screen: the bottom navigation is hidden.
      await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toHaveCount(0);
    } else {
      expect(box?.width ?? 0).toBeLessThan(700);
      await page.keyboard.press('Escape');
      await expect(scanner(page)).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    }
    await scanShot(page, info, 'scanner-layout');
  });

  test('[FD-3] the phone layout holds for the picker, the consent and a store code (390×844 shots)', async ({
    page,
    context,
  }, info) => {
    test.skip(!info.project.name.includes('chromium'), 'Screenshots are taken on Chromium only.');
    await page.setViewportSize({ width: 390, height: 844 });
    const off = await stubOff(context);
    await openScanner(page);
    await scanShot(page, info, 'scanner');
    await lookUp(page, SHARD_UPC_A);
    await expect(page.getByTestId('scan-result')).toBeVisible({ timeout: 20_000 });
    await expectScannerAxeClean(page);
    await scanShot(page, info, 'result');
    await page.getByTestId('scan-result').getByRole('button', { name: 'Cancel' }).click();
    await lookUp(page, OFF_NOT_FOUND_CODE);
    await expect(page.getByTestId('off-consent')).toBeVisible({ timeout: 20_000 });
    await expectAxeClean(page, MODAL_AXE); // the consent dialog is a modal on every size
    await scanShot(page, info, 'consent');
    expect(off.all()).toBe(0);
  });

  test('[FD-3] an unknown day is not found, and a hand-edited returnTo or section is ignored', async ({
    page,
    context,
  }) => {
    const off = await stubOff(context);
    await page.goto('/food/not-a-day/scan');
    await expect(page.getByRole('heading', { name: /not found/i }).first()).toBeVisible({
      timeout: 20_000,
    });

    // An outside address is not a place to return to: the scanner behaves as if opened on its own.
    await openScanner(page, `?returnTo=${encodeURIComponent('https://evil.example/food/x')}`);
    await lookUp(page, SHARD_UPC_A);
    await expect(page.getByTestId('scan-result')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('scan-result').getByRole('button', { name: 'Cancel' }).click();

    // A section id that is far too long is dropped, not carried around.
    await page.goto(`/food/${today}/scan?section=${'x'.repeat(200)}`);
    await expect(scanner(page)).toBeVisible();
    await lookUp(page, SHARD_UPC_A);
    await expect(page.getByTestId('scan-result')).toBeVisible({ timeout: 20_000 });
    expect(off.all()).toBe(0);
    expect(off.unstubbed).toEqual([]);
  });

  test('[TD-2] the Scan barcode quick action on Today opens the scanner for today', async ({
    page,
    context,
  }) => {
    const off = await stubOff(context);
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 20_000,
    });
    await page
      .getByRole('group', { name: 'Quick actions' })
      .getByRole('button', { name: 'Scan barcode' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/scan$`));
    await expect(scanner(page)).toBeVisible();
    expect(off.unstubbed).toEqual([]);
  });
});

test.describe('Open Food Facts failures', () => {
  // These tests make Open Food Facts answer 404, 503 or fail on purpose. The browser reports each failed or non-2xx
  // fetch as a console error ("Failed to load resource" in Chromium, "Fetch API cannot load ..." in WebKit); the
  // location of that message is the stubbed Open Food Facts URL, so the allowance matches only that host.
  test.use({ allowedConsoleErrors: [/openfoodfacts\.org/] });

  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('[FD-3] a code Open Food Facts does not know leads to "Create custom food"', async ({
    page,
    context,
  }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    await openScanner(page);
    await lookUp(page, OFF_NOT_FOUND_CODE);
    const card = page.getByTestId('scan-card');
    await expect(card.getByRole('heading', { name: /wasn't found/ })).toBeVisible({
      timeout: 20_000,
    });
    await expect(card.getByRole('button', { name: 'Create custom food' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Search foods' })).toBeVisible();
    expect(off.products).toHaveLength(1);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] a failed request says so calmly and can be retried', async ({ page, context }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context, { [OFF_FOUND_CODE]: 'serverError' });
    await openScanner(page);
    await lookUp(page, OFF_FOUND_CODE);
    const card = page.getByTestId('scan-card');
    await expect(card).toContainText("Couldn't reach Open Food Facts", { timeout: 20_000 });
    expect(off.products).toHaveLength(1);

    off.answerProduct(OFF_FOUND_CODE, 'found');
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByTestId('scan-result').getByRole('heading', { name: OFF_FOUND_NAME }),
    ).toBeVisible({ timeout: 30_000 });
    expect(off.products).toHaveLength(2);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-3] when the network is unreachable the card says offline', async ({
    page,
    context,
  }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context, { [OFF_FOUND_CODE]: 'abort' });
    await openScanner(page);
    await lookUp(page, OFF_FOUND_CODE);
    await expect(page.getByTestId('scan-card')).toContainText("You're offline", {
      timeout: 20_000,
    });
    await expect(
      page.getByTestId('scan-card').getByRole('button', { name: 'Create custom food' }),
    ).toBeVisible();
    expect(off.unstubbed).toEqual([]);
  });
});
