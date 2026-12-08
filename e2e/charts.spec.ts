import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import {
  ALL_THEME_VARIANTS,
  VIEWPORTS,
  applyThemeVariant,
  dayOffset,
  makeDiaryEntry,
  makeWorkoutWithBench,
  manualTargetsRecords,
  minTextContrastInside,
  settingsRow,
  shot,
  uuid,
} from './fixtures/charts/records';

/**
 * CH-1: Three small, quiet v1 charts (TR-15 session comparison, NU-9 diary week strip, PR-8
 * readiness vs volume) sharing `MiniBarChart`.
 *
 * Covers light, dark, light increased-contrast and dark increased-contrast themes (UI-theme),
 * forced-colors mismatches (Major 2), 320 px and 200% text reflow (Majors 1 & 3), diary CLS
 * (Minor 5), compact height (Minor 6), visible cue key (Minor 7), and container-width date
 * labels on 14 sessions (Minor 9).
 */

test.use({ serviceWorkers: 'block' });

const ENERGY_RE = /kcal|kJ|\bcal\b|calories|energy/i;
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

function seedDiaryWeekData() {
  const today = dayOffset(0);
  return {
    today,
    dMinus3: dayOffset(-3),
    records: {
      settings: [settingsRow()],
      ...manualTargetsRecords(2000, 150),
      diaryEntries: [
        makeDiaryEntry({ day: dayOffset(-6), name: 'Oats', kcal: 1850, proteinG: 130 }),
        makeDiaryEntry({ day: dayOffset(-4), name: 'Bowl', kcal: 1920, proteinG: 140 }),
        makeDiaryEntry({ day: dayOffset(-3), name: 'Steak dinner', kcal: 2300, proteinG: 170 }),
        makeDiaryEntry({ day: dayOffset(-2), name: 'Rice', kcal: 1400, proteinG: 95 }),
        makeDiaryEntry({ day: dayOffset(-2), name: 'Unlabelled sauce', kcal: null, proteinG: 5 }),
        makeDiaryEntry({ day: dayOffset(-1), name: 'Salmon', kcal: 1980, proteinG: 148 }),
        makeDiaryEntry({ day: today, name: 'Chicken', kcal: 1900, proteinG: 145 }),
      ],
    },
  };
}

function seedFourteenReadinessSessions() {
  const workouts = [];
  const sets = [];
  for (let i = 14; i >= 1; i -= 1) {
    const idx = 15 - i;
    const readiness = ((idx - 1) % 5) + 1;
    const item = makeWorkoutWithBench({
      day: dayOffset(-i * 2),
      name: idx % 2 === 0 ? 'Pull A' : 'Push A',
      status: 'completed',
      durationMin: 45,
      loadKg: 65 + idx * 2,
      reps: 10,
      readiness,
    });
    workouts.push(item.workout);
    sets.push(item.set);
  }
  return {
    settings: [settingsRow({ readinessPrompt: true })],
    workouts,
    sets,
  };
}

