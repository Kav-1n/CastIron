import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  BENCH_PROGRESSION,
  EX,
  NAME,
  sessions,
  settingsRow,
  weighIn,
} from './fixtures/progress/records';
import { VIEWPORTS, waitForCatalogReady } from './fixtures/progress/page';

/**
 * B7b: the exercise history screen. [PR-2] the "Full history" link in the exercise's History & PRs card opens
 * `/progress/exercise/$id`; the metric and range switches change the chart and are kept in the URL; a session row
 * opens its workout in `/train/workout/$id`.
 */

const BENCH_PATH = `/progress/exercise/${encodeURIComponent(EX.bench)}`;

for (const viewport of VIEWPORTS) {
  test.describe(`Exercise history at ${viewport.name}px (PR-2)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-2] Full history link, records, metric and range switches, and the workout link', async ({
      page,
    }) => {
      test.slow();
      const bench = sessions(BENCH_PROGRESSION);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        bodyMetrics: [weighIn(-30, 80)],
        workouts: bench.workouts,
        sets: bench.sets,
      });

      await page.goto(`/train/exercises/${encodeURIComponent(EX.bench)}`);
      await waitForCatalogReady(page);
      const link = page.getByRole('link', { name: 'Full history' });
      await expect(link).toBeVisible({ timeout: 20_000 });
      await link.click();
      await expect(page).toHaveURL(
        new RegExp(`${BENCH_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
      );
      await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible();

      // Personal records and the best-load-per-rep-count disclosure.
      await expect(page.getByTestId('exercise-records')).toContainText('Best e1RM');
      await expect(page.getByTestId('exercise-records')).toContainText('Heaviest set');
      await expect(page.getByTestId('rep-maxes')).toBeVisible();

      // The metric switch drives the chart title and the URL.
      await expect(page.getByRole('heading', { name: 'e1RM over time' })).toBeVisible();
      await page.getByRole('radio', { name: 'Top set' }).click();
      await expect(page.getByRole('heading', { name: 'Top set over time' })).toBeVisible();
      await expect(page).toHaveURL(/metric=topSet/);
      await page.getByRole('radio', { name: 'Volume' }).click();
      await expect(page.getByRole('heading', { name: 'Volume over time' })).toBeVisible();

      // The range switch is kept in the URL, and a reload keeps both.
      await page.getByRole('radio', { name: '3M' }).click();
      await expect(page).toHaveURL(/range=3m/);
      await page.reload();
      await expect(page.getByRole('heading', { name: 'Volume over time' })).toBeVisible();
      await expect(page.getByRole('radio', { name: '3M' })).toBeChecked();

      // Five sessions, newest first, and each opens its workout.
      const table = page.getByRole('grid', { name: 'Sessions' });
      await expect(table.getByRole('row')).toHaveCount(6);
      await page.getByRole('link', { name: 'Open workout Bench E' }).click();
      await expect(page).toHaveURL(new RegExp(`/train/workout/${bench.ids[4] ?? ''}$`));
    });

    test('[PR-2] the chart has a summary and a keyboard-reachable data table, and passes axe', async ({
      page,
    }) => {
      test.slow();
      const bench = sessions(BENCH_PROGRESSION);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        bodyMetrics: [weighIn(-30, 80)],
        workouts: bench.workouts,
        sets: bench.sets,
      });
      await page.goto(BENCH_PATH);
      await waitForCatalogReady(page);
      await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(/across 5 sessions/)).toBeVisible();
      const toggle = page.getByRole('button', { name: /show data table/i }).first();
      await toggle.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('grid', { name: /e1RM over time data table/i })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });
}

test('[PR-2] an exercise with no sessions and an unknown id show a plain state, not a crash', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, { settings: [settingsRow({ sex: 'male' })] });
  await page.goto(`/progress/exercise/${encodeURIComponent(EX.squat)}`);
  await waitForCatalogReady(page);
  await expect(page.getByText('No completed sessions yet')).toBeVisible({ timeout: 20_000 });

  await page.goto(`/progress/exercise/custom:${'z'.repeat(500)}`);
  await expect(page.getByRole('main')).toBeVisible();
  await page.goto('/progress/exercise/not-a-real-id');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Exercise not found' })).toBeVisible({
    timeout: 20_000,
  });
  await page.goto(`${BENCH_PATH}?metric=bogus&range=${'x'.repeat(3000)}`);
  await expect(page.getByRole('heading', { level: 1, name: NAME.bench })).toBeVisible({
    timeout: 20_000,
  });
});
