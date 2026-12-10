import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  FULL_PROFILE,
  diaryDays,
  settingsRow,
  waterLog,
  weighInSeries,
} from './fixtures/progress/records';
import { VIEWPORTS } from './fixtures/progress/page';

/**
 * B7b: nutrition trends. [PR-4] days-logged, calorie, macro and micronutrient trends at 7/30/90 days; [PR-7] a missing
 * micronutrient reads "No data", never 0; [TG-2] Adaptive Expenditure; [WB-2] Numbers-light removes every kcal/kJ
 * figure and the expenditure card while macros and micronutrients stay.
 */

const FOOD = { energyKcal: 2200, proteinG: 140, carbsG: 230, fatG: 70, sodiumMg: 1800 };

for (const viewport of VIEWPORTS) {
  test.describe(`Nutrition trends at ${viewport.name}px (PR-4 PR-7 TG-2 WB-2)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-4] [PR-7] 7, 30 and 90 day windows, daily averages and "No data" micronutrients', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
        diaryEntries: diaryDays(12, FOOD),
      });
      await page.goto('/progress/nutrition');

      await expect(page.getByTestId('nutrition-days-logged')).toHaveText('11 of 29 days logged', {
        timeout: 20_000,
      });
      const range = page.getByRole('radiogroup', { name: 'Days shown' });
      await range.getByRole('radio', { name: '7D' }).click();
      await expect(page.getByTestId('nutrition-days-logged')).toHaveText('6 of 6 days logged');
      await expect(page).toHaveURL(/range=7/);
      await range.getByRole('radio', { name: '90D' }).click();
      await expect(page.getByTestId('nutrition-days-logged')).toHaveText('11 of 89 days logged');
      await range.getByRole('radio', { name: '30D' }).click();

      const averages = page.getByTestId('nutrition-averages');
      await expect(averages).toContainText('2,200');
      await expect(averages).toContainText('Not recorded');

      // Sodium has data on every logged day; potassium has none, so it reads "No data" and is never 0.
      await expect(page.getByTestId('micro-basis')).toHaveText(
        '11 logged days. Each average uses only the days that recorded that nutrient.',
      );
      const micros = page.getByRole('grid', { name: 'Micronutrient averages' });
      await expect(micros.getByRole('row').filter({ hasText: 'Potassium' })).toContainText(
        'No data',
      );
      await expect(micros.getByRole('row').filter({ hasText: 'Sodium' })).not.toContainText(
        'No data',
      );
      await expect(micros.getByRole('row').filter({ hasText: 'Sodium' })).toContainText('1,800');
      await expectNoAxeViolations(page);
    });

    test('[PR-4] the water average counts only the days with water logged', async ({ page }) => {
      test.slow();
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
        diaryEntries: diaryDays(12, FOOD),
        // Two days with water (500 and 1,500 ml): the mean is 1,000 ml, not 2,000 / 12 days.
        waterLogs: [waterLog(-2, 500), waterLog(-1, 1500)],
      });
      await page.goto('/progress/nutrition');
      await expect(page.getByTestId('nutrition-averages')).toContainText('1,000 ml', {
        timeout: 20_000,
      });
    });

    test('[PR-4] fewer than 3 logged days shows how to start, with a link to the diary', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
        diaryEntries: diaryDays(2, FOOD),
      });
      await page.goto('/progress/nutrition');
      await expect(
        page.getByText('Log at least 3 days of food to see nutrition trends'),
      ).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByRole('link', { name: 'Open the food diary' })).toHaveAttribute(
        'href',
        '/food',
      );
    });

    test('[TG-2] Adaptive Expenditure asks for the missing profile details', async ({ page }) => {
      test.slow();
      // 1. No profile: the card asks for it.
      await seedRecords(page, { diaryEntries: diaryDays(5, FOOD) });
      await page.goto('/progress/nutrition');
      const needs = page.getByTestId('expenditure-needs-profile');
      await expect(needs).toContainText(
        'Complete your profile (sex, birth month, height, activity) and log a weigh-in to estimate your expenditure.',
        {
          timeout: 20_000,
        },
      );
      await expect(page.getByRole('link', { name: 'Open Targets' }).first()).toHaveAttribute(
        'href',
        '/targets',
      );
    });

    test('[TG-2] Adaptive Expenditure shows an estimate with ± once weight and food histories are long enough', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
        bodyMetrics: weighInSeries(42, 85, -0.03),
        diaryEntries: diaryDays(42, { ...FOOD, energyKcal: 2300 }),
      });
      await page.goto('/progress/nutrition?range=90');
      const estimate = page.getByTestId('expenditure-estimate');
      await expect(estimate).toContainText('kcal/day', { timeout: 20_000 });
      await expect(estimate).toContainText('±');
      await expect(page.getByTestId('adaptive-expenditure')).toContainText(
        /Estimated from (your intake and weight trend|your profile)/,
      );
    });

    test('[WB-2] Numbers-light removes every kcal/kJ figure and the expenditure card', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE, numbersLight: true })],
        bodyMetrics: weighInSeries(42, 85, -0.03),
        diaryEntries: diaryDays(42, FOOD),
      });
      await page.goto('/progress/nutrition');
      await expect(
        page.getByText('Energy figures are hidden while Numbers-light is on.'),
      ).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId('adaptive-expenditure')).toHaveCount(0);
      await expect(page.getByTestId('expenditure-estimate')).toHaveCount(0);
      // Macros and micronutrients stay.
      await expect(page.getByTestId('nutrition-averages')).toContainText('Protein');
      await expect(page.getByRole('grid', { name: 'Micronutrient averages' })).toBeVisible();
      const main = await page.getByRole('main').innerText();
      expect(main).not.toMatch(/kcal|kJ/i);
      await page.getByRole('link', { name: 'Overview' }).click();
      await expect(page.getByTestId('progress-overview')).toBeVisible();
      expect(await page.getByRole('main').innerText()).not.toMatch(/kcal|kJ/i);
    });
  });
}

test('[PR-4] a hand-edited ?range= never crashes the page', async ({ page }) => {
  test.slow();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    diaryEntries: diaryDays(5, FOOD),
  });
  for (const search of ['?range=abc', '?range=99999', `?range=${'1'.repeat(4000)}`, '?range=-7']) {
    await page.goto(`/progress/nutrition${search}`);
    await expect(page.getByTestId('nutrition-days-logged')).toBeVisible({ timeout: 20_000 });
  }
});

/**
 * FIX-RO-LOOP (CI 18 v1, theme.spec.ts axe [dark] on iphone-webkit): the "Days shown" control re-checks its layout with
 * a ResizeObserver on its parent. When that parent was the whole page column, any change to the column's height while
 * ResizeObserver callbacks ran (late content, a chart mounting) left the column's notification undelivered, and WebKit
 * threw "ResizeObserver loop completed with undelivered notifications". This test grows the page column by 2 px from
 * inside a ResizeObserver callback, which is the same situation made deterministic.
 */
test('the range control does not watch the page column, so a resize during layout raises no ResizeObserver loop', async ({
  page,
}) => {
  test.slow();
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    diaryEntries: diaryDays(12, FOOD),
  });
  await page.goto('/progress/nutrition');
  await expect(page.getByTestId('nutrition-days-logged')).toHaveText('11 of 29 days logged', {
    timeout: 20_000,
  });
  await expect(page.locator('[data-ui="chart-canvas"] canvas').first()).toBeVisible();

  const loopErrors = await page.evaluate(async () => {
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    const column = document
      .querySelector('[role="radiogroup"][aria-label="Days shown"]')
      ?.closest<HTMLElement>('.flex.flex-col.gap-5');
    if (!column) return ['page column not found'];
    await nextFrame();
    await nextFrame();
    const errors: string[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.message);
    };
    window.addEventListener('error', onError);
    const watched = document.createElement('div');
    watched.style.height = '10px';
    const grower = document.createElement('div');
    grower.style.height = '0px';
    column.append(watched, grower);
    let grown = false;
    const observer = new ResizeObserver(() => {
      if (grown) return;
      grown = true;
      grower.style.height = '2px';
    });
    observer.observe(watched);
    await nextFrame();
    await nextFrame();
    await nextFrame();
    observer.disconnect();
    watched.remove();
    grower.remove();
    window.removeEventListener('error', onError);
    return errors;
  });
  expect(loopErrors).toEqual([]);
});
