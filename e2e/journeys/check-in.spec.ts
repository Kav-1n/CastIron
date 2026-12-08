import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  atLocalHour,
  defaultTargets,
  FIXTURE_OATS,
  localDay,
  makeCheckIn,
  makeDiaryEntry,
  makeWeightMetric,
  returningSettings,
  seedJourney,
  shiftDay,
} from '../support/records';

/**
 * Journey 8: Weekly adaptive check-in (`TG-2`, `TG-3`, `NU-6`, `BD-1`, `TD-1`).
 * Seeds >= 14 days of weigh-ins and completed diary days under `page.clock`, verifies the adaptive check-in
 * proposes updated targets, and tests both Keep current (leaves targets unchanged) and Accept (updates Today).
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[TG-2] [TG-3] [NU-6] [BD-1] [TD-1] two weeks of weigh-ins and completed days trigger check-in proposal; Keep current vs Accept update Today', async ({
  page,
}) => {
  // Multi-week check-in proposal, Keep/Undo/Accept, and Today target verification need slow timeout.
  test.slow();

  const checkInDate = new Date('2026-12-21T09:00:00.000Z'); // Monday (weekday 1)
  await page.clock.install({ time: checkInDate });
  const today = localDay(checkInDate);

  // Build 18 days of weigh-ins + complete diary entries (~2,200 kcal/day with downward weight trend)
  const bodyMetrics: Record<string, unknown>[] = [];
  const diaryEntries: Record<string, unknown>[] = [];
  const dayStatus: Record<string, unknown>[] = [];

  for (let offset = -18; offset <= -1; offset += 1) {
    const day = shiftDay(today, offset);
    if (offset % 2 === 0 || offset >= -4) {
      bodyMetrics.push(makeWeightMetric(day, 90 + offset * 0.06));
    }
    // ~580 g oats = ~2,198 kcal/day
    diaryEntries.push(
      makeDiaryEntry(FIXTURE_OATS, {
        day,
        grams: 580,
        loggedAt: atLocalHour(day, 12, 0),
      }),
    );
    dayStatus.push({
      id: `00000000-0000-4000-8000-${String(offset + 100).padStart(12, '0')}`,
      day,
      complete: true,
      note: '',
    });
  }

  await seedJourney(page, {
    settings: [
      returningSettings({
        profile: {
          equationSex: 'male',
          birthYearMonth: '1990-01',
          heightCm: 178,
          activityPal: 1.55,
          lifeStage: 'none',
        },
      }),
    ],
    targets: [
      defaultTargets({
        mode: 'adaptive',
        goal: 'maintain',
        checkInWeekday: checkInDate.getUTCDay(),
      }),
    ],
    checkIns: [makeCheckIn(shiftDay(today, -20), 2200, { kind: 'initial', goal: 'maintain' })],
    bodyMetrics,
    diaryEntries,
    dayStatus,
  });

  // Enable Castiron's WCAG 2.2.1 Undo toast persistence so the 8s auto-dismiss timer cannot detach Undo mid-click under CI load.
  await page.evaluate(() => {
    window.localStorage.setItem('castiron.toast.persist', 'true');
  });

  await test.step('TD-1 & TG-2: Today shows weekly check-in card with adaptive proposal', async () => {
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText('Your weekly check-in is ready')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('nutrition-card')).toContainText('2,200');
    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Weekly check-in' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'Proposed targets' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  await test.step('TG-3: Keep current leaves Today targets at 2,200 kcal; Undo lets us Accept instead', async () => {
    await page.getByRole('button', { name: 'Keep current' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByTestId('nutrition-card')).toContainText('2,200');

    // Undo the Keep current check-in so we can Accept the proposed change and confirm Today updates
    const toasts = page.getByRole('region', { name: 'Notifications' });
    await expect(toasts.getByText('Kept your current targets')).toBeVisible();
    await toasts.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('Your weekly check-in is ready')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Review' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    const proposedText =
      (await page
        .getByRole('table')
        .getByRole('row', { name: /^Energy/ })
        .getByRole('cell')
        .nth(1)
        .textContent()) ?? '';
    const proposedDigits = proposedText.match(/[\d,]+/)?.[0] ?? '';
    expect(proposedDigits).not.toBe('');
    expect(proposedDigits).not.toBe('2,200');

    await page.getByRole('button', { name: 'Accept' }).click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByTestId('nutrition-card')).toContainText(proposedDigits, {
      timeout: 15_000,
    });
  });
});
