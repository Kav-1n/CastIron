import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  atLocalHour,
  defaultTargets,
  FIXTURE_OATS,
  FIXTURE_YOGURT,
  localDay,
  makeCheckIn,
  makeDiaryEntry,
  returningSettings,
  SECTION_IDS,
  seedJourney,
  shiftDay,
} from '../support/records';

/**
 * Journey 2: Food Logging across Today, Diary, and Progress (`TD-1`, `TD-2`, `FD-1`, `FD-2`, `NU-1`–`NU-8`, `PR-4`, `WB-1`).
 * Note: NU-9 (diary week strip) will be added once CH-1 merges into the integration branch.
 */
test.use({ serviceWorkers: 'block' });

test('[TD-1] [TD-2] [FD-1] [FD-2] [NU-1] [NU-2] [NU-3] [NU-4] [NU-5] [NU-6] [NU-7] [NU-8] [PR-4] [WB-1] food logging flows from Today through diary actions to Progress nutrition trends', async ({
  page,
}) => {
  test.slow();
  const today = localDay();
  const yesterday = shiftDay(today, -1);
  const twoDaysAgo = shiftDay(today, -2);

  await seedJourney(page, {
    settings: [returningSettings()],
    targets: [defaultTargets({ waterMl: 2000 })],
    checkIns: [makeCheckIn(shiftDay(today, -7), 2000, { proteinG: 140, carbsG: 200, fatG: 65 })],
    diaryEntries: [
      makeDiaryEntry(FIXTURE_YOGURT, {
        day: yesterday,
        grams: 150,
        sectionId: SECTION_IDS.lunch,
        loggedAt: atLocalHour(yesterday, 12, 30),
      }),
      makeDiaryEntry(FIXTURE_OATS, {
        day: twoDaysAgo,
        grams: 60,
        sectionId: SECTION_IDS.breakfast,
        loggedAt: atLocalHour(twoDaysAgo, 8, 0),
      }),
    ],
  });

  await test.step('TD-2 -> FD-1 -> FD-2: quick action from Today searches USDA offline and logs a serving', async () => {
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    await page
      .getByRole('group', { name: 'Quick actions' })
      .getByRole('button', { name: 'Log food' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?tab=recent`));

    await page.getByRole('tab', { name: 'Search' }).click();
    await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
    const results = page.getByRole('list', { name: 'Search results' });
    const oatsRow = results.getByRole('button', { name: new RegExp(`^${FIXTURE_OATS.name}`) });
    await expect(oatsRow).toBeVisible({ timeout: 30_000 });
    await oatsRow.click();

    const picker = page.getByRole('form', { name: `Serving of ${FIXTURE_OATS.name}` });
    await expect(picker).toBeVisible();
    await picker.getByRole('button', { name: /Unit/ }).click();
    await page.getByRole('option', { name: 'g', exact: true }).click();
    await picker.getByRole('textbox', { name: 'Amount' }).fill('100');
    await expect(picker.getByTestId('serving-preview')).toContainText('379 kcal');
    await picker.getByRole('button', { name: /^Add to / }).click();
    await expect(
      page
        .getByRole('region', { name: 'Notifications' })
        .getByText(new RegExp(`^Added ${FIXTURE_OATS.name}`)),
    ).toBeVisible();
  });

  await test.step('TD-1: Today remaining calories and protein update live after logging', async () => {
    await page.goto('/today');
    const card = page.getByTestId('nutrition-card');
    await expect(card).toContainText('1,621', { timeout: 15_000 });
    await expect(card).toContainText('kcal left');
    await card.getByRole('button', { name: 'Open diary' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
  });

  await test.step('NU-1 & NU-2: edit entry amount, delete with Undo, and verify axe on Diary', async () => {
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expectNoAxeViolations(page);

    await page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }).click();
    const sheet = page.getByRole('dialog', { name: FIXTURE_OATS.name });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('textbox', { name: 'Amount' }).fill('150');
    await sheet.getByRole('button', { name: 'Save changes' }).click();
    await expect(sheet).toBeHidden();
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }),
    ).toContainText('569 kcal');

    // Delete & Undo restores the entry
    await page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Delete' }).click();
    const toasts = page.getByRole('region', { name: 'Notifications' });
    await expect(
      toasts.getByText(`Deleted ${FIXTURE_OATS.name}. Press Undo to restore.`),
    ).toBeVisible();
    await toasts.getByRole('button', { name: 'Undo' }).click();
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }),
    ).toBeVisible();
  });

  await test.step('NU-3 & NU-8: copy yesterday and multi-select move to Dinner', async () => {
    await page.getByRole('button', { name: 'Copy yesterday' }).click();
    const copyDialog = page.getByRole('dialog', { name: 'Copy yesterday' });
    await expect(copyDialog).toBeVisible();
    await copyDialog.getByRole('button', { name: 'Copy to today' }).click();
    await expect(copyDialog).toBeHidden();
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_YOGURT.name}`) }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`^Select ${FIXTURE_YOGURT.name}`) }).click();
    const bulkBar = page.getByRole('region', { name: 'Selected foods' });
    await expect(bulkBar).toContainText('1 selected');
    await bulkBar.getByRole('button', { name: 'Move' }).click();
    const moveDialog = page.getByRole('dialog', { name: /Move/i });
    await expect(moveDialog).toBeVisible();
    await moveDialog.getByRole('radio', { name: 'Dinner' }).click();
    await moveDialog.getByRole('button', { name: 'Move' }).click();
    await expect(moveDialog).toBeHidden();
  });

  await test.step('NU-4, WB-1, NU-5, NU-6, NU-7: Quick add (above target neutral), water, complete day, and micronutrients', async () => {
    // Quick add enough energy to exceed the 2,000 kcal target and verify calm WB-1 wording (no guilt/red alarm)
    await page.goto(`/food/${today}/add?tab=quick&section=${SECTION_IDS.snacks}`);
    const form = page.getByRole('form', { name: 'Quick add' });
    await expect(form).toBeVisible({ timeout: 15_000 });
    await form.getByRole('textbox', { name: /^Calories/ }).fill('1500');
    await form.getByRole('textbox', { name: 'Protein (g)' }).fill('40');
    await form.getByRole('textbox', { name: /^Label/ }).fill('Recovery shake');
    await form.getByRole('button', { name: /^Add to / }).click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText(/^Added Recovery shake/),
    ).toBeVisible();

    await page.goto(`/food/${today}`);
    await expect(page.getByTestId('macro-summary').first()).toContainText(/above/i);
    await expect(page.getByRole('main')).not.toContainText(
      /over budget|exceeded limit|cheat|guilt/i,
    );

    // Water (NU-5)
    const waterPanel = page.getByTestId('water-panel');
    await waterPanel.getByRole('button', { name: 'Add 250 ml water' }).click();
    await expect(waterPanel).toContainText('250 ml');

    // Mark day complete (NU-6)
    const pill = page.getByTestId('completeness-pill');
    await pill.click();
    const completeDialog = page.getByRole('dialog', { name: 'Is this day complete?' });
    await completeDialog.getByRole('radio', { name: /^Complete/ }).check({ force: true });
    await completeDialog.getByRole('button', { name: 'Save' }).click();
    await expect(pill).toHaveText(/Day complete/);

    // Micronutrients drawer (NU-7)
    await page.getByRole('button', { name: 'Micronutrients' }).click();
    const microsSheet = page.getByRole('dialog', { name: 'Micronutrients' });
    await expect(microsSheet).toBeVisible();
    await expect(microsSheet.getByText(/Data incomplete/).first()).toBeVisible();
    await microsSheet.getByRole('button', { name: 'Close' }).click();
  });

  await test.step('PR-4: logged days appear in Progress -> Nutrition trends', async () => {
    await page.goto('/progress/nutrition');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('3 of 7 days logged').first()).toBeVisible({ timeout: 20_000 });
    await expectNoAxeViolations(page);
  });
});
