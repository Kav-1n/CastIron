import type { Locator } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { EX, sessions, settingsRow } from './fixtures/progress/records';
import { VIEWPORTS, waitForCatalogReady } from './fixtures/progress/page';

/** The table row whose row header is `muscle` (a row's accessible name is empty, its header carries the name). */
function muscleRow(table: Locator, muscle: string): Locator {
  return table
    .getByRole('row')
    .filter({ has: table.page().getByRole('rowheader', { name: muscle, exact: true }) });
}

/**
 * B7b: volume and freshness. [PR-3] a secondary mover counts half a set (fractional weekly volume); the freshness view
 * is labelled an estimate, and a per-muscle reset to 100% can be undone. Sessions are logged today so they fall in the
 * current week whatever day the suite runs.
 */

for (const viewport of VIEWPORTS) {
  test.describe(`Volume & Freshness at ${viewport.name}px (PR-3)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-3] fractional weekly volume per muscle, with a labelled muscle map', async ({
      page,
    }) => {
      test.slow();
      const bench = sessions([{ ago: 0, exerciseId: EX.bench, weightKg: 100, reps: 5, sets: 3 }]);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        workouts: bench.workouts,
        sets: bench.sets,
      });
      await page.goto('/progress/volume');
      await waitForCatalogReady(page);

      await expect(page.getByTestId('volume-week')).toHaveText('This week');
      await expect(page.getByTestId('volume-summary')).toContainText('hard sets', {
        timeout: 20_000,
      });
      const table = page.getByRole('grid', { name: 'Hard sets and freshness by muscle' });
      // 3 bench sets: chest 3, and the secondary movers (shoulders, triceps) a half set each, so 1.5.
      await expect(muscleRow(table, 'Chest')).toContainText('3 sets');
      await expect(muscleRow(table, 'Triceps')).toContainText('1.5 sets');
      await expect(muscleRow(table, 'Shoulders')).toContainText('1.5 sets');
      await expect(page.getByTestId('volume-map')).toBeVisible();
      await expect(page.getByTestId('volume-legend')).toContainText('6 to 10 sets');
      await expect(page.getByText('Target band: 6–20 hard sets')).toBeVisible();

      // The map follows the table: keyboard focus on a row lights that muscle on the map (focus ring stroke).
      const chestShape = page
        .getByTestId('volume-map')
        .locator('g[data-muscle="chest"] path')
        .first();
      await expect(chestShape).not.toHaveAttribute('stroke', 'var(--focus-ring)');
      await muscleRow(table, 'Chest').focus();
      await expect(chestShape).toHaveAttribute('stroke', 'var(--focus-ring)');
      await muscleRow(table, 'Triceps').focus();
      await expect(chestShape).not.toHaveAttribute('stroke', 'var(--focus-ring)');

      // Both week controls are disabled: there is nothing before the first logged week, and no future week.
      await expect(page.getByRole('button', { name: 'Next week' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Previous week' })).toBeDisabled();
      await expectNoAxeViolations(page);
    });

    test('[PR-3] freshness is an estimate, and a reset to 100% can be undone', async ({ page }) => {
      test.slow();
      const bench = sessions([{ ago: 0, exerciseId: EX.bench, weightKg: 100, reps: 5, sets: 4 }]);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        workouts: bench.workouts,
        sets: bench.sets,
      });
      await page.goto('/progress/volume?mode=freshness');
      await waitForCatalogReady(page);

      await expect(page.getByText('Estimated freshness', { exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText('Estimated recovery', { exact: false })).toBeVisible();
      const table = page.getByRole('grid', { name: 'Estimated freshness by muscle' });
      const chestRow = muscleRow(table, 'Chest');
      await expect(chestRow).toContainText('% fresh (est.)');
      await expect(chestRow).not.toContainText('100% fresh');

      await page.getByRole('button', { name: 'Reset to 100%: Chest', exact: true }).click();
      // The Undo is a toast (an action toast outlives the 5 s default), not an inline status block.
      const toast = page.locator('[data-toast-variant="undo"]');
      await expect(toast).toContainText('Reset Chest to 100% fresh');
      await expect(chestRow).toContainText('100% fresh (est.)');

      await toast.getByRole('button', { name: 'Undo' }).click();
      await expect(chestRow).not.toContainText('100% fresh');
      await expect(page.getByText('Restored your previous freshness').first()).toBeAttached();

      // A reset survives a reload (it is stored in settings), and no set was written.
      await page.getByRole('button', { name: 'Reset to 100%: Chest', exact: true }).click();
      await expect(chestRow).toContainText('100% fresh (est.)');
      await page.reload();
      await expect(
        page
          .getByRole('grid', { name: 'Estimated freshness by muscle' })
          .getByRole('row')
          .filter({ has: page.getByRole('rowheader', { name: 'Chest', exact: true }) }),
      ).toContainText('100% fresh (est.)', { timeout: 20_000 });
      await expectNoAxeViolations(page);
    });
  });
}

test('[PR-3] the mode switch is keyboard operable and a hand-edited ?week= or ?mode= never crashes', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, { settings: [settingsRow({ sex: 'male' })] });
  await page.goto('/progress/volume');
  await waitForCatalogReady(page);
  await expect(page.getByTestId('volume-summary')).toBeVisible({ timeout: 20_000 });
  const weekly = page.getByRole('radio', { name: 'Weekly volume' });
  await weekly.focus();
  // Arrow keys move focus along the segmented control; Space selects.
  await page.keyboard.press('ArrowRight');
  const freshness = page.getByRole('radio', { name: 'Freshness (est.)' });
  await expect(freshness).toBeFocused();
  await page.keyboard.press('Space');
  await expect(freshness).toBeChecked();
  await expect(page).toHaveURL(/mode=freshness/);

  for (const search of [
    `?week=${'9'.repeat(4000)}`,
    '?week=2999-01-01',
    '?week=not-a-day',
    '?mode=sideways',
    `?mode=${'m'.repeat(2000)}`,
  ]) {
    await page.goto(`/progress/volume${search}`);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByTestId('volume-map')).toBeVisible({ timeout: 20_000 });
  }
});
