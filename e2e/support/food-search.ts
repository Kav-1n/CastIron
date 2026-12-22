import type { Page } from '@playwright/test';
import { expect } from './test';

/**
 * Waits for Add Food's local search answer to be final before pressing the Open Food Facts button
 * underneath it. An answer given while the food database loads sits under the "Food database is
 * loading…" banner and is replaced once it is ready, so only an answer without the banner is final
 * (FIX-SEARCH-STALE, TEST-FD9-TYPE).
 */
export async function waitForLocalFoodSearch(page: Page): Promise<void> {
  await expect(page.getByText('Food database is loading')).toBeHidden({ timeout: 60_000 });
  await expect(
    page
      .getByRole('list', { name: 'Search results' })
      .or(page.getByRole('heading', { name: /^No local matches/ })),
  ).toBeVisible({ timeout: 20_000 });
}
