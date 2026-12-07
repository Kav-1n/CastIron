import type { Page } from '@playwright/test';
import {
  OATS,
  SECTION_IDS,
  diaryEntry,
  food,
  localDay,
  shiftDay,
} from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { PHONE, addsPhoneRun, shot } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: Add Food against the real search worker. Typed search, the serving picker with a unit change and its live
 * preview (FD-1, FD-2), the pane following the section on desktop, the Quick tab's Quick Add | Multi-Add toggle, and
 * Smart Recents dropping a food the catalog no longer has (FD-10).
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();

async function openAdd(page: Page, query = ''): Promise<void> {
  await page.goto(`/food/${today}/add${query}`);
  await expect(page.getByRole('heading', { name: /^Add to / })).toBeVisible({ timeout: 15_000 });
}

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Food search and serving picker${size}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(60_000);
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`[FD-1][FD-2] searches on the worker, changes the unit and adds the serving${size}`, async ({
      page,
    }, info) => {
      await openAdd(page, `?section=${SECTION_IDS.lunch}`);
      await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
      const results = page.getByRole('list', { name: 'Search results' });
      // The worker loads the catalog bundle and builds its index on first use.
      const row = results.getByRole('button', { name: new RegExp(`^${OATS.name}`) });
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expect(page).toHaveURL(/[?&]q=oats\b/);
      await expectAxeClean(page);
      await shot(page, info, 'add-search');

      await row.click();
      const picker = page.getByRole('form', { name: `Serving of ${OATS.name}` });
      await expect(picker).toBeVisible();
      const amount = picker.getByRole('textbox', { name: 'Amount' });
      const preview = picker.getByTestId('serving-preview');
      const unit = picker.getByRole('button', { name: /Unit/ });
      // The picker opens on the food's usual serving; pick grams and type an amount, and the preview follows.
      await unit.click();
      await page.getByRole('option', { name: 'g', exact: true }).click();
      await amount.fill('100');
      await expect(preview).toHaveText(/^379 kcal · P 13/);

      // Switching units keeps the amount: 100 g is 3.53 oz. A new amount updates the preview as it is typed.
      await unit.click();
      await page.getByRole('option', { name: 'oz', exact: true }).click();
      await expect(amount).toHaveValue('3.53');
      await expect(preview).toHaveText(/^379 kcal/);
      await amount.fill('2');
      // 2 oz is 56.7 g of oats: 215 kcal.
      await expect(preview).toHaveText(/^215 kcal/);
      await expectAxeClean(page);
      await shot(page, info, 'add-serving');

      await picker.getByRole('button', { name: 'Add to Lunch' }).click();
      await expect(toast(page, `Added ${OATS.name} to Lunch`)).toBeVisible();
    });

    test(`[FD-8][NU-4] the Quick tab toggles Quick Add and Multi-Add, and warns live${size}`, async ({
      page,
    }, info) => {
      await openAdd(page);
      // The Search tab's shortcut opens the Quick tab in Multi-Add mode, its text box ready.
      await page.getByRole('button', { name: 'Add several at once' }).click();
      await expect(page).toHaveURL(/[?&]tab=quick\b/);
      await expect(page.getByRole('radio', { name: 'Multi-Add' })).toBeChecked();
      await expect(page.getByRole('textbox', { name: 'Foods' })).toBeFocused();
      await expectAxeClean(page);
      await shot(page, info, 'add-multi');

      await page.getByRole('radio', { name: 'Quick Add' }).click();
      const form = page.getByRole('form', { name: 'Quick add' });
      await expect(form).toBeVisible();
      await form.getByRole('textbox', { name: /^Calories/ }).fill('0');
      await form.getByRole('textbox', { name: 'Protein (g)' }).fill('25');
      // The warning shows under Energy while typing; it never blocks the add.
      await expect(form.locator('[data-quick-add-warning]')).toHaveText(
        /^Energy is 0, while the macros/,
      );
      await expectAxeClean(page);
      await shot(page, info, 'add-quick');
    });
  });
}

test.describe('Add food on desktop', () => {
  test.beforeEach(({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) < 1024, 'the split pane is desktop only');
    test.setTimeout(60_000);
  });

  test('[NU-2] the pane follows the section it was opened for', async ({ page }) => {
    await seedRecords(page, { diaryEntries: [diaryEntry(OATS, { day: today, grams: 50 })] });
    await page.goto(`/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Add food to Breakfast' }).click();
    await expect(page.getByRole('heading', { name: 'Add to Breakfast' })).toBeVisible();
    // The diary stays beside the pane; adding to another section retargets the open pane.
    await page.getByRole('button', { name: 'Add food to Dinner' }).click();
    await expect(page).toHaveURL(new RegExp(`section=${SECTION_IDS.dinner}`));
    await expect(page.getByRole('heading', { name: 'Add to Dinner' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Add to Breakfast' })).toHaveCount(0);
  });
});

test.describe('Smart Recents', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[FD-10] drops a catalog food the loaded catalog no longer has', async ({ page }) => {
    // A USDA food logged yesterday whose id the stored catalog does not have (a newer release removed it).
    const retired = food(99_999_999, 'Retired catalog food', {
      energyKcal: 100,
      proteinG: 5,
      carbsG: 10,
      fatG: 2,
    });
    const yesterday = shiftDay(today, -1);
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: yesterday, grams: 60 }),
        diaryEntry(retired, { day: yesterday, grams: 80 }),
      ],
    });
    await openAdd(page, '?tab=recent');
    const recent = page.getByRole('list', { name: 'Recent foods' });
    await expect(recent.getByRole('button', { name: new RegExp(`^${OATS.name}`) })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('Food database is loading')).toHaveCount(0, { timeout: 30_000 });
    await expect(recent.getByText('Retired catalog food')).toHaveCount(0);
  });
});
