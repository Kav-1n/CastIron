import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  ARMS_SESSION,
  FOUR_GROUPS,
  sessions,
  settingsRow,
  weighIn,
} from './fixtures/progress/records';
import { VIEWPORTS, waitForCatalogReady } from './fixtures/progress/page';

/**
 * B7b: the Strength Score screen. [PR-1] four of five groups read "Building" with no level; the fifth group shows the
 * level, the weekly history table and the heuristic strength standards. Specs open their own routes, never '/'.
 */

for (const viewport of VIEWPORTS) {
  test.describe(`Strength Score at ${viewport.name}px (PR-1)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('[PR-1] 4/5 groups read Building with no level, and the standards stay labelled as estimates', async ({
      page,
    }) => {
      test.slow();
      const four = sessions(FOUR_GROUPS);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'male' })],
        bodyMetrics: [weighIn(-20, 80)],
        workouts: four.workouts,
        sets: four.sets,
      });
      await page.goto('/progress/strength');
      await waitForCatalogReady(page);

      const summary = page.getByTestId('strength-summary');
      await expect(summary).toContainText('Building · 4/5 groups', { timeout: 20_000 });
      for (const level of ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite']) {
        await expect(summary).not.toContainText(level);
      }
      await expect(page.getByTestId('group-arms')).toContainText('Not trained yet');
      await expect(page.getByTestId('group-legs')).toContainText('of 600');
      await expect(page.getByText('heuristic estimates', { exact: false }).first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('[PR-1] the fifth group shows the level, the weekly history table and the standards', async ({
      page,
    }) => {
      test.slow();
      const five = sessions([...FOUR_GROUPS, ARMS_SESSION]);
      await seedRecords(page, {
        settings: [settingsRow({ sex: 'female' })],
        bodyMetrics: [weighIn(-20, 70)],
        workouts: five.workouts,
        sets: five.sets,
      });
      await page.goto('/progress/strength');
      await waitForCatalogReady(page);

      const summary = page.getByTestId('strength-summary');
      await expect(summary).toContainText(/\d+ · (Beginner|Novice|Intermediate|Advanced|Elite)$/, {
        timeout: 20_000,
      });
      await expect(summary).not.toContainText('Building');
      await expect(page.getByTestId('group-arms')).toContainText('of 600');

      // The chart has a keyboard data-table toggle, and the weekly history table lists the weeks.
      const toggle = page.getByRole('button', { name: /show data table/i }).first();
      await toggle.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: /hide data table/i }).first()).toBeVisible();
      await expect(
        page.getByRole('grid', { name: /Strength Score over time/i }).first(),
      ).toBeVisible();

      await expect(page.getByRole('heading', { name: 'Strength standards' })).toBeVisible();
      await expect(page.getByText('Standards for the female curve')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Levels' })).toBeVisible();
      await expect(page.getByText('heuristic estimates', { exact: false }).first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('[PR-1] missing sex and weigh-in are shown as gaps with a way to fix them, never as 0', async ({
      page,
    }) => {
      test.slow();
      const four = sessions(FOUR_GROUPS);
      await seedRecords(page, { workouts: four.workouts, sets: four.sets });
      await page.goto('/progress/strength');
      await waitForCatalogReady(page);
      await expect(page.getByText('No weigh-in yet').first()).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText('Strength Score needs a male or female curve')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Open Targets' }).first()).toHaveAttribute(
        'href',
        '/targets',
      );
      await expect(page.getByRole('link', { name: 'Log a weigh-in' })).toHaveAttribute(
        'href',
        '/body',
      );
      await expect(page.getByTestId('strength-summary')).toHaveCount(0);
    });
  });
}

test('[Q3-3-9] at 320 px with 200% text the score and level wrap, and only the tables scroll sideways', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'the 200%-text reflow guard runs on desktop-chromium');
  test.slow();
  const five = sessions([...FOUR_GROUPS, ARMS_SESSION]);
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male' })],
    bodyMetrics: [weighIn(-20, 80)],
    workouts: five.workouts,
    sets: five.sets,
  });
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/progress/strength');
  await waitForCatalogReady(page);
  const summary = page.getByTestId('strength-summary');
  await expect(summary).toContainText(/\d+ · (Beginner|Novice|Intermediate|Advanced|Elite)$/, {
    timeout: 20_000,
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  // Wait for the reflow: the summary grows taller once the text doubles.
  await expect.poll(async () => (await summary.boundingBox())?.height ?? 0).toBeGreaterThan(60);
  // Q3-3-28: the tab row stays one row and keeps the current tab ("Strength Score") in view after the text grows.
  await expect
    .poll(() =>
      page
        .getByTestId('progress-nav')
        .locator('ul')
        .evaluate((list) => {
          const link = list.querySelector('[aria-current="page"]');
          const l = list.getBoundingClientRect();
          const r = link?.getBoundingClientRect();
          return r !== undefined && r.left >= l.left - 1 && r.right <= l.right + 1;
        }),
    )
    .toBe(true);

  const metrics = await page.evaluate(() => {
    const doc = document.documentElement;
    const clientWidth = doc.clientWidth;
    // Every element whose box sticks out past the viewport, unless it sits inside a sideways-scrolling box.
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('main *'))) {
      if (Math.round(el.getBoundingClientRect().right) <= clientWidth + 1) continue;
      let scroller: HTMLElement | null = el.parentElement;
      while (scroller && getComputedStyle(scroller).overflowX === 'visible') {
        scroller = scroller.parentElement;
      }
      if (scroller && scroller !== doc && scroller !== document.body) continue;
      offenders.push(
        `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 60)} "${el.textContent.slice(0, 30)}"`,
      );
    }
    const summaryEl = document.querySelector<HTMLElement>('[data-testid="strength-summary"]');
    return {
      clientWidth,
      scrollWidth: doc.scrollWidth,
      summaryClipped: summaryEl ? summaryEl.scrollWidth > summaryEl.clientWidth + 1 : true,
      offenders: offenders.slice(0, 10),
    };
  });
  expect(metrics.offenders, JSON.stringify(metrics)).toEqual([]);
  expect(metrics.summaryClipped, 'the score and level are cut off').toBe(false);
  expect(metrics.scrollWidth, JSON.stringify(metrics)).toBeLessThanOrEqual(metrics.clientWidth);
});

test('[PR-1] range switches and a hand-edited ?range= never crash', async ({ page }) => {
  test.slow();
  const five = sessions([...FOUR_GROUPS, ARMS_SESSION]);
  await seedRecords(page, {
    settings: [settingsRow({ sex: 'male' })],
    bodyMetrics: [weighIn(-20, 80)],
    workouts: five.workouts,
    sets: five.sets,
  });
  await page.goto('/progress/strength?range=1y');
  await waitForCatalogReady(page);
  await expect(page.getByTestId('strength-summary')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('radio', { name: '3M' }).click();
  await expect(page).toHaveURL(/range=3m/);

  await page.goto('/progress/strength?range=' + 'x'.repeat(5000));
  await expect(page.getByTestId('strength-summary')).toBeVisible({ timeout: 20_000 });
  await page.goto('/progress/strength?range=forever');
  await expect(page.getByTestId('strength-summary')).toBeVisible({ timeout: 20_000 });
});
