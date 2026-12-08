import { expect, expectNoAxeViolations, test } from '../support/journey';
import { localDay, returningSettings, seedJourney, shiftDay } from '../support/records';

/**
 * Journey 4: Custom foods, cooked-weight recipes, saved meals, Multi-Add, and Smart Recents (`FD-5`–`FD-8`, `FD-10`, `NU-1`).
 * Uses `page.clock.install()` + pinned `timezoneId` so time-of-day Smart Recents ranking is deterministic.
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[FD-5] [FD-6] [FD-7] [FD-8] [FD-10] [NU-1] custom food, cooked recipe, saved meal, Multi-Add, and time-of-day recents', async ({
  page,
}) => {
  // Multi-step library creation, diary cloning, Multi-Add parse, and clock-based recents needs slow timeout.
  test.slow();

  // Install clock at 08:00 UTC before any navigation so time-of-day recents are deterministic.
  const baseDate = new Date('2026-12-06T08:00:00.000Z');
  await page.clock.install({ time: baseDate });

  const today = localDay(baseDate);
  const tomorrow = shiftDay(today, 1);

  await seedJourney(page, { settings: [returningSettings()] });

  await test.step('FD-5: create custom food in Food Library', async () => {
    await page.goto('/food/library/foods/new');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Journey Whey');
    await page.getByRole('radio', { name: 'Per 100 g / ml' }).click();
    await page.getByRole('textbox', { name: 'Calories' }).fill('400');
    await page.getByRole('textbox', { name: 'Protein' }).fill('80');
    await page.getByRole('textbox', { name: 'Carbohydrates', exact: true }).fill('10');
    await page.getByRole('textbox', { name: 'Fat', exact: true }).fill('4');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved Journey Whey'),
    ).toBeVisible();
  });

  await test.step('FD-6: build cooked-weight recipe, log portion, and verify later edit leaves past entry unchanged', async () => {
    await page.goto('/food/library/recipes/new');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Journey Bowl');
    await page.getByRole('textbox', { name: 'Servings' }).fill('2');
    await page.getByRole('textbox', { name: /^Final cooked weight/ }).fill('200');

    await page.getByRole('button', { name: 'Add ingredient' }).click();
    const picker = page.getByRole('dialog', { name: 'Add ingredient' });
    await picker.getByRole('searchbox', { name: 'Search foods' }).fill('Journey Whey');
    await picker.getByRole('button', { name: /^Journey Whey/ }).click({ timeout: 20_000 });
    await picker.getByRole('textbox', { name: 'Amount' }).fill('100');
    await picker.getByRole('button', { name: /Unit/ }).click();
    await page.getByRole('option', { name: 'g', exact: true }).click();
    await picker.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(picker).toBeHidden();

    await expect(page.getByTestId('recipe-preview')).toContainText('200 kcal');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved Journey Bowl'),
    ).toBeVisible();

    // Log 100 g of the cooked dish (200 kcal)
    await page.goto(`/food/${today}/add?tab=mine`);
    const mine = page.getByRole('list', { name: 'Your foods' });
    await mine.getByRole('button', { name: /^Journey Bowl/ }).click({ timeout: 15_000 });
    const serving = page.getByRole('form', { name: /^Serving of / });
    await serving.getByRole('button', { name: /Unit/ }).click();
    await page.getByRole('option', { name: 'g', exact: true }).click();
    await serving.getByRole('textbox', { name: 'Amount' }).fill('100');
    await serving.getByRole('button', { name: /^Add to / }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText(/^Added Journey Bowl/),
    ).toBeVisible();

    // Edit recipe afterwards (double whey to 200 g) -> today's logged entry stays 200 kcal
    await page.goto('/food/library/recipes');
    await page
      .getByRole('list', { name: 'Recipes' })
      .getByRole('button', { name: /^Journey Bowl/ })
      .click();
    await page.getByRole('button', { name: 'Edit amount of Journey Whey' }).click();
    const editDlg = page.getByRole('dialog', { name: 'Add ingredient' });
    await editDlg.getByRole('textbox', { name: 'Amount' }).fill('200');
    await editDlg.getByRole('button', { name: 'Update', exact: true }).click();
    await page.getByRole('button', { name: 'Save recipe', exact: true }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved Journey Bowl'),
    ).toBeVisible();

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('button', { name: /^Edit Journey Bowl/ })).toContainText(
      '200 kcal',
    );
  });

  await test.step('FD-7 & NU-1: save meal from diary and log on another day', async () => {
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: /^Select Journey Bowl/ }).click();
    await page
      .getByRole('region', { name: 'Selected foods' })
      .getByRole('button', { name: 'Save as meal' })
      .click();
    const dlg = page.getByRole('dialog', { name: 'Save as meal' });
    await dlg.getByRole('textbox', { name: 'Meal name' }).fill('Morning Shake');
    await dlg.getByRole('button', { name: 'Save meal' }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText('Saved meal Morning Shake'),
    ).toBeVisible();

    await page.goto(`/food/${tomorrow}/add?tab=mine`);
    await page
      .getByRole('list', { name: 'Your foods' })
      .getByRole('button', { name: /^Log saved meal Morning Shake/ })
      .click({ timeout: 15_000 });
    await expect(
      page.getByRole('status').filter({ hasText: /^Added Journey Bowl to / }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Close Add food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${tomorrow}$`), { timeout: 15_000 });
    await expect(page.getByRole('button', { name: /^Edit Journey Bowl/ })).toBeVisible();
  });

  await test.step('FD-8: Multi-Add natural text parses and logs foods', async () => {
    await page.goto(`/food/${today}/add`);
    await page.getByRole('button', { name: 'Add several at once' }).click();
    await page.getByRole('textbox', { name: 'Foods' }).fill('120 g bananas, 100 g spinach');
    await page.getByRole('button', { name: 'Review' }).click();
    const review = page.getByRole('list', { name: 'Foods to review' });
    await expect(review.getByText(/^Bananas/)).toBeVisible({ timeout: 20_000 });
    await expect(review.getByText(/^Spinach/)).toBeVisible();
    await page.getByRole('button', { name: /^Add all \(2\)/ }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText(/^Added 2 foods/),
    ).toBeVisible();
  });

  await test.step('FD-10: under page.clock, time-of-day Smart Recents rank foods logged at that hour first', async () => {
    // Log oats at 08:00 (already at 08:00 UTC) and yogurt at 20:00 UTC (advance clock 12 hours).
    await page.goto(`/food/${today}/add?tab=search`);
    await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
    await page
      .getByRole('list', { name: 'Search results' })
      .getByRole('button', { name: /^Cereals, oats, regular and quick/ })
      .click({ timeout: 30_000 });
    await page
      .getByRole('form', { name: /^Serving of / })
      .getByRole('button', { name: /^Add to / })
      .click();
    await expect(page.getByRole('status').filter({ hasText: /^Added Cereals, oats/ })).toBeVisible({
      timeout: 15_000,
    });

    await page.clock.fastForward(12 * 60 * 60 * 1000); // now 20:00 UTC
    await page.getByRole('searchbox', { name: 'Search foods' }).fill('yogurt');
    await page
      .getByRole('list', { name: 'Search results' })
      .getByRole('button', { name: /^Yogurt, Greek, plain, whole milk/ })
      .click({ timeout: 30_000 });
    await page
      .getByRole('form', { name: /^Serving of / })
      .getByRole('button', { name: /^Add to / })
      .click();
    await expect(page.getByRole('status').filter({ hasText: /^Added Yogurt, Greek/ })).toBeVisible({
      timeout: 15_000,
    });

    // Advance 12h more -> 08:00 UTC next day: Oats (logged at 08:00) ranks above Yogurt (logged at 20:00)
    await page.clock.fastForward(12 * 60 * 60 * 1000);
    await page.goto(`/food/${shiftDay(today, 2)}/add?tab=recent`);
    const recent = page.getByRole('list', { name: 'Recent foods' });
    await expect(recent.getByRole('button', { name: /^Cereals, oats/ })).toBeVisible({
      timeout: 15_000,
    });
    const labels = await recent.locator('button').allTextContents();
    const oatsIdx = labels.findIndex((t) => t.includes('Cereals, oats'));
    const yogurtIdx = labels.findIndex((t) => t.includes('Yogurt, Greek'));
    expect(oatsIdx).toBeGreaterThanOrEqual(0);
    expect(yogurtIdx).toBeGreaterThanOrEqual(0);
    expect(oatsIdx).toBeLessThan(yogurtIdx);
  });
});
