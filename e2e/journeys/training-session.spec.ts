import { randomUUID } from 'node:crypto';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  defaultTargets,
  installClock,
  makeCompletedWorkout,
  makeWeightMetric,
  returningSettings,
  seedJourney,
  shiftDay,
} from '../support/records';
import { finishWorkout } from '../support/finish';

/**
 * Journey 5: Training session end-to-end (`TD-1`, `TD-2`, `TR-3`, `TR-4`, `TR-7`, `TR-9`, `TR-10`, `TR-12`, `TR-13`, `TR-14`, `TR-15`, `PG-9`, `PR-1`, `PR-2`, `PR-8`, `BD-1`).
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[TD-1] [TD-2] [TR-3] [TR-4] [TR-7] [TR-9] [TR-10] [TR-12] [TR-13] [TR-14] [TR-15] [PG-9] [PR-1] [PR-2] [PR-8] [BD-1] full workout lifecycle from Today through rest timer, reload, PR, Strength Score, repeat, and Edit times', async ({
  page,
}) => {
  // Full workout lifecycle across Today, logger, rest clock, reload, strength score, and history edit (~123s alone on iphone-webkit) needs slow timeout.
  test.slow();

  const { today } = await installClock(page, '2026-12-06T10:00:00.000Z');
  const twoDaysAgo = shiftDay(today, -2);
  const fourDaysAgo = shiftDay(today, -4);
  const routineId = randomUUID();
  const programId = randomUUID();
  const benchSlotKey = randomUUID();
  const pullupSlotKey = randomUUID();

  const prior = makeCompletedWorkout({
    day: twoDaysAgo,
    name: 'Prior Push',
    routineId,
    readiness: 3,
    exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
    weightKg: 80,
    reps: 5,
    setCount: 2,
    bodyweightKg: 80,
  });
  const earlier = makeCompletedWorkout({
    day: fourDaysAgo,
    name: 'Earlier Push',
    routineId,
    readiness: 4,
    exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
    weightKg: 75,
    reps: 5,
    setCount: 2,
    bodyweightKg: 80,
  });

  await seedJourney(page, {
    settings: [
      returningSettings({
        profile: {
          equationSex: 'male',
          birthYearMonth: '1992-01',
          heightCm: 178,
          activityPal: 1.55,
          lifeStage: 'none',
        },
        training: {
          effort: 'rir',
          autoStartRest: true,
          wakeLock: true,
          haptics: true,
          sound: false,
          weekStart: 1,
          readinessPrompt: true,
        },
      }),
    ],
    targets: [defaultTargets()],
    bodyMetrics: [
      makeWeightMetric(fourDaysAgo, 80),
      makeWeightMetric(twoDaysAgo, 80),
      makeWeightMetric(today, 80),
    ],
    workouts: [prior.workout, earlier.workout],
    sets: [...prior.sets, ...earlier.sets],
    routines: [
      {
        id: routineId,
        name: 'Upper Bench & Pull',
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            key: benchSlotKey,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: 120,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: { min: 5, max: 5 },
                load: { value: 90, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
              {
                kind: 'working',
                reps: { min: 5, max: 5 },
                load: { value: 90, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'none', increment: null },
          },
          {
            key: pullupSlotKey,
            exerciseId: 'fx:Pullups',
            supersetGroup: null,
            restSec: 90,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: { min: 8, max: 8 },
                load: { value: 0, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'none', increment: null },
          },
        ],
      },
    ],
    programs: [
      {
        id: programId,
        name: 'Upper Plan',
        templateId: null,
        routineIds: [routineId],
        schedule: { type: 'rotation' },
        startDay: fourDaysAgo,
        deloadEveryWeeks: null,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
  });

  let beforeChestScore = 0;
  await test.step('PG-9 & PR-1 baseline: routine card shows estimated duration and Strength Score before PR', async () => {
    await page.goto('/train/routines');
    await expect(page.getByText('Upper Bench & Pull').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/about \d+ min/).first()).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto('/progress/strength');
    const chestGroup = page.getByTestId('group-chest');
    await expect(chestGroup).toContainText(/\d+/, { timeout: 20_000 });
    beforeChestScore = Number((await chestGroup.textContent())?.match(/\d+/)?.[0] ?? 0);
    expect(beforeChestScore).toBeGreaterThan(0);
  });

  await test.step('TD-1, TD-2 & TR-10: start today’s workout from Today in 2 taps with readiness', async () => {
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    const startBtn = page.getByRole('button', { name: 'Start Upper Bench & Pull' });
    await expect(startBtn).toBeVisible({ timeout: 15_000 });
    await startBtn.click(); // Tap 1

    const readinessDialog = page.getByRole('dialog');
    await expect(readinessDialog).toBeVisible();
    await expect(readinessDialog.getByText('How ready do you feel?')).toBeVisible();
    await readinessDialog.getByRole('radio', { name: /4\s*Good/i }).click(); // Tap 2

    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(page.getByText(/Readiness 4\/5/)).toBeVisible({ timeout: 20_000 });
  });

  await test.step('TR-3, TR-4, TR-7, TR-14 & TR-9: rest control, 1-tap set, page.clock timer, bodyweight trend, and reload', async () => {
    // TR-14: change bench rest from 2:00 to 1:00 on the exercise card
    const restTrigger = page.getByRole('button', {
      name: 'Rest 2:00, Barbell Bench Press',
    });
    await expect(restTrigger).toBeVisible({ timeout: 20_000 });
    await restTrigger.click();
    await page.getByRole('menuitemradio', { name: '1:00' }).click();
    await expect(
      page.getByRole('button', { name: 'Rest 1:00, Barbell Bench Press' }),
    ).toBeVisible();

    // TR-7 & BD-1: bodyweight Pull-Up reflects latest trend weight (80 kg)
    await expect(page.getByRole('heading', { name: 'Pull-Up' }).first()).toBeVisible();
    await expect(page.getByText(/Bodyweight load uses\s*80\s*kg/i)).toBeVisible();

    // TR-3: 1-tap complete Set 1 of Bench Press (90 kg x 5 beats prior 80 kg x 5 -> PR!)
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();

    // TR-4: advance rest timer under page.clock (15 s -> 0:45 remaining)
    await page.clock.runFor(15_000);
    await expect(page.getByText(/0:4[45]/)).toBeVisible();

    // TR-9: reload mid-workout -> active workout, completed set, and rest timer resume
    await page.reload();
    await expect(
      page.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
    ).toBeChecked({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Skip$/i })).toBeVisible();
    await page.getByRole('button', { name: /^Skip$/i }).click();
    await expectNoAxeViolations(page);

    // Complete Set 2 & Pull-Up Set 1, then finish
    await page.getByRole('checkbox', { name: /Complete Set 2, Barbell Bench Press/i }).click();
    await page.getByRole('button', { name: /^Skip$/i }).click();
    await page.getByRole('checkbox', { name: /Complete Set 1, Pull-Up/i }).click();
    await page.getByRole('button', { name: /^Skip$/i }).click();

    await finishWorkout(page);
  });

  await test.step('TR-9, TR-15, PR-1, PR-2 & PR-8: Finish summary shows PR, session comparison, Strength Score, and readiness trend', async () => {
    const summary = page.getByRole('dialog');
    await expect(summary).toBeVisible({ timeout: 20_000 });
    await expect(summary).toContainText(/New PR|Personal record/i);
    await expect(summary).toContainText(/Strength Score/i);
    const comparison = summary.getByTestId('session-comparison');
    await expect(comparison).toBeVisible();
    await expect(comparison).toContainText('Compared with earlier sessions');
    await expect(comparison).toContainText(/Volume .*(?:above|below|matching)/i);
    await summary.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
      timeout: 20_000,
    });

    await page.goto('/progress');
    await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
      timeout: 20_000,
    });
    const readinessCard = page.getByTestId('overview-readiness');
    await expect(readinessCard).toBeVisible({ timeout: 20_000 });
    await expect(readinessCard).toContainText(/workout|readiness/i);
    await readinessCard.getByRole('button', { name: /show data table/i }).click();
    const readinessTable = readinessCard.getByRole('table', {
      name: 'Readiness & volume data table',
    });
    await expect(readinessTable).toContainText('Upper Bench & Pull');
    await expect(readinessTable).toContainText('Prior Push');

    await page.goto('/progress/strength');
    await expect(page.getByRole('heading', { level: 1, name: /Strength Score/i })).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(
        async () => {
          const chestAfterText = (await page.getByTestId('group-chest').textContent()) ?? '';
          return Number(chestAfterText.match(/\d+/)?.[0] ?? 0);
        },
        { timeout: 20_000 },
      )
      .toBeGreaterThan(beforeChestScore);
    await expect(page.getByTestId('group-back')).toContainText(/\d+/, { timeout: 20_000 });
    await expectNoAxeViolations(page);
  });

  await test.step('TR-12 & TR-13: repeat finished workout from history and edit start/end time across days', async () => {
    await page.goto('/train/history');
    await expect(page.getByRole('heading', { level: 1, name: /History/i })).toBeVisible({
      timeout: 20_000,
    });
    await page
      .getByRole('link', { name: /Upper Bench & Pull/i })
      .first()
      .click();
    const editWorkout = page.getByRole('link', { name: 'Edit workout' });
    const editTimes = page.getByRole('button', { name: 'Edit times' });
    await expect(editWorkout.or(editTimes)).toBeVisible({ timeout: 20_000 });
    if (await editWorkout.isVisible()) await editWorkout.click();

    // Edit times (TR-13) on the completed workout: move 5 days back (`Dec 1`) and 55 min duration
    await expect(editTimes).toBeVisible({ timeout: 20_000 });
    await editTimes.click();
    const timesDialog = page.getByRole('dialog', { name: 'Edit times' });
    await expect(timesDialog).toBeVisible();
    const movedDay = shiftDay(today, -5);
    await timesDialog.getByLabel('Date').fill(movedDay);
    await timesDialog.getByLabel('Start time').fill('14:00');
    await timesDialog.getByLabel('End time').fill('14:55');
    await timesDialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(timesDialog).toBeHidden();

    // Verify history list reflects the new date (`Dec 1`) and 55-min duration (`TR-13`)
    await page.goto('/train/history');
    const movedHistoryRow = page
      .getByRole('link', { name: /Upper Bench & Pull/i })
      .filter({ hasText: /Dec 1/i })
      .first();
    await expect(movedHistoryRow).toBeVisible({ timeout: 20_000 });
    await expect(movedHistoryRow).toContainText(/55\s*m(?:in)?/i);

    // Verify moved workout appears on Progress exercise history Sessions table with shortDayLabel
    // (no year when movedDay is in the current year, year included otherwise; Q3-3-12 / Q3F-3c).
    const sameYear = movedDay.slice(0, 4) === today.slice(0, 4);
    const expectedMovedDate = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      ...(sameYear ? {} : { year: 'numeric' }),
      timeZone: 'UTC',
    }).format(new Date(`${movedDay}T12:00:00Z`));
    await page.goto('/progress/exercise/fx:Barbell_Bench_Press_-_Medium_Grip');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('region', { name: 'Personal records' })).toContainText('90 kg');
    const sessionsTable = page.getByRole('grid', { name: 'Sessions' });
    await expect(
      sessionsTable
        .getByRole('row')
        .filter({ hasText: 'Upper Bench & Pull' })
        .filter({ hasText: expectedMovedDate })
        .filter({ hasText: '111 kg' }),
    ).toBeVisible({ timeout: 20_000 });

    // Repeat past workout (TR-12) from history
    await page.goto('/train/history');
    await page
      .getByRole('link', { name: /Upper Bench & Pull/i })
      .first()
      .click();
    await expect(page.getByRole('button', { name: 'Repeat workout' })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('button', { name: 'Repeat workout' }).click();
    const readiness = page.getByRole('dialog');
    await expect(readiness).toBeVisible();
    await readiness.getByRole('radio', { name: /5\s*Great/i }).click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(page.getByLabel('Workout name')).toHaveValue('Upper Bench & Pull');
  });
});

// ActiveWorkoutBar `-15s`/`+15s` buttons include their visible text in aria-label (fixed by UI-refresh A) to satisfy WCAG 2.5.3.
test('[TR-4] [UX] active rest timer bar passes axe without label-content-name-mismatch (Q1-BUG-1)', async ({
  page,
}) => {
  await seedJourney(page, { settings: [returningSettings()] });
  await page.goto('/train');
  await page.getByRole('button', { name: 'Start empty workout' }).first().click();
  await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
  await page.getByRole('button', { name: 'Add exercise' }).first().click();
  const picker = page.getByRole('dialog', { name: 'Add exercise' });
  await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Bench Press');
  await picker
    .getByRole('button', { name: /Barbell Bench Press/i })
    .first()
    .click();
  await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
  await expect(page.getByRole('button', { name: 'Add 15 seconds to rest timer' })).toBeVisible();
  await expectNoAxeViolations(page);
});
