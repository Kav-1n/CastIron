import { readFileSync } from 'node:fs';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  atUtcHour,
  defaultTargets,
  FIXTURE_OATS,
  installClock,
  makeCheckIn,
  makeCompletedWorkout,
  makeDiaryEntry,
  makeWeightMetric,
  returningSettings,
  seedJourney,
  shiftDay,
} from '../support/records';

/**
 * Journey 12: Settings & Wellbeing (`WB-2`, `WB-6`, `PL-8`, `TR-11`).
 * - Turning on Numbers-light hides energy and weight values across Today, Food, Progress, Check-in, and triggers
 *   a valid workout share card PNG download (`TR-11`; neutral over-target copy `[WB-1]` is verified in `food-logging.spec.ts`).
 * - Changing mass and energy units in Settings (`PL-8`) applies consistently across Food, Train, and Body.
 * Note: Update deferral during an active workout (`PL-2`) is already covered end-to-end by B8 in
 * `e2e/settings-general.spec.ts`.
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[WB-2] [WB-6] [PL-8] [TR-11] Numbers-light hides energy & weight across all surfaces and downloads share card PNG, and unit changes propagate across Food, Train, and Body', async ({
  page,
}) => {
  // Cross-feature wellbeing, axe, workout unit inheritance, and share card flow needs slow timeout.
  test.slow();
  const { today } = await installClock(page, '2026-12-06T10:00:00.000Z');
  const yesterday = shiftDay(today, -1);

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => false,
    });
  });

  const completed = makeCompletedWorkout({
    day: today,
    name: 'Share Session',
    exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
    weightKg: 100,
    reps: 5,
    setCount: 2,
    bodyweightKg: 82,
  });

  await seedJourney(page, {
    settings: [
      returningSettings({
        profile: {
          equationSex: 'male',
          birthYearMonth: '1993-01',
          heightCm: 178,
          activityPal: 1.55,
          lifeStage: 'none',
        },
      }),
    ],
    targets: [defaultTargets()],
    checkIns: [makeCheckIn(shiftDay(today, -7), 2400)],
    diaryEntries: [
      makeDiaryEntry(FIXTURE_OATS, {
        day: today,
        grams: 100,
        loggedAt: atUtcHour(today, 8, 0),
      }),
      makeDiaryEntry(FIXTURE_OATS, {
        day: yesterday,
        grams: 100,
        loggedAt: atUtcHour(yesterday, 8, 0),
      }),
      makeDiaryEntry(FIXTURE_OATS, {
        day: shiftDay(today, -2),
        grams: 100,
        loggedAt: atUtcHour(shiftDay(today, -2), 8, 0),
      }),
    ],
    bodyMetrics: [makeWeightMetric(yesterday, 82), makeWeightMetric(today, 82)],
    workouts: [completed.workout],
    sets: completed.sets,
  });

  await test.step('WB-2: enable Numbers-light and verify energy & body weight are hidden across Today, Food, Progress, and Check-in', async () => {
    await page.goto('/settings/wellbeing');
    await expect(page.getByRole('group', { name: 'Wellbeing' })).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);

    const nlSwitch = page.getByRole('switch', { name: /^Numbers-light mode/ });
    await page.locator('label').filter({ has: nlSwitch }).click();
    await expect(nlSwitch).toBeChecked();

    // Today hides kcal & weight sparkline/numbers while keeping protein
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('nutrition-card')).toContainText(/Protein/i);
    await expect(page.getByRole('main')).not.toContainText(/\bkcal\b|\bkJ\b/i);
    await expect(page.getByRole('main')).not.toContainText(/82(\.0)?\s*kg/i);

    // Food diary renders seeded entry (positive anchor) while hiding kcal/kJ
    await page.goto(`/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${FIXTURE_OATS.name}`) }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('main')).not.toContainText(/\bkcal\b|\bkJ\b/i);

    // Progress renders overview nutrition card (positive anchor) while hiding body weight & kcal/kJ
    await page.goto('/progress');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('overview-nutrition')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('overview-body')).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText(/\bkcal\b|\bkJ\b/i);

    // Check-in pauses calmly without numbers
    await page.goto('/check-in');
    await expect(
      page.getByText(
        'Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume.',
      ),
    ).toBeVisible({ timeout: 15_000 });

    // Targets disclaimer (WB-6)
    await page.goto('/targets');
    await expect(page.getByText(/^Not medical advice\./)).toBeVisible({ timeout: 15_000 });
  });

  await test.step('TR-11 & WB-2: workout share card generates a valid non-empty PNG while Numbers-light is active', async () => {
    await page.goto(`/train/workout/${String(completed.workout['id'])}`);
    await expect(page.getByRole('button', { name: 'Share summary card' })).toBeVisible({
      timeout: 20_000,
    });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Share summary card' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`castiron-workout-${today}.png`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const bytes = readFileSync(filePath);
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    expect(bytes.subarray(12, 16).toString('ascii')).toBe('IHDR');
    expect(bytes.readUInt32BE(16)).toBeGreaterThanOrEqual(400);
    expect(bytes.readUInt32BE(20)).toBeGreaterThanOrEqual(400);
    expect(bytes.includes(Buffer.from('IDAT', 'ascii'))).toBe(true);
    expect(bytes.includes(Buffer.from('IEND', 'ascii'))).toBe(true);
    expect(bytes.length).toBeGreaterThan(1024);
  });

  await test.step('PL-8: turn Numbers-light off, switch to lb and kJ in Settings, and verify across Food, Body, and Train', async () => {
    await page.goto('/settings/wellbeing');
    const nlSwitch = page.getByRole('switch', { name: /^Numbers-light mode/ });
    await page.locator('label').filter({ has: nlSwitch }).click();
    await expect(nlSwitch).not.toBeChecked();

    await page.goto('/settings/general');
    await expect(
      page.getByRole('group', { name: /Mass|Weight/i }).or(page.getByText('Kilograms (kg)')),
    ).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('radio', { name: 'Pounds (lb)' }).click();
    await page.getByRole('radio', { name: 'Kilojoules (kJ)' }).click();
    await expectNoAxeViolations(page);

    // Food shows kJ
    await page.goto(`/food/${today}`);
    await expect(page.getByTestId('macro-summary').first()).toContainText(/(?:\b|\d)kJ\b/i, {
      timeout: 15_000,
    });

    // Body converts and shows lb
    await page.goto('/body');
    await expect(page.getByRole('main')).toContainText(/(?:\b|\d)lb\b/i, { timeout: 15_000 });

    // Train uses lb for fresh exercises with no prior kg set history
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Add exercise' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Add exercise' });
    await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Squat');
    await picker
      .getByRole('button', { name: /Barbell Squat/i })
      .first()
      .click();
    await expect(
      page
        .getByRole('textbox', { name: /weight in lb/i })
        .or(page.getByRole('button', { name: /weight in lb/i }))
        .first(),
    ).toBeVisible({
      timeout: 15_000,
    });

    // Progress shows kJ and lb
    await page.goto('/progress/nutrition');
    await expect(page.getByRole('main')).toContainText(/(?:\b|\d)kJ\b/i, { timeout: 20_000 });
    await page.goto('/progress/exercise/fx:Barbell_Bench_Press_-_Medium_Grip');
    await expect(page.getByRole('main')).toContainText(/(?:\b|\d)lb\b/i, { timeout: 20_000 });
  });
});
