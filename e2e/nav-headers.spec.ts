import type { Locator, Page } from '@playwright/test';
import { OATS, diaryEntry, localDay, shiftDay } from './fixtures/nutrition/records';
import { toast } from './fixtures/nutrition/toast';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * NAV-A (batch 16, NAV-1 P1, P8 and Q4-BUG-3): the phone header actions on Food, the Settings gear and the
 * Account & Sync badge link on More, and the sync popover returning focus to its trigger on Escape.
 * Every test sets its own viewport, so each one runs the same way on desktop-chromium and iphone-webkit.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

async function openFood(page: Page): Promise<Locator> {
  await page.goto(`/food/${today}`);
  await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
    timeout: 15_000,
  });
  return page.locator('main header').getByRole('group', { name: 'Log food' });
}

async function openMore(page: Page): Promise<void> {
  await page.goto('/more');
  await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible({
    timeout: 15_000,
  });
}

/** The tabs whose phone title row carries the P9 "+", with their page titles. */
const PLUS_TABS = { '/train': 'Train', '/progress': 'Progress', '/more': 'More' } as const;
type PlusTab = keyof typeof PLUS_TABS;

async function openTab(page: Page, path: PlusTab): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: PLUS_TABS[path] })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('NAV-A P1: phone Food header actions', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize(PHONE);
  });

  test('scan is 1 tap from Food, with no scrolling', async ({ page }) => {
    const header = await openFood(page);
    const scan = header.getByRole('button', { name: 'Scan', exact: true });
    await expect(scan).toBeInViewport();
    await scan.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/scan`));
    await expect(page.getByTestId('scan-page')).toBeVisible({ timeout: 20_000 });
  });

  test('a recent food is 2 taps from Food: + Add, then the row', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: shiftDay(today, -1), grams: 60 })],
    });
    const header = await openFood(page);
    const add = header.getByRole('button', { name: 'Add food', exact: true });
    await expect(add).toBeInViewport();
    // Tap 1: + Add opens Add Food on the Recent tab.
    await add.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=recent`));
    const recent = page.getByRole('list', { name: 'Recent foods' });
    await expect(recent).toBeVisible({ timeout: 15_000 });
    // Tap 2: the row's + logs yesterday's serving.
    await recent.getByRole('button', { name: new RegExp(`^Log 60 grams ${OATS.name}`) }).click();
    await expect(toast(page, new RegExp(`^Added ${OATS.name} to `))).toBeVisible();
  });

  test('quick add is 2 taps from Food: Quick add, then Add', async ({ page }) => {
    const header = await openFood(page);
    const quick = header.getByRole('button', { name: 'Quick add', exact: true });
    await expect(quick).toBeInViewport();
    // Tap 1: Quick add opens the Quick add form.
    await quick.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=quick`));
    const form = page.getByRole('form', { name: 'Quick add' });
    await expect(form).toBeVisible({ timeout: 15_000 });
    await form.getByRole('textbox', { name: /^Calories/ }).fill('250');
    // Tap 2: Add to <meal>.
    await form.getByRole('button', { name: /^Add to / }).click();
    await expect(toast(page, /^Added .+ to /)).toBeVisible();
  });

  test('the per-meal + stays, and the old phone buttons under the summary are gone', async ({
    page,
  }) => {
    await seedRecords(page, { diaryEntries: [diaryEntry(OATS, { day: today, grams: 40 })] });
    await openFood(page);
    await expect(page.getByRole('button', { name: /^Add food to / }).first()).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('button', { name: 'Scan', exact: true }),
    ).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Quick', exact: true })).toHaveCount(0);
  });
});

test.describe('NAV-A P8: More title row', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('on the phone the gear opens Settings in 1 tap and the badge links to Account & Sync', async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await openMore(page);
    const header = page.locator('main header');
    const gear = header.getByRole('link', { name: 'Settings', exact: true });
    await expect(gear).toBeVisible();
    await gear.click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    await openMore(page);
    const badge = header.getByRole('link', { name: /^Sync status: .+, Account and Sync$/ });
    await expect(badge).toBeVisible();
    await expect(header.getByRole('button', { name: /^Sync status/ })).toHaveCount(0);
    await badge.click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/ })).toBeVisible({
      timeout: 15_000,
    });
  });

  test('on desktop the title row has no gear and the sidebar badge keeps its popover', async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    await openMore(page);
    await expect(
      page.locator('main header').getByRole('link', { name: 'Settings', exact: true }),
    ).toBeHidden();
    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    const badge = sidebar.getByRole('button', { name: /^Sync status:/ });
    await badge.click();
    await expect(page.getByRole('dialog', { name: 'Sync status details' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Sync status details' })).toBeHidden();
  });
});

test.describe('NAV-A Q4-BUG-3: the sync popover returns focus on Escape', () => {
  for (const [label, size, path] of [
    ['desktop sidebar', DESKTOP, '/today'],
    ['phone Today header', PHONE, '/today'],
  ] as const) {
    for (const opener of ['keyboard', 'pointer'] as const) {
      test(`${label}, ${opener}: Escape closes the popover and focuses the badge`, async ({
        page,
      }) => {
        test.setTimeout(60_000);
        await page.setViewportSize(size);
        await page.goto(path);
        const scope =
          size === DESKTOP
            ? page.getByRole('complementary', { name: 'Sidebar navigation' })
            : page.locator('main header');
        const badge = scope.getByRole('button', { name: /^Sync status:/ });
        await expect(badge).toBeVisible({ timeout: 15_000 });
        if (opener === 'keyboard') {
          await badge.focus();
          await page.keyboard.press('Enter');
        } else {
          // Safari does not focus a button on click or tap, so this path cannot lean on the browser.
          await badge.click();
        }
        const dialog = page.getByRole('dialog', { name: 'Sync status details' });
        await expect(dialog).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(badge).toBeFocused();
      });
    }
  }
});

test.describe('NAV-A fit: the phone title rows at 320 px with 200% text', () => {
  // The title-row controls of each header: Food's three P1 actions; More's badge, gear and P9 "+"; the P9 "+" on
  // Train and on the Progress overview.
  const EXPECTED_CONTROLS = { '/food': 3, '/more': 3, '/train': 1, '/progress': 1 } as const;
  for (const path of ['/food', '/more', '/train', '/progress'] as const) {
    test(`${path} title row fits: no overflow, no overlap, 44 px targets`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 320, height: 568 });
      if (path === '/food') await openFood(page);
      else await openTab(page, path);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );
      const m = await page.locator('main header').evaluate((header) => {
        const slot = header.querySelector<HTMLElement>('[data-header-status]');
        const h1 = header.querySelector('h1');
        const hr = h1?.getBoundingClientRect();
        const controls = slot ? [...slot.querySelectorAll<HTMLElement>('a, button')] : [];
        const viewport = document.documentElement.clientWidth;
        return {
          controls: controls.map((el) => {
            const r = el.getBoundingClientRect();
            return {
              name: el.getAttribute('aria-label') ?? el.textContent.trim(),
              width: r.width,
              height: r.height,
              inView: r.left >= -0.5 && r.right <= viewport + 0.5,
              overlapsTitle: hr
                ? r.left < hr.right && r.right > hr.left && r.top < hr.bottom && r.bottom > hr.top
                : true,
            };
          }),
          // Page-level overflow is not measured: the Food macro rows overflow at 200% on their own (pre-existing).
          headerOverflow: header.scrollWidth - header.clientWidth,
          h1Clipped: h1 ? h1.scrollWidth > h1.clientWidth : true,
        };
      });
      const expected = EXPECTED_CONTROLS[path];
      expect(m.controls, `${path}: header actions`).toHaveLength(expected);
      for (const c of m.controls) {
        expect.soft(c.inView, `${path}: ${c.name} inside the viewport`).toBe(true);
        expect.soft(c.overlapsTitle, `${path}: ${c.name} clear of the title`).toBe(false);
        expect.soft(c.width, `${path}: ${c.name} width`).toBeGreaterThanOrEqual(44);
        expect.soft(c.height, `${path}: ${c.name} height`).toBeGreaterThanOrEqual(44);
      }
      expect.soft(m.headerOverflow, `${path}: header horizontal overflow`).toBeLessThanOrEqual(0);
      expect.soft(m.h1Clipped, `${path}: title not clipped`).toBe(false);
    });
  }
});

test.describe('NAV-A P9: the phone "+" and its Add sheet on Train, Progress and More', () => {
  const plus = (page: Page) =>
    page.locator('main header').getByRole('button', { name: 'Add', exact: true });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'Add' });

  test.beforeEach(async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(PHONE);
  });

  for (const path of Object.keys(PLUS_TABS) as PlusTab[]) {
    test(`${path}: the "+" opens the Add sheet with Today's quick actions, then the other add actions`, async ({
      page,
    }) => {
      await page.goto('/today');
      const todayGroup = page.getByRole('group', { name: 'Quick actions' });
      await expect(todayGroup.getByRole('button').first()).toBeVisible({ timeout: 15_000 });
      const todayNames = await todayGroup.getByRole('button').allTextContents();
      expect(todayNames.length).toBeGreaterThanOrEqual(5);

      await openTab(page, path);
      const button = plus(page);
      await expect(button).toBeInViewport();
      await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
      await expect(button).toHaveAttribute('aria-expanded', 'false');
      const box = await button.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);

      await button.click();
      const dialog = sheet(page);
      await expect(dialog).toBeVisible({ timeout: 15_000 });
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await expect(dialog.getByRole('heading', { name: 'Add', exact: true })).toBeVisible();
      const sheetGroup = dialog.getByRole('group', { name: 'Quick actions' });
      expect(await sheetGroup.getByRole('button').allTextContents()).toEqual(todayNames);
      const moreNames = (
        await dialog
          .getByRole('group', { name: 'More to log' })
          .getByRole('button')
          .allTextContents()
      ).filter((name) => name !== 'Weekly check-in');
      expect(moreNames).toEqual(['Log measurement', 'Add progress photo']);
      for (const row of await dialog.getByRole('button').all()) {
        const rowBox = await row.boundingBox();
        expect.soft(rowBox?.height ?? 0, `row height`).toBeGreaterThanOrEqual(44);
      }
    });

    // One test per action, so each test loads the page once. A page.goto between actions could cancel the last
    // page's late loads (the scanner's wasm, idle chunk loads), which WebKit logs as console errors.
    // `opens`: the dialog the action opens on arrival (/body drops `?sheet=weight` once its sheet is open).
    const actions: readonly { name: string; lands: RegExp; opens?: string; testId?: string }[] = [
      { name: 'Log food', lands: new RegExp(`/food/${today}/add\\?.*tab=recent`) },
      { name: 'Scan barcode', lands: new RegExp(`/food/${today}/scan`), testId: 'scan-page' },
      { name: 'Quick add', lands: new RegExp(`/food/${today}/add\\?.*tab=quick`) },
      { name: 'Log weight', lands: /\/body(\?|$)/, opens: 'Log weigh-in' },
      { name: 'Start workout', lands: /\/train(\/workout\/[^/?]+|\?start=1)/ },
    ];
    for (const action of actions) {
      test(`${path}: ${action.name} is 2 taps from the tab through the "+"`, async ({ page }) => {
        await openTab(page, path);
        let taps = 0;
        await plus(page).click();
        taps += 1;
        const dialog = sheet(page);
        await expect(dialog).toBeVisible({ timeout: 15_000 });
        await dialog.getByRole('button', { name: action.name, exact: true }).click();
        taps += 1;
        // Picking an action closes the sheet first.
        await expect(dialog).toBeHidden();
        await expect(page).toHaveURL(action.lands, { timeout: 15_000 });
        if (action.opens) {
          await expect(page.getByRole('dialog', { name: action.opens })).toBeVisible({
            timeout: 15_000,
          });
        }
        if (action.testId) {
          await expect(page.getByTestId(action.testId)).toBeVisible({ timeout: 20_000 });
        }
        expect(taps).toBe(2);
      });
    }
  }

  test('keyboard: Enter opens the sheet, Tab stays inside, Escape closes it and focuses the "+"', async ({
    page,
  }) => {
    await openTab(page, '/more');
    const button = plus(page);
    await button.focus();
    await page.keyboard.press('Enter');
    const dialog = sheet(page);
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await expect
      .poll(() => dialog.evaluate((el) => el.contains(document.activeElement)))
      .toBe(true);
    const buttons = await dialog.getByRole('button').count();
    for (let i = 0; i < buttons + 2; i += 1) {
      await page.keyboard.press('Tab');
      expect(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
        `focus inside after ${String(i + 1)} Tab presses`,
      ).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  test('the Close button closes the sheet and focuses the "+"', async ({ page }) => {
    await openTab(page, '/train');
    const button = plus(page);
    await button.click();
    const dialog = sheet(page);
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await dialog.getByRole('button', { name: 'Close Add' }).click();
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
  });

  test('no "+" on Today or Food, and none in the desktop title rows', async ({ page }) => {
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('group', { name: 'Quick actions' })).toBeVisible();
    await expect(page.locator('[data-phone-add]')).toHaveCount(0);

    const food = await openFood(page);
    await expect(food.getByRole('button', { name: 'Add food', exact: true })).toBeVisible();
    await expect(page.locator('[data-phone-add]')).toHaveCount(0);
    await expect(plus(page)).toHaveCount(0);

    await page.setViewportSize(DESKTOP);
    for (const path of Object.keys(PLUS_TABS) as PlusTab[]) {
      await openTab(page, path);
      await expect(plus(page), `${path}: no "+" on desktop`).toBeHidden();
      const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
      await expect(sidebar.getByRole('button', { name: /Add/ }).first()).toBeVisible();
    }
  });

  test('the sheet fits 320 px with 200% text: no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openTab(page, '/progress');
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await plus(page).click();
    const dialog = sheet(page);
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    const m = await dialog.evaluate((el) => {
      const viewport = document.documentElement.clientWidth;
      const overflowing = [...el.querySelectorAll<HTMLElement>('*')].filter(
        (child) =>
          child.scrollWidth > child.clientWidth + 1 &&
          getComputedStyle(child).overflowX !== 'visible',
      );
      const r = el.getBoundingClientRect();
      return {
        sideways: el.scrollWidth - el.clientWidth,
        inView: r.left >= -0.5 && r.right <= viewport + 0.5,
        scrollers: overflowing.length,
        page: document.documentElement.scrollWidth - viewport,
      };
    });
    expect.soft(m.sideways, 'sheet sideways scroll').toBeLessThanOrEqual(0);
    expect.soft(m.inView, 'sheet inside the viewport').toBe(true);
    expect.soft(m.scrollers, 'scrolling boxes inside the sheet').toBe(0);
    expect.soft(m.page, 'page sideways scroll').toBeLessThanOrEqual(0);
  });
});
