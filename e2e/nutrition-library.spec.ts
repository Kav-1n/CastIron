import type { Page } from '@playwright/test';
import { OATS, atNoon, diaryEntry, localDay } from './fixtures/nutrition/records';
import { liveDiaryEntryNames } from './support/diary-store';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { PHONE, addsPhoneRun } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';
import {
  customFoodRecord,
  mealRecord,
  plainFood,
  shot,
  snapshotItem,
} from './nutrition-library-records';

/**
 * B5b-2: the food library's four stories at the project size and, on desktop Chromium, at 390×844 too: FD-4 "Fix →
 * save as my food" from an entry's edit sheet (with Undo), FD-5 a custom food with a density, logged in ml and then
 * archived (with Undo), FD-6 a cooked-weight recipe logged in grams whose later edit leaves past diary totals
 * alone, and FD-7 a saved meal logged in one tap (with Undo). Also: hand-edited URLs, and archive/restore reaching
 * a second open page's search without a reload.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

// Modal scans: the inert page behind an open sheet or dialog has no visible main landmark or h1.
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

const today = localDay();

async function openDiary(page: Page): Promise<void> {
  await page.goto(`/food/${today}`);
  await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
    timeout: 15_000,
  });
}

async function openLibrary(
  page: Page,
  tab: 'foods' | 'recipes' | 'meals',
  path = '',
): Promise<void> {
  await page.goto(`/food/library/${tab}${path}`);
  const isPhoneEditor = path !== '' && (page.viewportSize()?.width ?? 1280) < 1024;
  if (isPhoneEditor) {
    await expect(page.getByTestId('library-editor')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
  } else {
    await expect(page.getByRole('heading', { level: 1, name: 'Food library' })).toBeVisible({
      timeout: 15_000,
    });
  }
}

function entryButton(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`^Edit ${name}`) });
}

/** Presses Undo on the visible toast; focus first, because focus pauses the toast's timer (WCAG 2.2.1). */
async function pressUndo(page: Page): Promise<void> {
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.focus();
  await undo.click();
}

