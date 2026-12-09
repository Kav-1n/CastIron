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
});
