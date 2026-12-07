import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: the nutrition cards on Today. The Customize sheet hides and reorders them (U1 sheet, B5a cards), and the
 * order and visibility hold after the sheet closes.
 */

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
