import type { Page } from '@playwright/test';
import { numbersLightSettings } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { PHONE, addsPhoneRun } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';
import {
  customFoodRecord,
  mealRecord,
  plainFood,
  recipeRecord,
  shot,
  snapshotItem,
} from './nutrition-library-records';

/**
 * B5b-2: the library's layout and accessibility on all three routes: keyboard reordering of a meal's items, the 50
 * ingredient limit, 320 px reflow, axe on every editor (with a sheet open too), and Numbers-light (WB-2).
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

// Modal scans: the inert page behind an open sheet or dialog has no visible main landmark or h1.
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

const TAB_NAMES = { foods: 'Foods', recipes: 'Recipes', meals: 'Meals' } as const;
const LONG_NAME = 'Zorblat '.repeat(20).trim();

async function waitForLibrary(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Food library' })).toBeVisible({
    timeout: 15_000,
  });
}

/** The page has no horizontal scroll: nothing is wider than the viewport (WCAG 1.4.10). */
async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function seedAll(page: Page, extra: Record<string, readonly Record<string, unknown>[]> = {}) {
  const flour = plainFood('Zorblat flour');
  const beans = plainFood('Zorblat beans');
  const rice = plainFood('Zorblat rice');
  await seedRecords(page, {
    customFoods: [
      customFoodRecord({ name: 'Zorblat granola', brand: 'Home' }),
      customFoodRecord({ name: LONG_NAME, brand: LONG_NAME }),
    ],
    recipes: [
      recipeRecord({
        name: 'Zorblat loaf',
        servings: 4,
        cookedWeightG: 500,
        ingredients: [snapshotItem(flour, 400), snapshotItem(beans, 100)],
      }),
    ],
    savedMeals: [
      mealRecord({
        name: 'Zorblat lunch',
        items: [snapshotItem(rice, 150), snapshotItem(beans, 100), snapshotItem(flour, 50)],
      }),
    ],
    ...extra,
  });
}

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Food library layout${size}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(90_000);
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`the three lists and their editors pass axe${size}`, async ({ page }, info) => {
      await seedAll(page);
      for (const tab of ['foods', 'recipes', 'meals'] as const) {
        await page.goto(`/food/library/${tab}`);
        await waitForLibrary(page);
        await expect(page.getByRole('tab', { name: TAB_NAMES[tab] })).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expectAxeClean(page);
        await shot(page, info, `list-${tab}`);

        await page
          .getByRole('list', { name: /^(Foods|Recipes|Meals)$/ })
          .getByRole('button', { name: /^Zorblat (granola|loaf|lunch)/ })
          .click();
        await expect(page.getByTestId('library-editor')).toBeVisible();
        await expectAxeClean(page);
        await shot(page, info, `editor-${tab}`);
      }
    });

    test(`the ingredient and item pickers pass axe with the sheet open${size}`, async ({
      page,
    }, info) => {
      await seedAll(page);
      await page.goto('/food/library/recipes/new');
      await waitForLibrary(page);
      await page.getByRole('button', { name: 'Add ingredient' }).click();
      const picker = page.getByRole('dialog', { name: 'Add ingredient' });
      await picker.getByRole('searchbox', { name: 'Search foods' }).fill('zorblat');
      await expect(picker.getByRole('button', { name: /^Zorblat / }).first()).toBeVisible({
        timeout: 20_000,
      });
      await expectAxeClean(page, MODAL_AXE);
      await shot(page, info, 'picker-results');
      await picker
        .getByRole('button', { name: /^Zorblat / })
        .first()
        .click();
      await expect(picker.getByRole('textbox', { name: 'Amount' })).toBeVisible();
      await expectAxeClean(page, MODAL_AXE);
      await shot(page, info, 'picker-amount');
    });

    test(`Move up and Move down reorder a meal's items from the keyboard${size}`, async ({
      page,
    }, info) => {
      await seedAll(page);
      await page.goto('/food/library/meals');
      await waitForLibrary(page);
      await page
        .getByRole('list', { name: 'Meals' })
        .getByRole('button', { name: /^Zorblat lunch/ })
        .click();

      const items = page.getByRole('list', { name: 'Items' });
      const names = async (): Promise<string[]> =>
        (await items.getByRole('listitem').allInnerTexts()).map(
          (text) => /Zorblat \w+/.exec(text)?.[0] ?? text,
        );
      await expect.poll(names).toEqual(['Zorblat rice', 'Zorblat beans', 'Zorblat flour']);

      // The first item cannot move up, the last cannot move down.
      await expect(page.getByRole('button', { name: 'Move Zorblat rice up' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Move Zorblat flour down' })).toBeDisabled();

      // Keyboard only: focus the button, press Enter. The moved item keeps focus on its own Move button.
      await page.getByRole('button', { name: 'Move Zorblat flour up' }).focus();
      await page.keyboard.press('Enter');
      await expect.poll(names).toEqual(['Zorblat rice', 'Zorblat flour', 'Zorblat beans']);
      await page.getByRole('button', { name: 'Move Zorblat rice down' }).focus();
      await page.keyboard.press('Space');
      await expect.poll(names).toEqual(['Zorblat flour', 'Zorblat rice', 'Zorblat beans']);
      await expectAxeClean(page);
      await shot(page, info, 'meal-reordered');

      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(toast(page, 'Saved Zorblat lunch')).toBeVisible();

      // The order was saved.
      await page.goto('/food/library/meals');
      await waitForLibrary(page);
      await page
        .getByRole('list', { name: 'Meals' })
        .getByRole('button', { name: /^Zorblat lunch/ })
        .click();
      await expect.poll(names).toEqual(['Zorblat flour', 'Zorblat rice', 'Zorblat beans']);
    });

    test(`the 51st ingredient is disabled with the limit shown${size}`, async ({ page }, info) => {
      const ingredients = Array.from({ length: 50 }, (_, index) =>
        snapshotItem(plainFood(`Z${String(index + 1)}`), 10),
      );
      await seedRecords(page, { recipes: [recipeRecord({ name: 'Zorblat feast', ingredients })] });
      await page.goto('/food/library/recipes');
      await waitForLibrary(page);
      await page
        .getByRole('list', { name: 'Recipes' })
        .getByRole('button', { name: /^Zorblat feast/ })
        .click();
      await expect(page.getByRole('button', { name: 'Add ingredient' })).toBeDisabled();
      await expect(page.getByTestId('items-limit')).toHaveText(
        'A recipe holds up to 50 ingredients. Split larger dishes into sub-recipes.',
      );
      await expectAxeClean(page);
      await shot(page, info, 'recipe-full');
    });

    test(`Numbers-light shows no energy values or units anywhere in the library${size}`, async ({
      page,
    }, info) => {
      await seedAll(page, { settings: [numbersLightSettings()] });
      for (const tab of ['foods', 'recipes', 'meals'] as const) {
        await page.goto(`/food/library/${tab}`);
        await waitForLibrary(page);
        await expect(page.getByRole('list', { name: /^(Foods|Recipes|Meals)$/ })).toBeVisible();
        await expect(page.locator('main')).not.toContainText(/kcal|kJ|calories/i);

        await page
          .getByRole('list', { name: /^(Foods|Recipes|Meals)$/ })
          .getByRole('button', { name: /^Zorblat (granola|loaf|lunch)/ })
          .click();
        await expect(page.getByTestId('library-editor')).toBeVisible();
        await expect(page.locator('main')).not.toContainText(/kcal|kJ|calories/i);
        await expect(page.getByRole('textbox', { name: /^(Calories|Energy)$/ })).toHaveCount(0);
      }
      await page.goto('/food/library/foods/new');
      await expect(page.getByRole('heading', { level: 2, name: 'New custom food' })).toBeVisible();
      await expect(page.getByRole('textbox', { name: /^(Calories|Energy)/ })).toHaveCount(0);
      await expectAxeClean(page);
      await shot(page, info, 'numbers-light-food-editor');
    });
  });
}

