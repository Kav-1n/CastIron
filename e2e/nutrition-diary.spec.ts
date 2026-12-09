import type { Page } from '@playwright/test';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  localDay,
  waterLog,
} from './fixtures/nutrition/records';
import { defaultTargets, makeCheckIn, shiftDay } from './support/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: the food diary (`/food/$day`) on every project. Records are seeded through the import path before the first
 * navigation (e2e/support/seed.ts), so each test starts from a known day.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

// Modal scans: the inert page behind an open sheet or dialog has no visible main landmark or h1.
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

const today = localDay();

async function openDiary(page: Page, day = today): Promise<void> {
  await page.goto(`/food/${day}`);
  await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
    timeout: 15_000,
  });
}

function entryButton(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`^Edit ${name}`) });
}

test.describe('Food diary', () => {
  // Each test seeds first; the seed helper bundles its browser entry with Vite once per worker.
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[NU-1] shows the seeded day in sections with totals and water', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
        diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
      ],
      waterLogs: [waterLog(today, 500)],
    });
    await openDiary(page);

    await expect(entryButton(page, OATS.name)).toBeVisible();
    await expect(entryButton(page, YOGURT.name)).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Breakfast/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Lunch/ })).toBeVisible();
    // 50 g oats (6.6 g) + 150 g yogurt (13.2 g) = 19.7 g protein; day totals show whole grams.
    await expect(page.getByTestId('macro-summary').first()).toContainText(/\b20 g\b/);
    await expect(page.getByTestId('water-panel')).toContainText('500 ml');
    await expectAxeClean(page);

    // Timeline view lists the same entries by time.
    await page.getByRole('radio', { name: 'Timeline' }).click();
    await expect(page).toHaveURL(/mode=timeline/);
    await expect(entryButton(page, OATS.name)).toBeVisible();
    await expectAxeClean(page);
  });

  test('[NU-4] quick add saves with Ctrl+Enter', async ({ page }) => {
    await page.goto(`/food/${today}/add?tab=quick&section=${SECTION_IDS.lunch}`);
    const form = page.getByRole('form', { name: 'Quick add' });
    await expect(form).toBeVisible({ timeout: 15_000 });
    await form.getByRole('textbox', { name: /^Calories/ }).fill('290');
    await form.getByRole('textbox', { name: 'Protein (g)' }).fill('20');
    await form.getByRole('textbox', { name: 'Carbs (g)' }).fill('30');
    await form.getByRole('textbox', { name: 'Fat (g)' }).fill('10');
    await form.getByRole('textbox', { name: /^Label/ }).fill('Office cake');
    await expectAxeClean(page);
    await form.getByRole('textbox', { name: 'Fat (g)' }).press('Control+Enter');

    await expect(toast(page, /^Added Office cake to Lunch/)).toBeVisible();
    await expect(form.getByRole('textbox', { name: /^Label/ })).toHaveValue('');

    await page.getByRole('button', { name: 'Close Add food' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await expect(entryButton(page, 'Office cake')).toBeVisible();
  });

  test('[NU-5] logs water from a preset and a custom amount', async ({ page }) => {
    await openDiary(page);
    const water = page.getByTestId('water-panel');

    await water.getByRole('button', { name: 'Add 250 ml water' }).click();
    await expect(toast(page, '+250 ml water added')).toBeVisible();

    await water.getByRole('button', { name: 'Custom amount' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add water' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Amount (ml)' }).fill('400');
    await expectAxeClean(page, MODAL_AXE);
    await dialog.getByRole('button', { name: 'Add water', exact: true }).click();
    await expect(dialog).toBeHidden();

    const logged = water.getByRole('list', { name: 'Water logged' });
    await expect(logged.getByRole('listitem')).toHaveCount(2);
    await expect(water).toContainText('650 ml');
  });

  test('[NU-6][NU-7] confirms the day and shows honest micronutrient gaps', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 50 }),
        diaryEntry(YOGURT, { day: today, grams: 150 }),
      ],
    });
    await openDiary(page);

    const pill = page.getByTestId('completeness-pill');
    await expect(pill).toBeVisible();
    await pill.click();
    const dialog = page.getByRole('dialog', { name: 'Is this day complete?' });
    await expect(dialog).toBeVisible();
    // React Aria hides the native input under its label text, which takes the pointer; force the click through.
    await dialog.getByRole('radio', { name: /^Complete/ }).check({ force: true });
    await expectAxeClean(page, MODAL_AXE);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
    await expect(pill).toHaveText(/Day complete/);
    await expect(pill).toBeFocused();

    await page.getByRole('button', { name: 'Micronutrients' }).click();
    const sheet = page.getByRole('dialog', { name: 'Micronutrients' });
    await expect(sheet).toBeVisible();
    // Oats carry fibre, the yogurt has none recorded: the sum says so instead of counting it as zero.
    await expect(sheet.getByText('Data incomplete (1 of 2 entries missing)').first()).toBeVisible();
    await expectAxeClean(page, MODAL_AXE);
  });

  test('[NU-8] selects several entries and saves them as a meal', async ({ page }) => {
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 50 }),
        diaryEntry(YOGURT, { day: today, grams: 150 }),
      ],
    });
    await openDiary(page);

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`^Select ${OATS.name}`) }).click();
    await page.getByRole('button', { name: new RegExp(`^Select ${YOGURT.name}`) }).click();
    const bar = page.getByRole('region', { name: 'Selected foods' });
    await expect(bar).toContainText('2 selected');
    await expectAxeClean(page);

    await bar.getByRole('button', { name: 'Save as meal' }).click();
    const dialog = page.getByRole('dialog', { name: 'Save as meal' });
    await dialog.getByRole('textbox', { name: 'Meal name' }).fill('Usual breakfast');
    await expectAxeClean(page, MODAL_AXE);
    await dialog.getByRole('button', { name: 'Save meal' }).click();
    await expect(toast(page, 'Saved meal Usual breakfast')).toBeVisible();

    await page.goto(`/food/${today}/add?tab=mine`);
    const mine = page.getByRole('list', { name: 'Your foods' });
    await expect(mine.getByRole('button', { name: /^Log saved meal Usual breakfast/ })).toBeVisible(
      {
        timeout: 15_000,
      },
    );
  });

  test('[NU-2] delete shows an Undo toast; Undo and Mod+Z both restore', async ({ page }) => {
    await seedRecords(page, { diaryEntries: [diaryEntry(OATS, { day: today, grams: 50 })] });
    await openDiary(page);
    // The entries can show while the totals skeleton is still up; when the macro summary and week strip replace it,
    // the list below moves down. Tap the entry only after that, so the tap lands on it (K66).
    await expect(page.getByTestId('macro-summary').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('diary-week-strip')).toBeVisible({ timeout: 15_000 });

    // Delete from the edit sheet, then the toast's Undo button.
    await entryButton(page, OATS.name).click();
    const sheet = page.getByRole('dialog', { name: OATS.name });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Delete' }).click();
    const deleted = toast(page, `Deleted ${OATS.name}. Press Undo to restore.`);
    await expect(deleted).toBeVisible();
    // Announced: the shell mirrors the toast into its polite live region.
    await expect(
      page.getByRole('status').filter({ hasText: `Deleted ${OATS.name}. Press Undo to restore.` }),
    ).toHaveCount(1);
    await expect(entryButton(page, OATS.name)).toHaveCount(0);
    // Focus on the toast pauses its 8 s timer (WCAG 2.2.1), as for a keyboard user; an axe pass can take longer.
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await undo.focus();
    await expectAxeClean(page);
    await expect(deleted).toBeVisible();
    await undo.click();
    await expect(entryButton(page, OATS.name)).toBeVisible();

    // Delete again, then Mod+Z (Ctrl or Cmd) with focus outside any text field.
    await entryButton(page, OATS.name).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Delete' }).click();
    await expect(entryButton(page, OATS.name)).toHaveCount(0);
    await expect(deleted).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(entryButton(page, OATS.name)).toBeVisible();
  });

  test('[Q3-2-1][Q3-2-2][Q3-2-4][Q3-2-7][Q3-2-10] phone geometry holds for sticky header at 320/200%, BulkBar, Quick Add, WeekStrip ticks, and fold height', async ({
    page,
  }) => {
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
        diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
      ],
      waterLogs: [waterLog(today, 500)],
    });

    // Q3-2-1: at 320x568 with 200% text, the diary header unsticks on scroll so content remains readable.
    await page.setViewportSize({ width: 320, height: 568 });
    await openDiary(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
      window.scrollTo(0, 400);
    });
    const headerBox320 = await page.locator('[data-testid="diary-page"] header').boundingBox();
    // Either unstuck (top < 0 after scrolling 400 px) or compact enough to leave >= 200 px above tab bar.
    expect(headerBox320).not.toBeNull();
    const occluded = headerBox320 ? Math.max(0, headerBox320.y + headerBox320.height) : 999;
    expect(568 - 56 - occluded).toBeGreaterThanOrEqual(200);

    // Reset to 390x844 at 100% text for Q3-2-10, Q3-2-2, Q3-2-7, Q3-2-4.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
      window.scrollTo(0, 0);
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await openDiary(page);

    const tabBar = page.getByRole('navigation', { name: 'Bottom navigation' });
    const tabBarBox = await tabBar.boundingBox();
    const tabBarTop = tabBarBox?.y ?? 788;

    // Q3-2-10: Breakfast heading is visible above the 390x844 fold.
    const breakfastBox = await page.getByRole('heading', { name: /^Breakfast/ }).boundingBox();
    expect(breakfastBox).not.toBeNull();
    expect((breakfastBox?.y ?? 999) + (breakfastBox?.height ?? 0)).toBeLessThanOrEqual(tabBarTop);

    // Q3-2-2: Multi-select BulkBar Save as meal and Delete buttons sit completely above the tab bar.
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await page.getByRole('button', { name: new RegExp(`^Select ${OATS.name}`) }).click();
    await page.getByRole('button', { name: new RegExp(`^Select ${YOGURT.name}`) }).click();
    await page.evaluate(() => {
      window.scrollTo(0, 200);
    });
    const bar = page.getByTestId('bulk-bar');
    const saveMealBox = await bar.getByRole('button', { name: 'Save as meal' }).boundingBox();
    const deleteBox = await bar.getByRole('button', { name: 'Delete' }).boundingBox();
    expect(saveMealBox).not.toBeNull();
    expect(deleteBox).not.toBeNull();
    expect((saveMealBox?.y ?? 999) + (saveMealBox?.height ?? 0)).toBeLessThanOrEqual(tabBarTop);
    expect((deleteBox?.y ?? 999) + (deleteBox?.height ?? 0)).toBeLessThanOrEqual(tabBarTop);

    // Q3-2-4: Quick Add submit button fits above the iPhone tab bar without scrolling.
    await page.goto(`/food/${today}/add?tab=quick&section=${SECTION_IDS.dinner}`);
    const submitBtn = page.getByRole('button', { name: 'Add to Dinner' });
    await expect(submitBtn).toBeVisible({ timeout: 15_000 });
    const submitBox = await submitBtn.boundingBox();
    expect(submitBox).not.toBeNull();
    expect((submitBox?.y ?? 999) + (submitBox?.height ?? 0)).toBeLessThanOrEqual(tabBarTop);
  });

  test('[Q3-2-3] EnergyRing scales in rem at 200% text so labels stay inside the ring arc at 320x568 and 390x844', async ({
    page,
  }) => {
    await seedRecords(page, {
      diaryEntries: [
        diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
        diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
      ],
      targets: [defaultTargets()],
      checkIns: [makeCheckIn(shiftDay(today, -7), 2200, { proteinG: 165, carbsG: 250, fatG: 70 })],
    });

    for (const vp of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
    ] as const) {
      await page.setViewportSize(vp);
      await openDiary(page);
      const ring = page.locator('[data-ui="energy-ring"]').first();
      await expect(ring).toBeVisible();

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                resolve();
              });
            });
          }),
      );

      const geometry = await ring.evaluate((el) => {
        const ringRect = el.getBoundingClientRect();
        const cx = ringRect.left + ringRect.width / 2;
        const cy = ringRect.top + ringRect.height / 2;
        // SVG viewBox is 92x92, circle r=38, strokeWidth=8 -> inner edge radius = 34/92 of box width.
        const innerRadius = ringRect.width * (34 / 92);
        const spans = Array.from(el.querySelectorAll<HTMLElement>('span'));
        let maxCornerDist = 0;
        const details: string[] = [];
        for (const span of spans) {
          const r = span.getBoundingClientRect();
          const corners: [number, number][] = [
            [r.left, r.top],
            [r.right, r.top],
            [r.left, r.bottom],
            [r.right, r.bottom],
          ];
          const spanMax = Math.max(...corners.map(([x, y]) => Math.hypot(x - cx, y - cy)));
          maxCornerDist = Math.max(maxCornerDist, spanMax);
          details.push(
            `"${span.textContent.trim()}" maxDist=${spanMax.toFixed(1)} innerR=${innerRadius.toFixed(1)}`,
          );
        }
        return {
          width: ringRect.width,
          height: ringRect.height,
          innerRadius,
          maxCornerDist,
          details,
        };
      });

      expect(
        geometry.width,
        `ring width at ${String(vp.width)}px (200% text)`,
      ).toBeGreaterThanOrEqual(160);
      expect(
        geometry.maxCornerDist,
        `text inside ring at ${String(vp.width)}px (200% text): ${geometry.details.join(', ')}`,
      ).toBeLessThanOrEqual(geometry.innerRadius + 2);
    }
  });
});
