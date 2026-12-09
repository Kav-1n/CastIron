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
      await expect(page.getByTestId('library-editor')).toBeVisible({ timeout: 15_000 });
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

    test(`[WB-2] Numbers-light shows no energy values or units anywhere in the library${size}`, async ({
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
      const editorHeadingLevel = (page.viewportSize()?.width ?? 1280) < 1024 ? 1 : 2;
      await expect(
        page.getByRole('heading', { level: editorHeadingLevel, name: 'New custom food' }),
      ).toBeVisible();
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

  test('[FD-4] every editor title reads whole and sits on its own row under Back and Save', async ({
    page,
  }, info) => {
    await seedAll(page);
    const editors = [
      {
        tab: 'foods',
        title: 'New custom food',
        stored: 'Zorblat granola',
        backAria: 'Back to Custom foods',
      },
      {
        tab: 'recipes',
        title: 'New recipe',
        stored: 'Zorblat loaf',
        backAria: 'Back to Recipes',
      },
      {
        tab: 'meals',
        title: 'New saved meal',
        stored: 'Zorblat lunch',
        backAria: 'Back to Saved meals',
      },
    ] as const;
    const WIDE = 480; // 30rem: from here the labelled back link, title and Save share one row.

    for (const editor of editors) {
      for (const stored of [false, true]) {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`/food/library/${editor.tab}`);
        await waitForLibrary(page);
        if (stored) {
          await page
            .getByRole('list', { name: TAB_NAMES[editor.tab] })
            .getByRole('button', { name: new RegExp(`^${editor.stored}`) })
            .click();
        } else {
          await page.goto(`/food/library/${editor.tab}/new`);
        }
        const title = stored ? editor.stored : editor.title;
        await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible({
          timeout: 15_000,
        });
        for (const width of [320, 360, 390, 415, 479, 480, 768]) {
          await page.setViewportSize({ width, height: 640 });
          const head = await readHeader(page, editor.backAria);
          const where = `${title} at ${String(width)} px`;
          expect(head.wholeWords, `${where}: no word is broken across lines`).toBe(true);
          expect(head.clamp, `${where}: the title clamps at two lines`).toBe('2');
          expect(head.order, `${where}: reading order is Back, title, Save`).toEqual([
            'back',
            'title',
            'save',
          ]);
          expect(head.back.height, where).toBeGreaterThanOrEqual(44);
          expect(head.save.height, where).toBeGreaterThanOrEqual(44);
          expect(head.save.width, where).toBeGreaterThanOrEqual(44);
          expect(head.back.left, `${where}: Back is on the left`).toBeLessThan(head.save.left);
          expect(head.title.lines, `${where}: at most two lines`).toBeLessThanOrEqual(2);
          if (width < WIDE) {
            expect(head.title.top, `${where}: the title is on its own row`).toBeGreaterThanOrEqual(
              Math.max(head.back.bottom, head.save.bottom) - 1,
            );
            expect(
              head.title.width,
              `${where}: the title row is full width`,
            ).toBeGreaterThanOrEqual(width - 32 - 2);
            expect(head.save.right, `${where}: Save is at the right edge`).toBeGreaterThanOrEqual(
              width - 16 - 2,
            );
          } else {
            expect(head.title.top, `${where}: the title shares the row`).toBeLessThan(
              head.back.bottom,
            );
            expect(head.title.left, where).toBeGreaterThan(head.back.right);
            expect(head.title.right, where).toBeLessThanOrEqual(head.save.left + 1);
            expect(head.title.lines, `${where}: one line beside the buttons`).toBe(1);
          }
        }
        if (!stored) {
          for (const width of [320, 390]) {
            await page.setViewportSize({ width, height: 640 });
            await shot(page, info, `editor-header-${editor.tab}`, 'B5b-2-fix');
          }
        }
      }
    }
  });
});

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly height: number;
}

/** The sticky editor header as geometry: Back, the title, Save, whether each word of the title is on one line. */
async function readHeader(page: Page, backAriaLabel: string) {
  return page.evaluate((aria) => {
    const header = document.querySelector('[data-testid="library-editor"] header');
    const title = header?.querySelector('h1');
    const back = header?.querySelector(`a[aria-label="${aria}"]`);
    const save = header?.querySelector('button[type="submit"]');
    if (!header || !title || !back || !save) throw new Error('editor header not found');
    const box = (element: Element): Box => {
      const r = element.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      };
    };
    const text = title.firstChild;
    let wholeWords = true;
    const tops = new Set<number>();
    if (text) {
      for (const match of (text.textContent ?? '').matchAll(/\S+/gu)) {
        const range = document.createRange();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const wordTops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
        if (wordTops.size > 1) wholeWords = false;
        for (const r of range.getClientRects()) tops.add(Math.round(r.top));
      }
    }
    const order = [
      ['back', back],
      ['title', title],
      ['save', save],
    ]
      .sort((a, b) =>
        (a[1] as Element).compareDocumentPosition(b[1] as Element) &
        Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      )
      .map((entry) => entry[0] as string);
    return {
      wholeWords,
      clamp: getComputedStyle(title).getPropertyValue('-webkit-line-clamp'),
      order,
      back: box(back),
      save: box(save),
      title: { ...box(title), lines: tops.size },
    };
  }, backAriaLabel);
}
