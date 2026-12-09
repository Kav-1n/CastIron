import { expect, expectNoAxeViolations, test } from '../support/journey';
import { returningSettings, seedJourney } from '../support/records';
import { finishWorkout } from '../support/finish';

/**
 * Journey 6: Programs & Progression (`PG-2`, `PG-3`, `PG-4`, `PG-5`, `PG-6`, `TR-3`).
 * Instantiates a program from a template (`upperLower4`), runs sessions across simulated weeks under `page.clock`
 * until a double-progression bump triggers and applies, flags pain to pause progression (banner & Exercise Detail
 * resume switch; multi-session bump suppression covered in unit/integration tests), and triggers a scheduled deload.
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[PG-2] [PG-3] [PG-4] [PG-5] [PG-6] [TR-3] template program schedules workouts, applies progression, pauses/resumes pain banner, and suggests deload', async ({
  page,
  isMobile,
}) => {
  // Multi-week simulated training progression (84-114s uncontested on iphone-webkit) needs 240s on shared WebKit.
  test.setTimeout(240_000);

  const startMs = Date.parse('2026-11-02T09:00:00.000Z'); // Monday
  await page.clock.install({ time: startMs });

  await seedJourney(page, {
    settings: [returningSettings()],
  });

  await test.step('PG-2 & PG-3: instantiate Upper/Lower 4-day with 4-week deload cadence on Rotation', async () => {
    await page.goto('/train/programs/new?template=upperLower4');
    await expect(page.getByRole('heading', { level: 1, name: 'Upper/Lower 4-day' })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('radio', { name: 'Rotation', exact: true }).click();
    const deloadSwitch = page.getByRole('switch', { name: /Scheduled deload/i });
    if (await deloadSwitch.count()) {
      const checked = await deloadSwitch.isChecked();
      if (!checked) await page.locator('label').filter({ has: deloadSwitch }).click();
    }
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Start program', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByRole('button', { name: /Start Upper A/i })).toBeVisible({
      timeout: 15_000,
    });
  });

  await test.step('PG-4 & TR-3: complete Upper A sets at top of rep range -> next Upper A suggests progression and applies', async () => {
    await page.getByRole('button', { name: /Start Upper A/i }).click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { name: 'Barbell Bench Press' }).first()).toBeVisible({
      timeout: 20_000,
    });

    // Fill 80 kg x 12 on all Barbell Bench Press sets (top of 8-12 rep range) and complete all sets
    const benchRegion = page.getByRole('region', { name: 'Barbell Bench Press' });
    if (!isMobile) {
      const weightInputs = benchRegion.getByRole('textbox', { name: /weight in/i });
      const repInputs = benchRegion.getByRole('textbox', { name: /reps/i });
      const count = await weightInputs.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i += 1) {
        await weightInputs.nth(i).fill('80');
        await repInputs.nth(i).fill('12');
      }
    } else {
      // Phone layout uses WorkoutNumberPad keypad instead of inline textboxes; entering via keypad + "Done & ✓" fills & completes each set.
      const weightButtons = benchRegion.getByRole('button', { name: /weight in/i });
      const benchUnchecked = benchRegion.getByRole('checkbox', { name: /^Complete Set/ });
      const count = await weightButtons.count();
      expect(count).toBeGreaterThan(0);
      for (let i = 0; i < count; i += 1) {
        await weightButtons.nth(i).click();
        const pad = page.getByRole('group', { name: 'Set value keypad' });
        await expect(pad).toBeVisible();
        await pad.getByRole('button', { name: '8', exact: true }).click();
        await pad.getByRole('button', { name: '0', exact: true }).click();
        await pad.getByRole('button', { name: 'Next', exact: true }).click();
        await pad.getByRole('button', { name: '1', exact: true }).click();
        await pad.getByRole('button', { name: '2', exact: true }).click();
        await pad.getByRole('button', { name: /^Done/ }).click();
        await expect(pad).toBeHidden({ timeout: 10_000 });
        await expect(benchUnchecked).toHaveCount(count - i - 1, { timeout: 10_000 });
        const skip = page.getByRole('button', { name: /^Skip$/i });
        if (await skip.isVisible()) await skip.click();
      }
    }

    const completeBoxes = page.getByRole('checkbox', { name: /^Complete Set/ });
    let remaining = await completeBoxes.count();
    while (remaining > 0) {
      await completeBoxes.first().click();
      await expect(completeBoxes).toHaveCount(remaining - 1, { timeout: 10_000 });
      const skip = page.getByRole('button', { name: /^Skip$/i });
      if (await skip.isVisible()) await skip.click();
      remaining -= 1;
    }

    await finishWorkout(page);
    await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
    await expect(page).toHaveURL(/\/train$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
      timeout: 20_000,
    });

    // Advance 7 days and skip through Lower A, Upper B, Lower B back to Upper A
    await page.clock.setFixedTime(startMs + 7 * 24 * 60 * 60 * 1000);
    await page.goto('/train');
    for (const dayName of ['Lower A', 'Upper B', 'Lower B']) {
      await expect(page.getByRole('button', { name: new RegExp(`^Start ${dayName}`) })).toBeVisible(
        {
          timeout: 15_000,
        },
      );
      await page.getByRole('button', { name: 'Skip day', exact: true }).click();
    }

    await expect(page.getByRole('button', { name: /Start Upper A/i })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: /Start Upper A/i }).click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    // Double progression bumped 80 -> 82.5 kg with a reason banner
    await expect(page.getByText(/All sets hit target — \+2\.5 kg/i)).toBeVisible({
      timeout: 20_000,
    });
    const benchNextRegion = page.getByRole('region', { name: 'Barbell Bench Press' });
    if (!isMobile) {
      await expect(
        benchNextRegion.getByRole('textbox', { name: /weight in/i }).first(),
      ).toHaveValue('82.5');
    } else {
      await expect(
        benchNextRegion.getByRole('button', { name: /weight in/i }).first(),
      ).toContainText('82.5');
    }
  });

  await test.step('PG-6: flagging pain shows progression-paused banner and Exercise Detail allows resuming', async () => {
    await page.getByRole('button', { name: /Barbell Bench Press options/i }).click();
    await page.getByRole('menuitem', { name: /Flag pain/i }).click();
    await expect(
      page.getByText(/Progression paused for Barbell Bench Press\. Listen to your body/i),
    ).toBeVisible();

    // Discard active workout, clear pain pause on Exercise Detail, and confirm cleared
    await page.getByRole('button', { name: 'Discard workout' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Discard workout' }).click();
    await expect(page).toHaveURL(/\/train$/);

    await page.goto('/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip');
    await expect(page.getByText(/resume in exercise preferences when ready/i)).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Resume progression' }).click();
    await expect(page.getByRole('switch', { name: /Pause progression/i })).not.toBeChecked();
  });

  await test.step('PG-5: advancing past 4 weeks triggers scheduled deload suggestion on /train', async () => {
    await page.clock.setFixedTime(startMs + 35 * 24 * 60 * 60 * 1000);
    await page.goto('/train');
    await expect(page.getByRole('button', { name: 'Start deload' })).toBeVisible({
      timeout: 20_000,
    });
    await expectNoAxeViolations(page);
  });
});
