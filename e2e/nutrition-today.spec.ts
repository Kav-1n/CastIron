import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { shot } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: the nutrition cards on Today. The Customize sheet hides and reorders them (U1 sheet, B5a cards), and the
 * order and visibility hold after the sheet closes.
 */

// page.route can't see requests a service worker makes; keep the worker out so the chunk route applies.
test.use({ serviceWorkers: 'block' });

// Modal scans: the inert page behind an open sheet has no visible main landmark or h1.
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

test('[NU-1] Today: customize hides and reorders the nutrition cards', async ({ page }) => {
  // Two modal axe passes; on WebKit under parallel load they alone can take 20 s.
  test.setTimeout(60_000);
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
  const nutrition = page.getByRole('heading', { level: 2, name: 'Nutrition', exact: true });
  const water = page.getByRole('heading', { level: 2, name: 'Water', exact: true });
  await expect(nutrition).toBeVisible();
  await expect(water).toBeVisible();

  const order = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('h2')]
        .map((heading) => heading.textContent.trim())
        .filter((text) => text === 'Nutrition' || text === 'Water'),
    );
  expect(await order()).toEqual(['Nutrition', 'Water']);

  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Customize Today' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Move Water up' }).click();
  await expectAxeClean(page, MODAL_AXE);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await expect.poll(order).toEqual(['Water', 'Nutrition']);

  await page.getByRole('button', { name: 'Customize', exact: true }).click();
  await expect(sheet).toBeVisible();
  // The switch's label text sits over the native input and takes the pointer; force the click through.
  await sheet.getByRole('switch', { name: 'Nutrition' }).uncheck({ force: true });
  await expect(sheet.getByRole('switch', { name: 'Nutrition' })).not.toBeChecked();
  await expectAxeClean(page, MODAL_AXE);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await expect(nutrition).toHaveCount(0);
  await expect(water).toBeVisible();

  // The cards still work after the change: a water preset logs from the card.
  await page.getByRole('button', { name: 'Add 250 ml water' }).click();
  await expect(toast(page, '+250 ml water added')).toBeVisible();
});

test('[NU-1] Today: the Nutrition card links to targets when none are set', async ({
  page,
}, info) => {
  test.setTimeout(60_000);
  await page.goto('/today');
  const card = page.getByTestId('nutrition-card');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expectAxeClean(page);
  await shot(page, info, 'today');
  await card.getByRole('link', { name: 'Set nutrition targets' }).click();
  await expect(page).toHaveURL(/\/targets$/);
});

test.describe('Today offline', () => {
  // The aborted chunk is the point of this test: the browser logs the failed fetch and the failed dynamic import
  // (Chromium names the chunk; WebKit says "Importing a module script failed" without it). One pattern, because
  // Playwright reads a two-item array in test.use as a [value, options] fixture tuple.
  test.use({
    allowedConsoleErrors: [/\/assets\/NutritionCard-[\w-]+\.js|Importing a module script failed/],
  });

  test('[NU-1] Today: a card whose chunk fails to load offers Try again, which loads it', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // Offline with no cached chunk: the Nutrition card's code can't be fetched.
    const chunk = '**/assets/NutritionCard-*.js';
    await page.route(chunk, (route) => route.abort('internetdisconnected'));
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('nutrition-card')).toHaveCount(0);
    // The Water card has its own chunk and boundary, so it still works.
    await expect(page.getByRole('heading', { level: 2, name: 'Water', exact: true })).toBeVisible();

    // Back online: Try again imports the chunk again and the card renders.
    await page.unroute(chunk);
    await retry.click();
    await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
  });
});