/** Picks `option` in the open React Aria select named `label`. */
async function choose(page: Page, label: RegExp, option: string): Promise<void> {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Food library${size}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(90_000);
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`[FD-4] Fix → save as my food re-points the flagged entry, and Undo takes it back${size}`, async ({
      page,
    }, info) => {
      const flagged = {
        ...diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
        flags: { checkLabel: true, estimated: false },
      };
      await seedRecords(page, { diaryEntries: [flagged] });
      await openDiary(page);

      await entryButton(page, OATS.name).click();
      const sheet = page.getByRole('dialog', { name: OATS.name });
      await expect(sheet.getByText(/^Check the label — /)).toBeVisible();
      await expectAxeClean(page, MODAL_AXE);
      await shot(page, info, 'fix-entry-sheet');
      await sheet.getByRole('button', { name: 'Fix → save as my food' }).click();

      // The creator opens prefilled with the entry's food; fixEntryId names the entry to re-point.
      await expect(page).toHaveURL(/\/food\/library\/foods\/new\?.*fixEntryId=/);
      const editorHeadingLevel = (page.viewportSize()?.width ?? 1280) < 1024 ? 1 : 2;
      await expect(
        page.getByRole('heading', { level: editorHeadingLevel, name: 'New custom food' }),
      ).toBeVisible();
      const name = page.getByRole('textbox', { name: 'Name', exact: true });
      await expect(name).toHaveValue(OATS.name);
      await expectAxeClean(page);
      await shot(page, info, 'fix-creator');
      await name.fill('Home oats');
      await page.getByRole('button', { name: 'Save', exact: true }).click();

      // Save returns to the diary the Fix started from; the entry is re-pointed and shows the new food.
      await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
      await expect(toast(page, 'Saved Home oats as your food and fixed the entry')).toBeVisible();
      await expect(entryButton(page, 'Home oats')).toBeVisible();
      await expect(entryButton(page, 'Home oats')).toContainText('50 g');
      await expect(entryButton(page, OATS.name)).toHaveCount(0);

      // The flag is gone: no banner on the re-pointed entry.
      await pressUndo(page);
      await expect(entryButton(page, OATS.name)).toBeVisible();
      await expect(entryButton(page, 'Home oats')).toHaveCount(0);
      // Undo put the entry back as it was, flag included.
      await entryButton(page, OATS.name).click();
      await expect(
        page.getByRole('dialog', { name: OATS.name }).getByText(/^Check the label — /),
      ).toBeVisible();
    });

    test(`[FD-5] a custom food with a density is logged in ml, then archived and restored${size}`, async ({
      page,
    }, info) => {
      await openLibrary(page, 'foods');
      await expect(page.getByText('No custom foods yet', { exact: true })).toBeVisible();
      await expectAxeClean(page);
      await page.getByRole('button', { name: '+ New custom food' }).first().click();
      await expect(page).toHaveURL(/\/food\/library\/foods\/new/);

      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Zorblat syrup');
      await page.getByRole('radio', { name: 'Per 100 g / ml' }).click();
      await choose(page, /Unit$/, 'ml');
      await page.getByRole('textbox', { name: 'Calories' }).fill('300');
      await page.getByRole('textbox', { name: 'Carbohydrates', exact: true }).fill('75');
      await page.getByRole('textbox', { name: /^Density/ }).fill('1.4');
      await expectAxeClean(page);
      await shot(page, info, 'food-editor');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(toast(page, 'Saved Zorblat syrup')).toBeVisible();

      // Back in the list with the new food.
      const list = page.getByRole('list', { name: 'Foods' });
      await expect(list.getByText('Zorblat syrup')).toBeVisible();
      await shot(page, info, 'food-list');

      // Log it by volume through Add Food's serving picker.
      await page.goto(`/food/${today}/add?tab=mine`);
      const mine = page.getByRole('list', { name: 'Your foods' });
      await expect(mine).toBeVisible({ timeout: 15_000 });
      await mine.getByRole('button', { name: /^Zorblat syrup/ }).click();
      const picker = page.getByRole('form', { name: /^Serving of / });
      await choose(page, /Unit$/, 'ml');
      await picker.getByRole('textbox', { name: 'Amount' }).fill('20');
      await expectAxeClean(page, MODAL_AXE);
      await picker.getByRole('button', { name: /^Add to / }).click();
      await expect(toast(page, /^Added Zorblat syrup to /)).toBeVisible();
      await openDiary(page);
      // 300 kcal per 100 ml: 20 ml is 60 kcal (the 1.4 g/ml density only matters when switching to grams).
      await expect(entryButton(page, 'Zorblat syrup')).toContainText('20 ml');
      await expect(entryButton(page, 'Zorblat syrup')).toContainText('60 kcal');

      // Archive from its editor; the list no longer shows it, and Undo brings it back.
      await openLibrary(page, 'foods');
      await page
        .getByRole('list', { name: 'Foods' })
        .getByRole('button', { name: /^Zorblat syrup/ })
        .click();
      await page.getByRole('button', { name: 'Archive', exact: true }).click();
      await expect(toast(page, 'Archived Zorblat syrup. Press Undo to restore.')).toBeVisible();
      await expect(page.getByText('No custom foods yet', { exact: true })).toBeVisible();
      await pressUndo(page);
      await expect(
        page.getByRole('list', { name: 'Foods' }).getByText('Zorblat syrup'),
      ).toBeVisible();

      // The diary entry never changed through any of this.
      await openDiary(page);
      await expect(entryButton(page, 'Zorblat syrup')).toContainText('60 kcal');
    });

    test(`[FD-5] a food measured in grams with a density logs 100 ml as 150 g and 300 kcal${size}`, async ({
      page,
    }) => {
      await seedRecords(page, {
        customFoods: [
          customFoodRecord({ name: 'Zorblat cordial', unit: 'g', gPerMl: 1.5, energyKcal: 200 }),
        ],
      });
      await page.goto(`/food/${today}/add?tab=mine`);
      const mine = page.getByRole('list', { name: 'Your foods' });
      await expect(mine).toBeVisible({ timeout: 15_000 });
      await mine.getByRole('button', { name: /^Zorblat cordial/ }).click();
      const picker = page.getByRole('form', { name: /^Serving of / });
      await choose(page, /Unit$/, 'ml');
      await picker.getByRole('textbox', { name: 'Amount' }).fill('100');
      // 100 ml at 1.5 g/ml is 150 g: 200 kcal per 100 g makes 300 kcal, and 10 g protein per 100 g makes 15 g.
      await expect(picker).toContainText('300 kcal');
      await expect(picker).toContainText('P 15 g');
      await picker.getByRole('button', { name: /^Add to / }).click();
      await expect(toast(page, /^Added Zorblat cordial to /)).toBeVisible();
      await openDiary(page);
      await expect(entryButton(page, 'Zorblat cordial')).toContainText('100 ml');
      await expect(entryButton(page, 'Zorblat cordial')).toContainText('300 kcal');
    });

    test(`[FD-6] a cooked-weight recipe is logged in grams, and editing it leaves past totals alone${size}`, async ({
      page,
    }, info) => {
      await seedRecords(page, {
        customFoods: [
          customFoodRecord({
            name: 'Zorblat flour',
            energyKcal: 400,
            proteinG: 10,
            carbsG: 80,
            fatG: 2,
          }),
          customFoodRecord({
            name: 'Zorblat butter',
            energyKcal: 700,
            proteinG: 1,
            carbsG: 0,
            fatG: 78,
          }),
        ],
      });
      await openLibrary(page, 'recipes', '/new');
      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Zorblat loaf');
      await page.getByRole('textbox', { name: 'Servings' }).fill('4');
      await page.getByRole('textbox', { name: /^Final cooked weight/ }).fill('500');

      for (const [food, grams] of [
        ['Zorblat flour', '400'],
        ['Zorblat butter', '100'],
      ] as const) {
        await page.getByRole('button', { name: 'Add ingredient' }).click();
        const picker = page.getByRole('dialog', { name: 'Add ingredient' });
        await picker.getByRole('searchbox', { name: 'Search foods' }).fill(food);
        await picker
          .getByRole('button', { name: new RegExp(`^${food}`) })
          .click({ timeout: 20_000 });
        await picker.getByRole('textbox', { name: 'Amount' }).fill(grams);
        await choose(page, /Unit$/, 'g');
        await picker.getByRole('button', { name: 'Add', exact: true }).click();
        await expect(picker).toBeHidden();
        // Adding an ingredient never saves the recipe (the picker's submit must not reach the editor's form).
        await expect(page).toHaveURL(/\/food\/library\/recipes\/new/);
        await expect(page.getByRole('button', { name: 'Save recipe', exact: true })).toBeVisible();
      }

      // 400 g flour (1600 kcal) + 100 g butter (700 kcal) = 2300 kcal over 4 servings and 500 g cooked.
      const preview = page.getByTestId('recipe-preview');
      await expect(preview).toContainText('575 kcal');
      await expect(preview).toContainText('Per 100 g cooked');
      await expect(preview).toContainText('460 kcal');
      await expectAxeClean(page);
      await shot(page, info, 'recipe-editor');
      await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
      await expect(toast(page, 'Saved Zorblat loaf')).toBeVisible();

      // Log 200 g of the cooked dish: 200 / 500 of 2300 kcal.
      await page.goto(`/food/${today}/add?tab=mine`);
      const mine = page.getByRole('list', { name: 'Your foods' });
      await expect(mine).toBeVisible({ timeout: 15_000 });
      await mine.getByRole('button', { name: /^Zorblat loaf/ }).click();
      const serving = page.getByRole('form', { name: /^Serving of / });
      // Switching the unit converts the amount, so pick the unit first.
      await choose(page, /Unit$/, 'g');
      await serving.getByRole('textbox', { name: 'Amount' }).fill('200');
      await serving.getByRole('button', { name: /^Add to / }).click();
      await expect(toast(page, /^Added Zorblat loaf to /)).toBeVisible();
      await openDiary(page);
      await expect(entryButton(page, 'Zorblat loaf')).toContainText('200 g');
      await expect(entryButton(page, 'Zorblat loaf')).toContainText('920 kcal');

      // Edit the recipe (double the butter): future logs change, the diary entry does not.
      await openLibrary(page, 'recipes');
      await page
        .getByRole('list', { name: 'Recipes' })
        .getByRole('button', { name: /^Zorblat loaf/ })
        .click();
      await expect(page.getByText(/^Editing updates future logs only/)).toBeVisible();
      await page.getByRole('button', { name: 'Edit amount of Zorblat butter' }).click();
      const edit = page.getByRole('dialog', { name: 'Add ingredient' });
      await edit.getByRole('textbox', { name: 'Amount' }).fill('200');
      await edit.getByRole('button', { name: 'Update', exact: true }).click();
      await expect(page.getByTestId('recipe-preview')).toContainText('750 kcal');
      await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
      await expect(toast(page, 'Saved Zorblat loaf')).toBeVisible();

      await openDiary(page);
      await expect(entryButton(page, 'Zorblat loaf')).toContainText('920 kcal');
    });

    test(`[FD-7] a saved meal logs in one tap, and Undo takes it back${size}`, async ({
      page,
    }, info) => {
      const rice = plainFood('Zorblat rice');
      const beans = plainFood('Zorblat beans');
      await seedRecords(page, {
        savedMeals: [
          mealRecord({
            name: 'Zorblat lunch',
            items: [snapshotItem(rice, 150), snapshotItem(beans, 100)],
          }),
        ],
      });
      await openLibrary(page, 'meals');
      const row = page.getByRole('list', { name: 'Meals' }).getByTestId('food-row');
      await expect(row).toContainText('Zorblat lunch');
      await expect(row).toContainText('2 foods');
      await expectAxeClean(page);
      await shot(page, info, 'meal-list');

      // One tap: the row's + logs both items.
      await row.getByRole('button', { name: /^Log Zorblat lunch to / }).click();
      await expect(toast(page, 'Logged Zorblat lunch')).toBeVisible();
      await expect
        .poll(() => liveDiaryEntryNames(page))
        .toEqual(expect.arrayContaining(['Zorblat rice', 'Zorblat beans']));
      await pressUndo(page);
      // Undo is fire-and-forget: the click returns before its write commits, and openDiary is a page.goto that would
      // unload the page and lose the write. Leave only once the store has no live entry left (K59).
      await expect.poll(() => liveDiaryEntryNames(page)).toEqual([]);

      await openDiary(page);
      // The empty state shows only after the day's entries have loaded, so the two zero counts below are real.
      await expect(page.getByText('Nothing logged yet today')).toBeVisible();
      await expect(entryButton(page, 'Zorblat rice')).toHaveCount(0);
      await expect(entryButton(page, 'Zorblat beans')).toHaveCount(0);

      // Logging again, this time keeping it.
      await openLibrary(page, 'meals');
      await page.getByRole('button', { name: /^Log Zorblat lunch to / }).click();
      await expect(toast(page, 'Logged Zorblat lunch')).toBeVisible();
      // Exactly the second log's two entries are stored: the first log's are gone, none doubled.
      await expect
        .poll(async () => (await liveDiaryEntryNames(page)).sort())
        .toEqual(['Zorblat beans', 'Zorblat rice']);
      await openDiary(page);
      await expect(entryButton(page, 'Zorblat rice')).toContainText('150 g');
      await expect(entryButton(page, 'Zorblat beans')).toContainText('100 g');
    });
  });
}

