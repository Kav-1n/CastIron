import type { Page } from '@playwright/test';
import { OATS, diaryEntry, localDay, shiftDay } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: Add Food (`/food/$day/add`) on every project: logging a recent food from Today in three taps (NU-2), and
 * natural-text multi-add with a correction in the review list, matched offline on the search worker (NU-2).
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

const today = localDay();

async function openToday(page: Page): Promise<void> {
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
}

test.describe('Add food', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[FD-10] logs a recent food from Today in three taps', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: shiftDay(today, -1), grams: 60 })],
    });
    await openToday(page);

    // Tap 1: Log food on the Nutrition card opens Add Food on the Recent tab.
    await page.getByTestId('nutrition-card').getByRole('button', { name: 'Log food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?tab=recent`));
    const recent = page.getByRole('list', { name: 'Recent foods' });
    await expect(recent).toBeVisible({ timeout: 15_000 });
    await expectAxeClean(page);

    // Tap 2: the row's + logs the usual serving (60 g, from yesterday) at once, with Undo.
    await recent.getByRole('button', { name: new RegExp(`^Log 60 grams ${OATS.name}`) }).click();
    await expect(toast(page, new RegExp(`^Added ${OATS.name} to `))).toBeVisible();

    // Tap 3: close Add Food; today's diary has the entry.
    await page.getByRole('button', { name: 'Close Add food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${OATS.name}\\b.*\\b60 g\\b`) }),
    ).toBeVisible();
  });

  test('[FD-8] multi-add matches typed lines and takes a correction', async ({ page }) => {
    await page.goto(`/food/${today}/add`);
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
      timeout: 15_000,
    });

    await page.getByRole('button', { name: 'Add several at once' }).click();
    await page.getByRole('textbox', { name: 'Foods' }).fill('120 g bananas\n100 g zzqqxxj');
    await page.getByRole('button', { name: 'Review' }).click();

    const review = page.getByRole('list', { name: 'Foods to review' });
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(review.getByText(/^Bananas/)).toBeVisible();
    const second = page.getByRole('textbox', { name: 'Line 2' });
    await expect(second).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: /^Add all \(1\)/ })).toBeEnabled();
    await expectAxeClean(page);

    // Correct line 2; leaving the field re-matches only that line.
    await second.fill('100 g spinach');
    await second.press('Tab');
    await expect(review.getByText(/^Spinach/)).toBeVisible();
    await expect(second).not.toHaveAttribute('aria-invalid', 'true');

    await page.getByRole('button', { name: /^Add all \(2\)/ }).click();
    await expect(toast(page, /^Added 2 foods to /)).toBeVisible();

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('button', { name: /^Edit Bananas/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: /^Edit Spinach/ })).toBeVisible();
  });

  test('[Q3-2-9][Q3-2-17] persistent search from Recent works in one step, offers Create custom food on no-results, and Multi-Add resolves 200 ml milk and 1 banana', async ({
    page,
  }) => {
    await page.goto(`/food/${today}/add?tab=recent`);
    // Q3-2-9: Search foods is pinned above the tabs so searching from Recent needs no tab-switch tap.
    const search = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(search).toBeVisible({ timeout: 15_000 });
    await search.fill('zzqqxxj');
    await expect(page.getByRole('heading', { name: /No local matches/ })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('button', { name: 'Create custom food' })).toBeVisible();

    // Q3-2-17: Multi-Add resolves 200 ml milk and 1 banana cleanly without unit-mismatch failure.
    await page.goto(`/food/${today}/add?tab=quick`);
    await page.getByRole('radio', { name: 'Multi-Add' }).click();
    await page.getByRole('textbox', { name: 'Foods' }).fill('80 g oats\n200 ml milk\n1 banana');
    await page.getByRole('button', { name: 'Review' }).click();
    const review = page.getByRole('list', { name: 'Foods to review' });
    await expect(review).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Add all \(3\)/ })).toBeEnabled({
      timeout: 15_000,
    });
    await expect(review).not.toContainText(/1 cup, mashed/i);
  });
});
