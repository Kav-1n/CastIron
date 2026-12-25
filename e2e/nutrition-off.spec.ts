import type { BrowserContext, Page } from '@playwright/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import {
  OFF_NOT_FOUND_CODE,
  installOffStubs,
  offSettings,
  scanShot,
  type OffStub,
} from './fixtures/nutrition/off';
import { localDay } from './fixtures/nutrition/records';
import { toast } from './fixtures/nutrition/toast';
import { waitForLocalFoodSearch } from './support/food-search';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * B5b-1 (FD-9): branded name search on Open Food Facts from Add Food's search tab. Nothing is sent as you type; a
 * button press (after consent when the setting asks) sends the one request, results carry the ODbL line, and the
 * shared throttle makes a search that follows another Open Food Facts request wait its turn. Every request is
 * stubbed (`installOffStubs`); nothing reaches the live API.
 */

test.use({ serviceWorkers: 'block' });

const today = localDay();

/**
 * Axe options for a view with a modal dialog open. React Aria's modal marks the rest of the page `aria-hidden`
 * (the page's `<main>` and `<h1>` with it), so these two page-level rules report false positives; every other rule
 * still runs. Views with no modal open are checked with no exceptions.
 */
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

// Every test stubs Open Food Facts through `stubOff`, and each is checked afterwards for a request nothing stubbed.
let stubs: OffStub | undefined;
async function stubOff(context: BrowserContext): Promise<OffStub> {
  stubs = await installOffStubs(context);
  return stubs;
}
test.afterEach(() => {
  const unstubbed = stubs?.unstubbed ?? [];
  stubs = undefined;
  expect(unstubbed).toEqual([]);
});

