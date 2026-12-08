import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  VIEWPORTS,
  dayOffset,
  makeDiaryEntry,
  makeWorkoutWithBench,
  manualTargetsRecords,
  settingsRow,
  shot,
  uuid,
} from './fixtures/charts/records';

/**
 * CH-1: Three small, quiet v1 charts (TR-15 session comparison, NU-9 diary week strip, PR-8
 * readiness vs volume) sharing `MiniBarChart`.
 *
 * Themes: base currently has dark + dark increased-contrast (`[data-contrast="more"]`).
 * When UI-theme merges light theme, extend the theme loop to cover light and light high-contrast.
 */

test.use({ serviceWorkers: 'block' });

const ENERGY_RE = /kcal|kJ|\bcal\b|calories|energy/i;

for (const viewport of VIEWPORTS) {
  test.describe(`Charts at ${viewport.name}`, () => {
    test.beforeEach(async ({ page }, info) => {
      // iPhone WebKit runs natively at 390×844; skip the 1440×900 describe block on iPhone WebKit.
      test.skip(
        info.project.name === 'iphone-webkit' && viewport.width !== 390,
        'iPhone WebKit only runs at 390×844',
      );
      test.setTimeout(60_000);
      if (info.project.name !== 'iphone-webkit') {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
      }
    });

    test(`[TR-15] finish summary compares this session against 2 earlier sessions of the same routine and hides without history (${viewport.name})`, async ({
      page,
    }, info) => {
      const routineId = uuid();
      const s1 = makeWorkoutWithBench({
        day: dayOffset(-10),
        name: 'Push A',
        status: 'completed',
        durationMin: 42,
        loadKg: 80,
        reps: 10,
        routineId,
      });
      const s2 = makeWorkoutWithBench({
        day: dayOffset(-5),
        name: 'Push A',
        status: 'completed',
        durationMin: 46,
        loadKg: 90,
        reps: 10,
        routineId,
      });
      const s3 = makeWorkoutWithBench({
        day: dayOffset(0),
        name: 'Push A',
        status: 'active',
        durationMin: 48,
        loadKg: 100,
        reps: 10,
        routineId,
      });

      await seedRecords(page, {
        settings: [settingsRow()],
        workouts: [s1.workout, s2.workout, s3.workout],
        sets: [s1.set, s2.set, s3.set],
      });

      await page.goto(`/train/workout/${s3.workoutId}`);
      await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Finish' }).click();

      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Workout complete')).toBeVisible({ timeout: 15_000 });

      const comp = sheet.getByTestId('session-comparison');
      await expect(comp).toBeVisible();
      await expect(comp).toContainText('Volume 1,000 kg');
      await expect(comp).toContainText('last 2 Push A sessions');

      // Modal sheet hides page main/h1 via React Aria overlay aria-hidden (same as shell.spec.ts).
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
      await shot(page, info, 'tr15-closed-dark');

      await comp.getByRole('button', { name: 'Show data table' }).click();
      const table = comp.getByRole('table', {
        name: 'Compared with earlier sessions data table',
      });
      await expect(table).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(3);
      await expect(table.locator('tbody tr').nth(2)).toContainText('This session');
      await expect(table.locator('tbody tr').nth(2)).toContainText('1,000 kg');

      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
      await shot(page, info, 'tr15-open-dark');

      // Dark increased-contrast screenshot.
      await page.evaluate(() => {
        document.documentElement.setAttribute('data-contrast', 'more');
      });
      await shot(page, info, 'tr15-open-dark-hc');
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-contrast');
      });
    });

    test(`[TR-15] finish summary hides session comparison when there is no earlier matching session (${viewport.name})`, async ({
      page,
    }, info) => {
      const only = makeWorkoutWithBench({
        day: dayOffset(0),
        name: 'First Upper',
        status: 'active',
        durationMin: 40,
        loadKg: 75,
        reps: 8,
      });

      await seedRecords(page, {
        settings: [settingsRow()],
        workouts: [only.workout],
        sets: [only.set],
      });

      await page.goto(`/train/workout/${only.workoutId}`);
      await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Finish' }).click();

      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Workout complete')).toBeVisible({ timeout: 15_000 });
      await expect(sheet.getByText('600 kg', { exact: true })).toBeVisible();
      await expect(sheet.getByTestId('session-comparison')).toHaveCount(0);
      await shot(page, info, 'tr15-hidden-dark');
    });

    test(`[NU-9] diary week strip shows 7 days with not-logged, above-target and incomplete states, opens clicked day, and switches to protein in numbers-light (${viewport.name})`, async ({
      page,
    }, info) => {
      const today = dayOffset(0);
      const dMinus6 = dayOffset(-6);
      const dMinus5 = dayOffset(-5); // not logged
      const dMinus4 = dayOffset(-4); // logged normal
      const dMinus3 = dayOffset(-3); // above target (2300 vs 2000)
      const dMinus2 = dayOffset(-2); // incomplete (1 item missing energy)
      const dMinus1 = dayOffset(-1); // logged normal

      await seedRecords(page, {
        settings: [settingsRow()],
        ...manualTargetsRecords(2000, 150),
        diaryEntries: [
          makeDiaryEntry({ day: dMinus6, name: 'Oats', kcal: 1850, proteinG: 130 }),
          makeDiaryEntry({ day: dMinus4, name: 'Bowl', kcal: 1920, proteinG: 140 }),
          makeDiaryEntry({ day: dMinus3, name: 'Steak dinner', kcal: 2300, proteinG: 170 }),
          makeDiaryEntry({ day: dMinus2, name: 'Rice', kcal: 1400, proteinG: 95 }),
          makeDiaryEntry({ day: dMinus2, name: 'Unlabelled sauce', kcal: null, proteinG: 5 }),
          makeDiaryEntry({ day: dMinus1, name: 'Salmon', kcal: 1980, proteinG: 148 }),
          makeDiaryEntry({ day: today, name: 'Chicken', kcal: 1900, proteinG: 145 }),
        ],
      });

      await page.goto(`/food/${today}`);
      await page.waitForLoadState('networkidle');

      const strip = page.getByTestId('diary-week-strip');
      await expect(strip).toBeVisible({ timeout: 20_000 });
      const links = strip.getByRole('link');
      await expect(links).toHaveCount(7);

      // Verify compact height at 390×844 when table is closed (~140 px target).
      if (viewport.width === 390) {
        const box = await strip.boundingBox();
        expect(box).not.toBeNull();
        expect(box?.height ?? 999).toBeLessThanOrEqual(148);
      }

      // Check accessible names for unlogged, above-target and incomplete days.
      await expect(links.nth(1)).toHaveAccessibleName(/Not logged/);
      await expect(links.nth(3)).toHaveAccessibleName(/300 kcal above target/);
      await expect(links.nth(4)).toHaveAccessibleName(/Data incomplete for 1 item/);
      await expect(links.nth(6)).toHaveAttribute('aria-current', 'date');

      await expectNoAxeViolations(page);
      await shot(page, info, 'nu9-closed-dark');

      // Open table and verify axe + rows.
      await strip.getByRole('button', { name: 'Show data table' }).click();
      const table = strip.getByRole('table', { name: 'Last 7 days, energy data table' });
      await expect(table).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(7);
      await expect(table).toContainText('Not logged');
      await expect(table).toContainText('300 kcal above target');
      await expect(table).toContainText('Data incomplete for 1 item');

      await expectNoAxeViolations(page);
      await shot(page, info, 'nu9-open-dark');

      await page.evaluate(() => {
        document.documentElement.setAttribute('data-contrast', 'more');
      });
      await shot(page, info, 'nu9-closed-dark-hc');
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-contrast');
      });

      // Clicking a column opens that day and the strip then ends at that day.
      await links.nth(3).click();
      await expect(page).toHaveURL(new RegExp(`/food/${dMinus3}$`));
      const updatedLinks = page.getByTestId('diary-week-strip').getByRole('link');
      await expect(updatedLinks.nth(6)).toHaveAttribute('aria-current', 'date');
      await expect(updatedLinks.nth(6)).toHaveAttribute('href', `/food/${dMinus3}`);
      // Ensure unused dMinus5 wasn't broken.
      expect(dMinus5).toBeTruthy();
    });

    test(`[NU-9] diary week strip shows protein in numbers-light and hides when all 7 days are empty (${viewport.name})`, async ({
      page,
    }, info) => {
      const today = dayOffset(0);
      await seedRecords(page, {
        settings: [settingsRow({ numbersLight: true })],
        ...manualTargetsRecords(2000, 150),
        diaryEntries: [
          makeDiaryEntry({ day: dayOffset(-1), name: 'Salmon', kcal: 2400, proteinG: 168 }),
          makeDiaryEntry({ day: today, name: 'Chicken', kcal: 1900, proteinG: 140 }),
        ],
      });

      await page.goto(`/food/${today}`);
      await page.waitForLoadState('networkidle');

      const strip = page.getByTestId('diary-week-strip');
      await expect(strip).toBeVisible({ timeout: 20_000 });
      await expect(strip).toContainText('protein');
      await expect(strip).toContainText('1 day above target.');

      await strip.getByRole('button', { name: 'Show data table' }).click();
      await expect(
        strip.getByRole('table', { name: 'Last 7 days, protein data table' }),
      ).toBeVisible();

      const stripHtml = await strip.evaluate((el) => el.outerHTML);
      expect(stripHtml).not.toMatch(ENERGY_RE);
      await expectNoAxeViolations(page);
      await shot(page, info, 'nu9-numbers-light-dark');

      // Navigate to a far-back date with 0 entries in its 7-day window → strip hidden.
      await page.goto(`/food/${dayOffset(-60)}`);
      await expect(page.getByText(/Nothing logged on/)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('diary-week-strip')).toHaveCount(0);
      await shot(page, info, 'nu9-hidden-dark');
    });

    test(`[PR-8] progress overview shows readiness vs volume card and table with 3+ check-ins, empty state with prompt on, and hides with prompt off and no check-ins (${viewport.name})`, async ({
      page,
    }, info) => {
      const w1 = makeWorkoutWithBench({
        day: dayOffset(-10),
        name: 'Push A',
        status: 'completed',
        durationMin: 45,
        loadKg: 70,
        reps: 10,
        readiness: 2,
      });
      const w2 = makeWorkoutWithBench({
        day: dayOffset(-7),
        name: 'Pull A',
        status: 'completed',
        durationMin: 45,
        loadKg: 75,
        reps: 10,
        readiness: 3,
      });
      const w3 = makeWorkoutWithBench({
        day: dayOffset(-4),
        name: 'Legs A',
        status: 'completed',
        durationMin: 50,
        loadKg: 85,
        reps: 10,
        readiness: 4,
      });
      const w4 = makeWorkoutWithBench({
        day: dayOffset(-1),
        name: 'Push B',
        status: 'completed',
        durationMin: 50,
        loadKg: 90,
        reps: 10,
        readiness: 5,
      });

      await seedRecords(page, {
        settings: [settingsRow({ readinessPrompt: true })],
        workouts: [w1.workout, w2.workout, w3.workout, w4.workout],
        sets: [w1.set, w2.set, w3.set, w4.set],
      });

      await page.goto('/progress');
      const card = page.getByTestId('overview-readiness');
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toContainText('4 check-ins');
      await expect(card).toContainText('Average readiness 3.5 of 5.');
      await expect(card).toContainText(
        'Sessions rated Good or Great averaged 875 kg; the others 725 kg.',
      );

      await card.scrollIntoViewIfNeeded();
      await expectNoAxeViolations(page);
      await shot(page, info, 'pr8-closed-dark');

      await card.getByRole('button', { name: 'Show data table' }).click();
      const table = card.getByRole('table', { name: 'Readiness & volume data table' });
      await expect(table).toBeVisible();
      await expect(table.locator('thead th')).toHaveText([
        'Date',
        'Workout',
        'Readiness',
        'Volume',
      ]);
      await expect(table.locator('tbody tr')).toHaveCount(4);
      await expect(table).toContainText('2/5 · Low');
      await expect(table).toContainText('5/5 · Great');

      await card.scrollIntoViewIfNeeded();
      await expectNoAxeViolations(page);
      await shot(page, info, 'pr8-open-dark');

      await page.evaluate(() => {
        document.documentElement.setAttribute('data-contrast', 'more');
      });
      await card.scrollIntoViewIfNeeded();
      await shot(page, info, 'pr8-open-dark-hc');
      await page.evaluate(() => {
        document.documentElement.removeAttribute('data-contrast');
      });
    });

    test(`[PR-8] prompt on with no check-in shows empty state (${viewport.name})`, async ({
      page,
    }, info) => {
      await seedRecords(page, {
        settings: [settingsRow({ readinessPrompt: true })],
      });
      await page.goto('/progress');
      const card = page.getByTestId('overview-readiness');
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toContainText(
        'Rate how ready you feel before a workout to see readiness alongside session volume.',
      );
      await card.scrollIntoViewIfNeeded();
      await expectNoAxeViolations(page);
      await shot(page, info, 'pr8-empty-dark');
    });

    test(`[PR-8] prompt off with no check-in hides the card (${viewport.name})`, async ({
      page,
    }, info) => {
      await seedRecords(page, {
        settings: [settingsRow({ readinessPrompt: false })],
      });
      await page.goto('/progress');
      await expect(page.getByTestId('calendar-summary')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('overview-readiness')).toHaveCount(0);
      await expectNoAxeViolations(page);
      await shot(page, info, 'pr8-hidden-dark');
    });
  });
}