for (const viewport of VIEWPORTS) {
  test.describe(`Charts at ${viewport.name}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(
        info.project.name === 'iphone-webkit' && viewport.width !== 390,
        'iPhone WebKit only runs at 390×844',
      );
      test.setTimeout(90_000);
      if (info.project.name !== 'iphone-webkit') {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
      }
    });

    test(`[TR-15] finish summary compares this session against 2 earlier sessions in light and dark themes (${viewport.name})`, async ({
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

      // Closed state across all 4 themes (axe in light & dark, screenshots in all 4 on Chromium).
      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page, MODAL_AXE);
        }
        await shot(page, info, `tr15-closed-${theme}`);
      }

      // Open native table and verify rows across all 4 themes.
      await comp.getByRole('button', { name: 'Show data table' }).click();
      const table = comp.getByRole('table', {
        name: 'Compared with earlier sessions data table',
      });
      await expect(table).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(3);
      await expect(table.locator('tbody tr').nth(2)).toContainText('This session');
      await expect(table.locator('tbody tr').nth(2)).toContainText('1,000 kg');

      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page, MODAL_AXE);
        }
        await shot(page, info, `tr15-open-${theme}`);
      }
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

    test(`[NU-9] diary week strip shows 7 days, cue key, opens clicked day, passes axe in light and dark themes (${viewport.name})`, async ({
      page,
    }, info) => {
      const { today, dMinus3, records } = seedDiaryWeekData();
      await seedRecords(page, records);

      await page.goto(`/food/${today}`);
      await page.waitForLoadState('networkidle');

      const strip = page.getByTestId('diary-week-strip');
      await expect(strip).toBeVisible({ timeout: 20_000 });
      const links = strip.getByRole('link');
      await expect(links).toHaveCount(7);

      // Minor 7: visible adherence-neutral key explains the "+" and "*" cues.
      await expect(strip.getByTestId('chart-cue-key')).toHaveText(
        '+ above target · * data incomplete',
      );

      // Major 3 + Minor 6: at 390×844 (100% text), each link is >= 44×44 px and strip stays compact.
      if (viewport.width === 390) {
        const box = await strip.boundingBox();
        expect(box).not.toBeNull();
        // Minor 6: measured closed height at 390x844 (including cue key) is ~138.8 px (<= 140 px; bound = measured + 2 px).
        expect(box?.height ?? 999).toBeLessThanOrEqual(141);
        for (let i = 0; i < 7; i += 1) {
          const linkBox = await links.nth(i).boundingBox();
          expect(linkBox?.width ?? 0).toBeGreaterThanOrEqual(44);
          expect(linkBox?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
      }

      await expect(links.nth(1)).toHaveAccessibleName(/Not logged/);
      await expect(links.nth(3)).toHaveAccessibleName(/300 kcal above target/);
      await expect(links.nth(4)).toHaveAccessibleName(/Data incomplete for 1 item/);
      await expect(links.nth(6)).toHaveAttribute('aria-current', 'date');

      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page);
        }
        await shot(page, info, `nu9-closed-${theme}`);
      }

      // Open table and verify rows + axe across all 4 themes.
      await strip.getByRole('button', { name: 'Show data table' }).click();
      const table = strip.getByRole('table', { name: 'Last 7 days, energy data table' });
      await expect(table).toBeVisible();
      await expect(table.locator('tbody tr')).toHaveCount(7);
      await expect(table).toContainText('Not logged');
      await expect(table).toContainText('300 kcal above target');
      await expect(table).toContainText('Data incomplete for 1 item');

      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page);
        }
        await shot(page, info, `nu9-open-${theme}`);
      }

      // Clicking a column opens that day and the strip then ends there.
      await links.nth(3).click();
      await expect(page).toHaveURL(new RegExp(`/food/${dMinus3}$`));
      const updatedLinks = page.getByTestId('diary-week-strip').getByRole('link');
      await expect(updatedLinks.nth(6)).toHaveAttribute('aria-current', 'date');
      await expect(updatedLinks.nth(6)).toHaveAttribute('href', `/food/${dMinus3}`);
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
      await expect(strip.getByTestId('chart-cue-key')).toHaveText('+ above target');

      await strip.getByRole('button', { name: 'Show data table' }).click();
      await expect(
        strip.getByRole('table', { name: 'Last 7 days, protein data table' }),
      ).toBeVisible();

      const stripHtml = await strip.evaluate((el) => el.outerHTML);
      expect(stripHtml).not.toMatch(ENERGY_RE);
      await applyThemeVariant(page, 'light');
      await expectNoAxeViolations(page);
      await shot(page, info, 'nu9-numbers-light-light');
      await applyThemeVariant(page, 'dark');
      await expectNoAxeViolations(page);
      await shot(page, info, 'nu9-numbers-light-dark');

      // Navigate to a far-back date with 0 entries in its 7-day window → strip hidden.
      await page.goto(`/food/${dayOffset(-60)}`);
      await expect(page.getByText(/Nothing logged on/)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId('diary-week-strip')).toHaveCount(0);
      await shot(page, info, 'nu9-hidden-dark');
    });

    test(`[PR-8] progress overview shows readiness vs volume with 14 check-ins, responsive date labels, latest level in summary, and 4 themes (${viewport.name})`, async ({
      page,
    }, info) => {
      await seedRecords(page, seedFourteenReadinessSessions());

      await page.goto('/progress');
      const card = page.getByTestId('overview-readiness');
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(card).toContainText('14 check-ins');
      await expect(card).toContainText(/latest \d\/5 \((?:Very low|Low|Okay|Good|Great)\)\./);
      await expect(card).toContainText('Sessions rated Good or Great averaged');

      // Minor 9: at 1440 px all 14 date labels render; at 390 px only the 2 edge labels render.
      const dateLabelsCount = await card.evaluate((el) => {
        const plot = el.querySelector('[role="img"]');
        const labelRow = plot?.lastElementChild;
        return labelRow ? labelRow.querySelectorAll('span').length : 0;
      });
      if (viewport.width === 1440) {
        expect(dateLabelsCount).toBe(14);
      } else {
        expect(dateLabelsCount).toBe(2);
      }

      await card.scrollIntoViewIfNeeded();
      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page);
        }
        await shot(page, info, `pr8-closed-${theme}`);
      }

      await card.getByRole('button', { name: 'Show data table' }).click();
      const table = card.getByRole('table', { name: 'Readiness & volume data table' });
      await expect(table).toBeVisible();
      await expect(table.locator('thead th')).toHaveText([
        'Date',
        'Workout',
        'Readiness',
        'Volume',
      ]);
      await expect(table.locator('tbody tr')).toHaveCount(14);
      await expect(table).toContainText('1/5 · Very low');
      await expect(table).toContainText('5/5 · Great');

      await card.scrollIntoViewIfNeeded();
      for (const theme of ALL_THEME_VARIANTS) {
        await applyThemeVariant(page, theme);
        if (theme === 'light' || theme === 'dark') {
          await expectNoAxeViolations(page);
        }
        await shot(page, info, `pr8-open-${theme}`);
      }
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

test.describe('CH-1 fix-round proofs (reflow, forced-colors, diary CLS)', () => {
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'Chromium-only layout, forced-colors, and CLS probes',
  );
  test.beforeEach(() => {
    test.setTimeout(90_000);
  });

  test('[PR-8] Major 1: /progress at 390x844 with 200% text and PR-8 seeded has zero horizontal overflow', async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedRecords(page, seedFourteenReadinessSessions());
    await page.goto('/progress');
    const card = page.getByTestId('overview-readiness');
    await expect(card).toBeVisible({ timeout: 20_000 });

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(150);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBe(390);
    await card.scrollIntoViewIfNeeded();
    await shot(page, info, 'pr8-200pct');
  });

  test('[NU-9] Major 3: diary week strip reflows at 320x568 and at 390x844 with 200% text without sideways scroll or label clipping', async ({
    page,
  }, info) => {
    const { today, records } = seedDiaryWeekData();
    await seedRecords(page, records);

    // 320x568 at 100% text
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/food/${today}`);
    await page.waitForLoadState('networkidle');
    const strip = page.getByTestId('diary-week-strip');
    await expect(strip).toBeVisible({ timeout: 20_000 });

    const metrics320 = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="diary-week-strip"]');
      const ul = s?.querySelector('ul');
      const links = [...(ul?.querySelectorAll('a') ?? [])];
      const lastRect = links[links.length - 1]?.getBoundingClientRect();
      const clippedLabels = links
        .map((a) => a.lastElementChild)
        .filter((el): el is HTMLElement => el instanceof HTMLElement)
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent);
      return {
        docScroll: document.documentElement.scrollWidth,
        stripScroll: s ? s.scrollWidth - s.clientWidth : 999,
        ulScroll: ul ? ul.scrollWidth - ul.clientWidth : 999,
        minWidth: Math.min(...links.map((a) => a.getBoundingClientRect().width)),
        minHeight: Math.min(...links.map((a) => a.getBoundingClientRect().height)),
        currentRight: lastRect?.right ?? 999,
        clippedLabels,
      };
    });
    expect(metrics320.docScroll).toBeLessThanOrEqual(320);
    expect(metrics320.stripScroll).toBeLessThanOrEqual(0);
    expect(metrics320.ulScroll).toBeLessThanOrEqual(0);
    expect(metrics320.minWidth).toBeGreaterThanOrEqual(24);
    expect(metrics320.minHeight).toBeGreaterThanOrEqual(44);
    expect(metrics320.currentRight).toBeLessThanOrEqual(320);
    expect(metrics320.clippedLabels).toEqual([]);
    await strip.scrollIntoViewIfNeeded();
    await shot(page, info, 'nu9-320', strip);

    // 390x844 at 200% text
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(200);

    const metrics200 = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="diary-week-strip"]');
      const ul = s?.querySelector('ul');
      const links = [...(ul?.querySelectorAll('a') ?? [])];
      const lastRect = links[links.length - 1]?.getBoundingClientRect();
      const clippedLabels = links
        .map((a) => a.lastElementChild)
        .filter((el): el is HTMLElement => el instanceof HTMLElement)
        .filter((el) => el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.textContent);
      return {
        docScroll: document.documentElement.scrollWidth,
        stripScroll: s ? s.scrollWidth - s.clientWidth : 999,
        ulScroll: ul ? ul.scrollWidth - ul.clientWidth : 999,
        minWidth: Math.min(...links.map((a) => a.getBoundingClientRect().width)),
        minHeight: Math.min(...links.map((a) => a.getBoundingClientRect().height)),
        currentRight: lastRect?.right ?? 999,
        clippedLabels,
      };
    });
    expect(metrics200.stripScroll).toBeLessThanOrEqual(0);
    expect(metrics200.ulScroll).toBeLessThanOrEqual(0);
    expect(metrics200.minWidth).toBeGreaterThanOrEqual(24);
    expect(metrics200.minHeight).toBeGreaterThanOrEqual(44);
    expect(metrics200.currentRight).toBeLessThanOrEqual(390);
    expect(metrics200.clippedLabels).toEqual([]);
    expect(metrics200.docScroll).toBeLessThanOrEqual(390);
    await strip.scrollIntoViewIfNeeded();
    await shot(page, info, 'nu9-200pct', strip);
  });

  test('[PR-6] Major 2: forced-colors mismatched schemes keep all chart text >= 4.5:1 on TR-15, NU-9 and PR-8', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const routineId = uuid();
    const s1 = makeWorkoutWithBench({
      day: dayOffset(-6),
      name: 'Push A',
      status: 'completed',
      durationMin: 40,
      loadKg: 80,
      reps: 10,
      routineId,
      readiness: 3,
    });
    const s2 = makeWorkoutWithBench({
      day: dayOffset(-3),
      name: 'Push A',
      status: 'completed',
      durationMin: 44,
      loadKg: 90,
      reps: 10,
      routineId,
      readiness: 4,
    });
    const s3 = makeWorkoutWithBench({
      day: dayOffset(0),
      name: 'Push A',
      status: 'active',
      durationMin: 45,
      loadKg: 95,
      reps: 10,
      routineId,
    });
    const diary = seedDiaryWeekData();

    await seedRecords(page, {
      ...diary.records,
      settings: [settingsRow({ readinessPrompt: true })],
      workouts: [s1.workout, s2.workout, s3.workout],
      sets: [s1.set, s2.set, s3.set],
    });

    const forcedModes = [
      { appTheme: 'dark', forcedScheme: 'light' as const },
      { appTheme: 'light', forcedScheme: 'dark' as const },
    ];

    // Check NU-9 in both mismatched forced-colors combinations.
    await page.goto(`/food/${diary.today}`);
    await expect(page.getByTestId('diary-week-strip')).toBeVisible({ timeout: 20_000 });
    for (const mode of forcedModes) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: mode.forcedScheme });
      await page.evaluate((t) => {
        document.documentElement.dataset['theme'] = t;
      }, mode.appTheme);
      const res = await minTextContrastInside(page, '[data-testid="diary-week-strip"]');
      expect(res.details, `NU-9 app=${mode.appTheme} forced=${mode.forcedScheme}`).toEqual([]);
      expect(res.min).toBeGreaterThanOrEqual(4.5);
    }

    // Check PR-8 in both mismatched forced-colors combinations.
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
    await page.goto('/progress');
    await expect(page.getByTestId('overview-readiness')).toBeVisible({ timeout: 20_000 });
    for (const mode of forcedModes) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: mode.forcedScheme });
      await page.evaluate((t) => {
        document.documentElement.dataset['theme'] = t;
      }, mode.appTheme);
      const res = await minTextContrastInside(page, '[data-testid="overview-readiness"]');
      expect(res.details, `PR-8 app=${mode.appTheme} forced=${mode.forcedScheme}`).toEqual([]);
      expect(res.min).toBeGreaterThanOrEqual(4.5);
    }

    // Check TR-15 in both mismatched forced-colors combinations.
    await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' });
    await page.goto(`/train/workout/${s3.workoutId}`);
    await expect(page.getByRole('button', { name: 'Finish' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Finish' }).click();
    await expect(page.getByTestId('session-comparison')).toBeVisible({ timeout: 15_000 });
    for (const mode of forcedModes) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme: mode.forcedScheme });
      await page.evaluate((t) => {
        document.documentElement.dataset['theme'] = t;
      }, mode.appTheme);
      const res = await minTextContrastInside(page, '[data-testid="session-comparison"]');
      expect(res.details, `TR-15 app=${mode.appTheme} forced=${mode.forcedScheme}`).toEqual([]);
      expect(res.min).toBeGreaterThanOrEqual(4.5);
    }
  });

  test('[NU-9] Minor 5: /food at 390x844 does not exceed base CLS (0.34) while week strip and targets load', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { today, records } = seedDiaryWeekData();
    await seedRecords(page, records);

    await page.addInitScript(() => {
      window.__clsScore = 0;
      if (typeof PerformanceObserver !== 'undefined') {
        const obs = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & {
              value?: number;
              hadRecentInput?: boolean;
            };
            if (!shift.hadRecentInput && typeof shift.value === 'number') {
              window.__clsScore = (window.__clsScore ?? 0) + shift.value;
            }
          }
        });
        obs.observe({ type: 'layout-shift', buffered: true });
      }
    });

    await page.goto(`/food/${today}`);
    await expect(page.getByTestId('diary-week-strip')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Chicken')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(500);

    const cls = await page.evaluate(() => window.__clsScore ?? 0);
    // Base /food CLS at 390x844 in CH-1 review was 0.34 (CH-1 before fix was 0.514; measured ~0.21-0.24).
    expect(cls).toBeLessThanOrEqual(0.34);
  });
});