test.describe('Food library: links, URLs and search', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('a hand-edited URL never breaks the page or sends the user off the app', async ({
    page,
  }) => {
    await seedRecords(page, { customFoods: [customFoodRecord({ name: 'Zorblat granola' })] });

    // /food/library is not read as a diary day, and lands on the foods list.
    await page.goto('/food/library');
    await expect(page.getByRole('heading', { level: 1, name: 'Food library' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page).toHaveURL(/\/food\/library\/foods$/);

    // Junk search values are ignored; an unknown or malformed id says so and offers a way back.
    await page.goto(
      '/food/library/foods?archived=banana&q=%00&returnTo=https%3A%2F%2Fevil.example',
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Food library' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Foods' }).getByText('Zorblat granola'),
    ).toBeVisible();

    await page.goto('/food/library/foods/00000000-0000-4000-8000-000000000001');
    await expect(page.getByText("We couldn't find that item")).toBeVisible();
    await page.getByRole('button', { name: 'Back to the library' }).click();
    await expect(page).toHaveURL(/\/food\/library\/foods$/);

    await page.goto('/food/library/foods/%3Cscript%3E');
    await expect(page.getByText(/not found|could not find|couldn't find/i).first()).toBeVisible();

    // A returnTo outside the app is dropped: Cancel lands in the library, not on the other site.
    await page.goto('/food/library/foods/new?returnTo=https%3A%2F%2Fevil.example%2F');
    const editorHeadingLevel = (page.viewportSize()?.width ?? 1280) < 1024 ? 1 : 2;
    await expect(
      page.getByRole('heading', { level: editorHeadingLevel, name: 'New custom food' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page).toHaveURL(/\/food\/library\/foods$/);
    expect(new URL(page.url()).hostname).toBe('localhost');
  });

  test('archiving reaches another open page without a reload, and Undo brings the food back', async ({
    context,
    page,
  }) => {
    await seedRecords(page, { customFoods: [customFoodRecord({ name: 'Zorblat granola' })] });
    const search = await context.newPage();
    await search.goto(`/food/${today}/add`);
    const box = search.getByRole('searchbox', { name: 'Search foods' });
    await expect(box).toBeVisible({ timeout: 15_000 });
    await box.fill('zorblat');
    const hit = search.getByRole('button', { name: /Zorblat granola/ });
    await expect(hit.first()).toBeVisible({ timeout: 20_000 });

    await openLibrary(page, 'foods');
    await page
      .getByRole('list', { name: 'Foods' })
      .getByRole('button', { name: /^Zorblat granola/ })
      .click();
    await page.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(toast(page, 'Archived Zorblat granola. Press Undo to restore.')).toBeVisible();
    // The open search page keeps its results until the next search; the worker's index must already be fresh.
    await expect(async () => {
      await box.fill('');
      await box.fill('zorblat');
      await expect(hit).toHaveCount(0, { timeout: 1_500 });
    }).toPass({ timeout: 20_000 });

    await pressUndo(page);
    await expect(async () => {
      await box.fill('');
      await box.fill('zorblat');
      await expect(hit.first()).toBeVisible({ timeout: 1_500 });
    }).toPass({ timeout: 20_000 });
  });
});
