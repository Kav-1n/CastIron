import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  ARMS_SESSION,
  BENCH_PROGRESSION,
  EX,
  FOUR_GROUPS,
  FULL_PROFILE,
  diaryDays,
  sessions,
  settingsRow,
  weighInSeries,
} from './fixtures/progress/records';
import {
  PROGRESS_ROUTES,
  VIEWPORTS,
  scrollsHorizontally,
  waitForCatalogReady,
} from './fixtures/progress/page';

/**
 * B7b: the overview, the body-trend card, the 12-week calendar, the Today card, keyboard paths and reflow.
 * [PR-5] [PR-6] body trend summary and table, with a link to /body; [PR-7] the calendar has a text summary and a
 * table; [WB-2] Numbers-light hides the body card; every route works by keyboard and reflows at 320 px.
 */

/** Everything the five routes show: all five groups, a progressing bench, body weight, food and a profile. */
function fullData() {
  const lifts = sessions([...FOUR_GROUPS, ARMS_SESSION, ...BENCH_PROGRESSION]);
  return {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    bodyMetrics: weighInSeries(30, 84, -0.05),
    diaryEntries: diaryDays(10, {
      energyKcal: 2200,
      proteinG: 140,
      carbsG: 230,
      fatG: 70,
      sodiumMg: 1800,
    }),
    workouts: lifts.workouts,
    sets: lifts.sets,
  };
}

for (const viewport of VIEWPORTS) {
  test.describe(`Progress overview at ${viewport.name}px (PR-5 PR-6 PR-7)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-5] [PR-6] [PR-7] the overview cards, the body trend summary and table, and the calendar table', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, fullData());
      await page.goto('/progress');
      await waitForCatalogReady(page);

      await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
      const nav = page.getByTestId('progress-nav');
      for (const name of [
        'Overview',
        'Strength Score',
        'Volume & Freshness',
        'Nutrition',
        'Targets',
      ]) {
        await expect(nav.getByRole('link', { name })).toBeVisible();
      }
      await expect(page.getByTestId('overview-strength')).toContainText(/\d+ · /, {
        timeout: 20_000,
      });
      await expect(page.getByTestId('overview-nutrition')).toContainText('7 of 7 days logged');

      // PR-5 / PR-6: the body trend has a text summary, a keyboard data table and a link to /body.
      const body = page.getByTestId('overview-body');
      await expect(page.getByTestId('body-trend-summary')).toContainText('Trend', {
        timeout: 20_000,
      });
      await body.getByRole('button', { name: /show data table/i }).focus();
      await page.keyboard.press('Enter');
      await expect(body.getByRole('grid', { name: /Weight trend data table/i })).toBeVisible();

      // PR-7: the calendar's text summary and its week table.
      await expect(page.getByTestId('calendar-summary')).toContainText(
        'days with a workout in the last 12 weeks',
      );
      const details = page.getByTestId('calendar-table');
      await details.getByText('Show as a table').focus();
      await page.keyboard.press('Enter');
      await expect(details.getByRole('grid')).toBeVisible();

      if (viewport.width >= 1024) {
        await expect(page.getByTestId('recent-prs')).toContainText('Barbell Bench Press');
      }
      await expectNoAxeViolations(page);

      await page.getByRole('link', { name: 'Open Body' }).click();
      await expect(page).toHaveURL(/\/body$/);
    });

    test('[WB-2] Numbers-light hides the body trend card and every energy figure on the overview', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, {
        ...fullData(),
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE, numbersLight: true })],
      });
      await page.goto('/progress');
      await waitForCatalogReady(page);
      await expect(page.getByTestId('overview-strength')).toContainText(/\d+ · /, {
        timeout: 20_000,
      });
      await expect(page.getByTestId('overview-nutrition')).toBeVisible();
      await expect(page.getByTestId('overview-body')).toHaveCount(0);
      await expect(page.getByTestId('body-trend-summary')).toHaveCount(0);
      expect(await page.getByRole('main').innerText()).not.toMatch(/kcal|kJ/i);
      // The Strength Score keeps its numbers, but no body-weight factor is shown.
      await page.goto('/progress/strength');
      await expect(page.getByTestId('dots-line')).toHaveText('Normalised by your body weight', {
        timeout: 20_000,
      });
    });

    test('[PR-5] an empty install shows plain empty states on the overview, not zeros or errors', async ({
      page,
    }) => {
      test.slow();
      await page.goto('/progress');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
      await expect(
        page.getByText('Log a weigh-in and a few lifts to see your Strength Score.'),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page.getByText('Log at least 3 days of food to see nutrition trends').first(),
      ).toBeVisible();
      await expect(
        page.getByText('Log a weigh-in and Castiron will draw your trend here.'),
      ).toBeVisible();
      await expect(page.getByTestId('calendar-summary')).toContainText(
        'No workouts in the last 12 weeks.',
      );
      await expectNoAxeViolations(page);
    });
  });
}

test('the Today card shows the latest Strength Score and this week of volume, and opens Progress', async ({
  page,
}) => {
  test.slow();
  const data = fullData();
  const today = sessions([{ ago: 0, exerciseId: EX.bench, weightKg: 100, reps: 5, sets: 3 }]);
  await seedRecords(page, {
    ...data,
    workouts: [...data.workouts, ...today.workouts],
    sets: [...data.sets, ...today.sets],
  });
  await page.goto('/today');
  await waitForCatalogReady(page);
  const card = page.getByTestId('today-progress');
  await expect(card).toContainText('Strength ', { timeout: 20_000 });
  await expect(card).toContainText('hard sets');
  await card.getByRole('link', { name: 'Open Progress' }).click();
  await expect(page).toHaveURL(/\/progress$/);
});

test('the Today card on an empty install invites the user in without crashing the page', async ({
  page,
}) => {
  test.slow();
  await page.goto('/today');
  await expect(page.getByTestId('today-progress')).toContainText(
    'Open Progress to see your trends.',
    {
      timeout: 20_000,
    },
  );
});

test.describe('keyboard paths and 320 px reflow on all five Progress routes', () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test('every route reflows without horizontal scroll and passes axe', async ({ page }) => {
    test.slow();
    await seedRecords(page, fullData());
    for (const route of PROGRESS_ROUTES) {
      await page.goto(route);
      await waitForCatalogReady(page);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
      await expect(page.getByRole('main')).toBeVisible();
      // Let the charts and tables mount before measuring.
      await page.waitForLoadState('networkidle');
      expect(await scrollsHorizontally(page), `${route} scrolls horizontally at 320px`).toBe(false);
      await expectNoAxeViolations(page);
    }
  });

  test('the sub-navigation is reachable and operable by keyboard alone', async ({ page }) => {
    test.slow();
    await seedRecords(page, fullData());
    await page.goto('/progress');
    await expect(page.getByTestId('progress-nav')).toBeVisible({ timeout: 20_000 });
    const targets = [
      ['Strength Score', /\/progress\/strength$/],
      ['Volume & Freshness', /\/progress\/volume$/],
      ['Nutrition', /\/progress\/nutrition$/],
      ['Overview', /\/progress$/],
    ] as const;
    for (const [name, url] of targets) {
      const link = page.getByTestId('progress-nav').getByRole('link', { name });
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(url);
    }
  });
});
