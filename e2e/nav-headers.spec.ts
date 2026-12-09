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

test.describe('NAV-A fit: both headers at 320 px with 200% text', () => {
  for (const path of ['/food', '/more'] as const) {
    test(`${path} title row fits: no overflow, no overlap, 44 px targets`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: 320, height: 568 });
      if (path === '/food') await openFood(page);
      else await openMore(page);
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
      const expected = path === '/food' ? 3 : 2;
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