async function openSearch(page: Page, q = ''): Promise<void> {
  await page.goto(`/food/${today}/add?tab=search${q === '' ? '' : `&q=${q}`}`);
  await expect(page.getByRole('heading', { name: /^Add to / })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible();
  if (q !== '') {
    await waitForLocalFoodSearch(page);
  }
}

test.describe('Open Food Facts name search', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('[FD-9] nothing is sent as you type; the button asks first, then results show with the licence line and log', async ({
    page,
    context,
  }, info) => {
    const off = await stubOff(context);
    await openSearch(page);
    const field = page.getByRole('searchbox', { name: 'Search foods' });
    await field.pressSequentially('oats', { delay: 40 });
    await waitForLocalFoodSearch(page);
    const button = page.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
    await expect(button).toBeVisible({ timeout: 20_000 });
    // Typing alone never reaches the network.
    expect(off.all()).toBe(0);
    await expect(page.getByTestId('scan-card')).toHaveCount(0);

    await button.click();
    const consent = page.getByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await expect(consent).toBeVisible();
    await expect(consent).toContainText('your search words and your IP address');
    expect(off.all()).toBe(0);
    await expectAxeClean(page, MODAL_AXE);
    await consent.getByRole('button', { name: 'Look up once' }).click();

    const results = page.getByRole('list', { name: 'Open Food Facts results' });
    await expect(results).toBeVisible({ timeout: 20_000 });
    // One of the three hits has no usable energy value and is left out.
    await expect(
      page.getByTestId('off-search').getByText('2 Open Food Facts matches'),
    ).toBeVisible();
    await expect(results.getByRole('button', { name: /^Rolled oat cookies/ })).toBeVisible();
    // The search API sends brands as a tag list (["xx:Example Bakery"]); the row shows the name without the prefix.
    await expect(results).toContainText('Example Bakery');
    await expect(results).not.toContainText('xx:');
    // A drink with a per-100 ml label is shown per ml, not per gram.
    await expect(results.getByRole('button', { name: /^Oat drink, barista/ })).toContainText(
      '100 ml',
    );
    await expect(page.getByTestId('off-search')).toContainText('Open Database License (ODbL)');
    expect(off.searches).toEqual(['oats']);
    expect(off.unstubbed).toEqual([]);
    await expectAxeClean(page);
    await scanShot(page, info, 'off-search-results');

    // A hit opens the serving picker and logs like any other food.
    await results.getByRole('button', { name: /^Rolled oat cookies/ }).click();
    const picker = page.getByRole('form', { name: 'Serving of Rolled oat cookies' });
    await expect(picker).toBeVisible();
    await expect(picker).toContainText('Open Database License (ODbL)');
    await picker.getByRole('button', { name: /^Add to / }).click();
    await expect(toast(page, /^Added Rolled oat cookies/)).toBeVisible();
    expect(off.searches).toEqual(['oats']);
  });

  test('[FD-9] an allowed search needs no dialog and says when nothing matched', async ({
    page,
    context,
  }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    off.answerSearch('empty');
    await openSearch(page, 'zzzz');
    await page.getByRole('button', { name: "Search Open Food Facts for 'zzzz'" }).click();
    await expect(page.getByText('Open Food Facts has no matches for that name')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(off.searches).toEqual(['zzzz']);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-9] a denied setting never sends and points to privacy settings', async ({
    page,
    context,
  }) => {
    await seedRecords(page, { settings: [offSettings('deny')] });
    const off = await stubOff(context);
    await openSearch(page, 'oats');
    await page.getByRole('button', { name: "Search Open Food Facts for 'oats'" }).click();
    await expect(
      page.getByText('Open Food Facts lookups are off in your privacy settings.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Privacy settings' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(off.all()).toBe(0);
  });

  test('[FD-9] offline the button is off and says why', async ({ page, context }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    await openSearch(page, 'oats');
    const button = page.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
    await expect(button).toBeEnabled();
    // Let the app's own background loads (such as the exercise data) finish first: WebKit logs a console error for a
    // load that the switch to offline cuts off, and that is not what this test is about.
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await expect(button).toBeDisabled();
    await expect(page.getByText('Offline — connect to search Open Food Facts')).toBeVisible();
    expect(off.all()).toBe(0);
  });
});

test.describe('Open Food Facts name search: failures and the shared throttle', () => {
  // The browser logs a console error for a fetch that fails or answers with a non-2xx status, and this describe makes
  // both on purpose (a 404 for a product that does not exist, an aborted search). The pattern matches only those
  // messages (they name the host) and applies to this describe block only.
  test.use({ allowedConsoleErrors: [/openfoodfacts\.org/] });

  test('[FD-9] a failed search says so calmly and can be retried', async ({ page, context }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    off.answerSearch('serverError');
    await openSearch(page, 'oats');
    await page.getByRole('button', { name: "Search Open Food Facts for 'oats'" }).click();
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 20_000 });
    off.answerSearch('oats');
    await retry.click();
    await expect(page.getByTestId('off-search').getByText('2 Open Food Facts matches')).toBeVisible(
      {
        timeout: 30_000,
      },
    );
    expect(off.searches).toEqual(['oats', 'oats']);
    expect(off.unstubbed).toEqual([]);
  });

  test('[FD-9] a search that cannot connect says it is offline', async ({ page, context }) => {
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    off.answerSearch('abort');
    await openSearch(page, 'oats');
    await page.getByRole('button', { name: "Search Open Food Facts for 'oats'" }).click();
    await expect(page.getByText('Offline — connect to search Open Food Facts')).toBeVisible({
      timeout: 20_000,
    });
    expect(off.searches).toEqual(['oats']);
  });

  test('[FD-9] a search right after another Open Food Facts request waits its turn (one request every six seconds)', async ({
    page,
    context,
  }) => {
    // Time flows after install() until pauseAt pins it after the scan; the 6 s window is then stepped with runFor.
    await page.clock.install();
    await seedRecords(page, { settings: [offSettings('allow')] });
    const off = await stubOff(context);
    // Let the food database finish loading before starting the 6 s throttle window on /scan so
    // waiting for the final local answer on /add never races with the catalog banner or burns the
    // throttle interval.
    await openSearch(page);
    await expect(page.getByText('Food database is loading')).toBeHidden({ timeout: 60_000 });
    await page.getByRole('button', { name: 'Scan a barcode' }).click();
    await expect(page.getByRole('textbox', { name: 'Barcode number' })).toBeVisible({
      timeout: 20_000,
    });
    const field = page.getByRole('textbox', { name: 'Barcode number' });
    await field.fill(OFF_NOT_FOUND_CODE);
    await field.press('Enter');
    await expect(page.getByTestId('scan-card')).toContainText(OFF_NOT_FOUND_CODE, {
      timeout: 20_000,
    });
    const now = await page.evaluate(() => Date.now());
    await page.clock.pauseAt(now + 100);
    expect(off.products).toHaveLength(1);

    // On to the name search inside the same page (the limiter lives in memory), and press the button once the
    // final local answer has settled (well inside the 6 s throttle window).
    await page.getByRole('button', { name: 'Search foods' }).click();
    const box = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(box).toBeVisible({ timeout: 20_000 });
    // The new page reads the catalog's status again, and counts it as loading until the read answers. Type only then:
    // an answer after the 120 ms debounce starts the search again on a timer the paused clock never runs. The answer
    // itself needs the clock to move, so step it while waiting (well inside the 6 s throttle window).
    await expect
      .poll(async () => {
        await page.clock.runFor(50);
        return page.getByText('Food database is loading').isHidden();
      })
      .toBe(true);
    await box.fill('oats');
    await page.clock.runFor(1000);
    await waitForLocalFoodSearch(page);
    const button = page.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
    await expect(button).toBeVisible({ timeout: 20_000 });
    await button.click();
    await expect(page.getByText('Searching again in a moment')).toBeVisible();
    expect(off.searches).toEqual([]);

    await page.clock.runFor(6000);
    await expect(page.getByTestId('off-search').getByText('2 Open Food Facts matches')).toBeVisible(
      { timeout: 20_000 },
    );
    expect(off.searches).toEqual(['oats']);
    expect(off.unstubbed).toEqual([]);
  });
});
