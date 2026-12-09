import type { Page } from '@playwright/test';
import { expect } from './test';

/**
 * Finishes the active workout from the logger and ends with the "Workout complete" summary sheet open.
 *
 * Finish stays one tap for a fully logged workout. When planned working sets are still undone the logger asks
 * first ("Finish with N sets undone?", Q3-3-4); this helper confirms that guard with "Finish workout". Specs that
 * test the guard itself (training-logger.spec.ts, Q3F-3a) drive it directly instead.
 */
export async function finishWorkout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  const guard = page.getByRole('alertdialog', { name: /^Finish with \d+ sets? undone\?$/ });
  const summary = page.getByRole('dialog', { name: 'Workout complete' });
  await expect(guard.or(summary).first()).toBeVisible({ timeout: 15_000 });
  if (await guard.isVisible()) {
    await guard.getByRole('button', { name: 'Finish workout' }).click();
  }
  await expect(summary).toBeVisible({ timeout: 15_000 });
}
