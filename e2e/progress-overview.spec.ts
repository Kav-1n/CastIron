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
      for (const name of ['Overview', 'Strength Score', 'Volume', 'Nutrition', 'Targets']) {
        await expect(nav.getByRole('link', { name })).toBeVisible();
      }
      await expect(page.getByTestId('overview-strength')).toContainText(/\d+ · /, {
        timeout: 20_000,
      });
      // Today is logged but not marked complete, so the card counts the 6 days before it, like /progress/nutrition.
      await expect(page.getByTestId('overview-nutrition')).toContainText('6 of 6 days logged');
      await expect(page.getByTestId('overview-nutrition-today')).toHaveText(
        'Today counts once you mark its diary complete.',
      );

      // PR-5 / PR-6: the body trend has a text summary, a keyboard data table and a link to /body.
      const body = page.getByTestId('overview-body');
      await expect(body).toContainText('Trend', {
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

      // Q3-3-13: the recent records show at every size, three on a phone and up to five on desktop.
      const prs = page.getByTestId('recent-prs');
      await expect(prs).toContainText('Barbell Bench Press', { timeout: 20_000 });
      const shown = await prs
        .getByRole('listitem')
        .evaluateAll((items) => items.filter((li) => li.getClientRects().length > 0).length);
      expect(shown).toBeGreaterThan(0);
      expect(shown).toBeLessThanOrEqual(viewport.width < 1024 ? 3 : 5);

      // Q3-3-28: the tabs sit on one row, the calendar rows carry weekday letters and its first week a date.
      const tabTops = await nav
        .getByRole('link')
        .evaluateAll((links) => links.map((a) => Math.round(a.getBoundingClientRect().top)));
      expect(new Set(tabTops).size, `tab rows at ${viewport.name}px: ${tabTops.join(',')}`).toBe(1);
      await expect(page.getByTestId('calendar-weekday')).toHaveCount(7);
      await expect(page.getByTestId('calendar-first-week')).toHaveText(/^[A-Z][a-z]{2} \d{1,2}$/);
      if (viewport.width >= 1280) {
        // Body trends runs full width, so no column ends far above the other (the gap under Nutrition).
        const cards = ['overview-strength', 'overview-volume', 'overview-nutrition'];
        const tops = await Promise.all(
          cards.map(async (id) => {
            const box = await page.getByTestId(id).boundingBox();
            return box === null ? 0 : box.y;
          }),
        );
        expect(new Set(tops.map(Math.round)).size, 'the three summary cards share a row').toBe(1);
        const body = await page.getByTestId('overview-body').boundingBox();
        const calendar = await page.getByTestId('overview-calendar').boundingBox();
        expect(Math.round(body?.width ?? 0)).toBeGreaterThanOrEqual(
          Math.round((calendar?.width ?? 0) - 2),
        );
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

  test('[Q3-3-28] the tabs stay on one row and the current one scrolls into view', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, fullData());
    for (const [route, name] of [
      ['/progress/nutrition', 'Nutrition'],
      ['/progress/volume', 'Volume'],
      ['/progress', 'Overview'],
    ] as const) {
      await page.goto(route);
      const nav = page.getByTestId('progress-nav');
      const current = nav.getByRole('link', { name });
      await expect(current).toHaveAttribute('aria-current', 'page', { timeout: 20_000 });
      const fit = await nav.locator('ul').evaluate((list) => {
        const link = list.querySelector('[aria-current="page"]');
        const l = list.getBoundingClientRect();
        const r = link?.getBoundingClientRect();
        const tops = [...list.querySelectorAll('a')].map((a) =>
          Math.round(a.getBoundingClientRect().top),
        );
        return {
          inView: r !== undefined && r.left >= l.left - 1 && r.right <= l.right + 1,
          rows: new Set(tops).size,
        };
      });
      expect(fit, route).toEqual({ inView: true, rows: 1 });
    }
  });

  test('[Q3-3-28] the current tab is whole, start and end, at 390 and 320 px with 200% text', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, fullData());
    for (const [route, name] of [
      ['/progress/strength', 'Strength Score'],
      ['/progress/volume', 'Volume'],
      ['/progress/nutrition', 'Nutrition'],
      ['/progress', 'Overview'],
    ] as const) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route);
      const list = page.getByTestId('progress-nav').locator('ul');
      await expect(list.getByRole('link', { name })).toHaveAttribute('aria-current', 'page', {
        timeout: 20_000,
      });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      // 390 px after the text grows, then 320 px without a reload (the row narrows, the link does not change).
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        // The link lies inside the row's box; a link wider than the row starts at the row's left edge (within its
        // 4 px padding). Polled: WebKit settles scroll snapping a frame or two after the resize.
        await expect
          .poll(
            () =>
              list.evaluate((ul) => {
                const link = ul.querySelector('[aria-current="page"]');
                const l = ul.getBoundingClientRect();
                const r = link?.getBoundingClientRect();
                if (!r) return 'no current link';
                const inside = r.left >= l.left - 1 && r.right <= l.right + 1;
                const wideAtStart =
                  r.width > l.width && r.left >= l.left - 1 && r.left <= l.left + 5;
                return inside || wideAtStart
                  ? 'whole'
                  : `link ${String(Math.round(r.left))}..${String(Math.round(r.right))} in row ` +
                      `${String(Math.round(l.left))}..${String(Math.round(l.right))}`;
              }),
            { message: `${name} at ${String(width)} px, 200% text` },
          )
          .toBe('whole');
      }
    }
  });

  test('[Q3-3-28] each tab reached with Tab scrolls whole into the row, with its 2 px focus ring', async ({
    page,
  }) => {
    test.slow();
    await seedRecords(page, fullData());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/progress');
    const list = page.getByTestId('progress-nav').locator('ul');
    const first = list.getByRole('link', { name: 'Overview' });
    await expect(first).toHaveAttribute('aria-current', 'page', { timeout: 20_000 });
    const names = ['Overview', 'Strength Score', 'Volume', 'Nutrition', 'Targets'];
    for (const [width, text] of [
      [390, '100%'],
      [390, '200%'],
      [320, '200%'],
    ] as const) {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, text);
      await page.setViewportSize({ width, height: 844 });
      await list.evaluate((ul) => {
        ul.scrollLeft = 0;
      });
      await first.focus();
      for (const name of names) {
        if (name !== 'Overview') await page.keyboard.press('Tab');
        await expect(list.getByRole('link', { name })).toBeFocused();
        // The focused link's box plus its 2 px ring lies inside the row's box; a link wider than the row starts at
        // the row's left edge. Polled: WebKit settles scroll snapping a frame or two after the scroll.
        await expect
          .poll(
            () =>
              list.evaluate((ul) => {
                const a = document.activeElement;
                if (!(a instanceof HTMLAnchorElement) || !ul.contains(a))
                  return 'focus left the row';
                const l = ul.getBoundingClientRect();
                const r = a.getBoundingClientRect();
                const ring = 2;
                const inside = r.left - ring >= l.left - 0.5 && r.right + ring <= l.right + 0.5;
                const wideAtStart =
                  r.width + 2 * ring > l.width &&
                  r.left - ring >= l.left - 0.5 &&
                  r.left <= l.left + 5;
                return inside || wideAtStart
                  ? 'whole'
                  : `link ${r.left.toFixed(1)}..${r.right.toFixed(1)} in row ` +
                      `${l.left.toFixed(1)}..${l.right.toFixed(1)}`;
              }),
            { message: `${name} at ${String(width)} px, ${text} text` },
          )
          .toBe('whole');
      }
    }
  });

  test('the sub-navigation is reachable and operable by keyboard alone', async ({ page }) => {
    test.slow();
    await seedRecords(page, fullData());
    await page.goto('/progress');
    await expect(page.getByTestId('progress-nav')).toBeVisible({ timeout: 20_000 });
    const targets = [
      ['Strength Score', /\/progress\/strength$/],
      ['Volume', /\/progress\/volume$/],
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

test.describe('Q3F-3c r3: /progress/volume sub-nav pill width at 320px 200% text', () => {
  test.use({ serviceWorkers: 'block' });

  test('[Q3-3-r3] /progress/volume active pill fits whole in its row at 320x568 with 200% text', async ({
    page,
  }) => {
    await seedRecords(page, fullData());
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/progress/volume');
    await expect(page.getByRole('heading', { level: 1, name: 'Volume & Freshness' })).toBeVisible({
      timeout: 20_000,
    });

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });

    const list = page.getByTestId('progress-nav').locator('ul');
    const active = list.locator('[aria-current="page"]');
    await expect(active).toBeVisible({ timeout: 10_000 });

    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
      }, theme);
      await expect
        .poll(
          () =>
            list.evaluate((ul) => {
              const a = ul.querySelector<HTMLElement>('[aria-current="page"]');
              if (!a) return 'missing';
              const l = ul.getBoundingClientRect();
              const r = a.getBoundingClientRect();
              return r.width <= l.width && r.left >= l.left - 0.5 && r.right <= l.right + 0.5
                ? 'whole'
                : `pill ${r.left.toFixed(1)}..${r.right.toFixed(1)} (w=${r.width.toFixed(1)}) ` +
                    `in row ${l.left.toFixed(1)}..${l.right.toFixed(1)} (w=${l.width.toFixed(1)})`;
            }),
          {
            message: `Volume pill should sit whole inside 320px 200%-text row (${theme})`,
            timeout: 5_000,
          },
        )
        .toBe('whole');
      await expect(active).toHaveText('Volume');
    }
  });
});
