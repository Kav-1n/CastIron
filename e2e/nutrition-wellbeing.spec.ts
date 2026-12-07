import type { Page } from '@playwright/test';
import { OATS, diaryEntry, localDay, numbersLightSettings } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { PHONE, addsPhoneRun, shot } from './fixtures/nutrition/shots';

/**
 * B5a: Numbers-light (WB-2) hides every energy number on Today, the diary and Quick add while macros and fiber stay,
 * and the Diary settings section passes axe. At the project size and, on desktop Chromium, at 390×844 too.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();
/** Any energy figure or unit: kcal, kJ, a bare "cal", or the Calories field. */
const ENERGY = /kcal|kJ|\bcal\b|Calories/i;

async function mainText(page: Page): Promise<string> {
  return page.getByRole('main').innerText();
}

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Numbers-light and diary settings${size}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(60_000);
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`[WB-2] hides energy on Today, the diary and Quick add, and keeps fiber${size}`, async ({
      page,
    }, info) => {
      await seedRecords(page, {
        settings: [numbersLightSettings()],
        diaryEntries: [diaryEntry(OATS, { day: today, grams: 50 })],
      });

      await page.goto('/today');
      const card = page.getByTestId('nutrition-card');
      await expect(card).toBeVisible({ timeout: 15_000 });
      await expect(card).toContainText(/fiber/i);
      await expect(card).not.toContainText(ENERGY);
      await shot(page, info, 'today-numbers-light');

      await page.goto(`/food/${today}`);
      await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByTestId('macro-summary')).toContainText(/fiber/i);
      // Sections show their macros in place of energy (50 g of oats has about 7 g of protein).
      await expect(page.getByRole('heading', { level: 2, name: /^Breakfast/ })).toContainText(
        /P \d/,
      );
      expect(await mainText(page)).not.toMatch(ENERGY);
      await expectAxeClean(page);
      await shot(page, info, 'diary-numbers-light');

      await page.goto(`/food/${today}/add?tab=quick`);
      const form = page.getByRole('form', { name: 'Quick add' });
      await expect(form).toBeVisible({ timeout: 15_000 });
      await expect(form.getByRole('textbox', { name: 'Protein (g)' })).toBeVisible();
      expect(await mainText(page)).not.toMatch(ENERGY);
      await expectAxeClean(page);
      await shot(page, info, 'add-quick-numbers-light');
    });

    test(`[WB-2] the Diary settings section passes axe${size}`, async ({ page }, info) => {
      await page.goto('/settings/diary');
      await expect(page.getByRole('heading', { name: 'Sections', exact: true })).toBeVisible({
        timeout: 15_000,
      });
      await expectAxeClean(page);
      await shot(page, info, 'settings-diary');
    });
  });
}