test.describe('Food library at 320 px', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 640 });
  });

  test('every list and editor reflows without horizontal scroll', async ({ page }, info) => {
    await seedAll(page);
    for (const tab of ['foods', 'recipes', 'meals'] as const) {
      await page.goto(`/food/library/${tab}`);
      await waitForLibrary(page);
      await expect(page.getByRole('list', { name: /^(Foods|Recipes|Meals)$/ })).toBeVisible();
      await expectNoHorizontalScroll(page);
      await shot(page, info, `reflow-list-${tab}`);

      await page.goto(`/food/library/${tab}/new`);
      await expect(page.getByTestId('library-editor')).toBeVisible({ timeout: 15_000 });
      await expectNoHorizontalScroll(page);
      await shot(page, info, `reflow-new-${tab}`);
    }
    // The long names and the item rows wrap too.
    await page.goto('/food/library/meals');
    await waitForLibrary(page);
    await page
      .getByRole('list', { name: 'Meals' })
      .getByRole('button', { name: /^Zorblat lunch/ })
      .click();
    await expect(page.getByRole('list', { name: 'Items' })).toBeVisible();
    await expectNoHorizontalScroll(page);
    await page.goto('/food/library/foods');
    await waitForLibrary(page);
    await expect(
      page.getByRole('list', { name: 'Foods' }).getByText(LONG_NAME).first(),
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
