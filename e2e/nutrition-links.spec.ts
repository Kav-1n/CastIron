import type { Page } from '@playwright/test';
import { localDay, shiftDay } from './fixtures/nutrition/records';
import { expect, test } from './support/test';

/**
 * B5a fix round, item 17: hand-edited `/food` links. TanStack Router merges the raw URL search into every route's
 * search, so these check that the pages read only what the route parsers accept: an off-site or protocol-relative
 * `returnTo` is ignored (Close goes back to the day), an unknown `tab` or `mode` falls back to the default, and an
 * over-long query is cut to 200 characters.
 */

// No service worker, so every navigation reaches the dev server the same way in every project.
test.use({ serviceWorkers: 'block' });

const today = localDay();
const diaryUrl = new RegExp(`/food/${today}$`);

async function openAdd(page: Page, query: string): Promise<void> {
  await page.goto(`/food/${today}/add${query}`);
  await expect(page.getByRole('heading', { name: /^Add to / })).toBeVisible({ timeout: 15_000 });
}

async function close(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Close Add food' }).click();
}

test.describe('Hand-edited food links', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[NU-1] Add food ignores an off-site returnTo and an unknown tab, and caps a long query', async ({
    page,
  }) => {
    const long = 'x'.repeat(300);
    await openAdd(page, `?returnTo=${encodeURIComponent('https://evil.example')}&tab=x&q=${long}`);
    await expect(page.getByRole('tab', { name: 'Search', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toHaveValue(
      'x'.repeat(200),
    );
    await close(page);
    await expect(page).toHaveURL(diaryUrl);
  });

  test('[NU-1] Add food ignores a protocol-relative returnTo', async ({ page }) => {
    await openAdd(page, `?returnTo=${encodeURIComponent('//evil.example')}`);
    await close(page);
    await expect(page).toHaveURL(diaryUrl);
  });

  test('[NU-1] Add food still honours a same-app returnTo', async ({ page }) => {
    const yesterday = shiftDay(today, -1);
    await openAdd(page, `?returnTo=${encodeURIComponent(`/food/${yesterday}`)}`);
    await close(page);
    await expect(page).toHaveURL(new RegExp(`/food/${yesterday}$`));
  });

  test('[NU-1] the diary ignores an unknown mode and keeps a known one', async ({ page }) => {
    await page.goto(`/food/${today}?mode=grid`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole('radio', { name: 'Sections' })).toBeChecked();
    await page.goto(`/food/${today}?mode=timeline`);
    await expect(page.getByRole('radio', { name: 'Timeline' })).toBeChecked({ timeout: 15_000 });
  });
});
