import type { Page } from '@playwright/test';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  localDay,
  shiftDay,
} from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { PHONE, addsPhoneRun, shot } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';

/**
 * B5a: editing a logged entry (NU-2) and copying yesterday into an empty day with Undo (NU-3), at the project size
 * and, on desktop Chromium, at 390×844 too.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed.
test.use({ serviceWorkers: 'block' });

// Modal scans: the inert page behind an open sheet or dialog has no visible main landmark or h1.
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };

const today = localDay();
const yesterday = shiftDay(today, -1);

async function openDiary(page: Page): Promise<void> {
  await page.goto(`/food/${today}`);
  await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
    timeout: 15_000,
  });
}

function entryButton(page: Page, name: string) {
  return page.getByRole('button', { name: new RegExp(`^Edit ${name}`) });
}

function sectionHeading(page: Page, name: string) {
  return page.getByRole('heading', { level: 2, name: new RegExp(`^${name}`) });
}

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Entry editing and copying${size}`, () => {
    test.beforeEach(async ({ page }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(60_000);
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`[NU-2] edits the amount, section and time of an entry${size}`, async ({ page }, info) => {
      await seedRecords(page, {
        diaryEntries: [diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) })],
      });
      await openDiary(page);
      await expect(sectionHeading(page, 'Breakfast')).toContainText('190 kcal');

      await entryButton(page, OATS.name).click();
      const sheet = page.getByRole('dialog', { name: OATS.name });
      await expect(sheet).toBeVisible();

      if (phone) {
        // Q3-2-11: Delete and Save stay visible in a sticky footer on 390x844 without scrolling.
        const saveBox = await sheet.getByRole('button', { name: 'Save' }).boundingBox();
        const deleteBox = await sheet.getByRole('button', { name: 'Delete' }).boundingBox();
        expect(saveBox).not.toBeNull();
        expect(deleteBox).not.toBeNull();
        expect((saveBox?.y ?? 999) + (saveBox?.height ?? 0)).toBeLessThanOrEqual(PHONE.height);
        expect((deleteBox?.y ?? 999) + (deleteBox?.height ?? 0)).toBeLessThanOrEqual(PHONE.height);
      }

      await sheet.getByRole('textbox', { name: 'Amount' }).fill('100');
      await sheet.getByRole('button', { name: /Breakfast/ }).click();
      await page.getByRole('option', { name: 'Lunch', exact: true }).click();
      const time = sheet.getByRole('textbox', { name: 'Time' });
      // The standard keyboard has no colon; a bare 24-hour time reads as HH:MM once the field is left.
      await time.fill('1330');
      await time.press('Tab');
      await expect(time).toHaveValue('13:30');
      await expectAxeClean(page, MODAL_AXE);
      await shot(page, info, 'entry-edit');

      await sheet.getByRole('button', { name: 'Save' }).click();
      await expect(sheet).toBeHidden();
      // 100 g of oats is 379 kcal, now under Lunch; Breakfast is empty again.
      await expect(sectionHeading(page, 'Lunch')).toContainText('379 kcal');
      await expect(sectionHeading(page, 'Breakfast')).not.toContainText('kcal');
      await expect(entryButton(page, OATS.name)).toContainText('100 g');

      // The new time holds: the Timeline view lists the entry at 13:30 (in the browser's own clock format).
      await page.getByRole('radio', { name: 'Timeline' }).click();
      await expect(entryButton(page, OATS.name)).toContainText(/13:30|1:30\s?PM/i);
    });

    test(`[NU-3] copies yesterday into an empty day, and Undo takes it back${size}`, async ({
      page,
    }, info) => {
      await seedRecords(page, {
        diaryEntries: [
          diaryEntry(OATS, { day: yesterday, grams: 60 }),
          diaryEntry(YOGURT, { day: yesterday, grams: 150, sectionId: SECTION_IDS.lunch }),
        ],
      });
      await openDiary(page);
      await expect(page.getByText('Nothing logged yet today')).toBeVisible();
      await expectAxeClean(page);
      await shot(page, info, 'diary-empty');

      await page.getByRole('button', { name: 'Copy all of yesterday' }).click();
      const copied = toast(page, 'Copied 2 foods to today');
      await expect(copied).toBeVisible();
      // Both foods land in the sections they had yesterday.
      await expect(entryButton(page, OATS.name)).toBeVisible();
      await expect(entryButton(page, YOGURT.name)).toBeVisible();
      await expect(sectionHeading(page, 'Breakfast')).toContainText('227 kcal');
      await expect(sectionHeading(page, 'Lunch')).toContainText('141 kcal');
      // Focus on the toast pauses its timer (WCAG 2.2.1); an axe pass can take longer than 8 s under load.
      const undo = page.getByRole('button', { name: 'Undo', exact: true });
      await undo.focus();
      await expectAxeClean(page);
      await shot(page, info, 'diary-copied');

      await undo.click();
      await expect(entryButton(page, OATS.name)).toHaveCount(0);
      await expect(entryButton(page, YOGURT.name)).toHaveCount(0);
      await expect(page.getByText('Nothing logged yet today')).toBeVisible();
    });
  });
}

test('[NU-2] accepts 12-hour "7 pm" in entry Time, normalizes to 19:00, and saves', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await seedRecords(page, {
    diaryEntries: [diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) })],
  });
  await openDiary(page);

  await entryButton(page, OATS.name).click();
  const sheet = page.getByRole('dialog', { name: OATS.name });
  await expect(sheet).toBeVisible();

  const time = sheet.getByRole('textbox', { name: 'Time' });
  await time.fill('7 pm');
  await time.press('Tab');
  await expect(time).toHaveValue('19:00');

  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(sheet).toBeHidden();

  await page.getByRole('radio', { name: 'Timeline' }).click();
  await expect(entryButton(page, OATS.name)).toContainText(/19:00|7:00\s?PM/i);
});

test('[NU-2] accepts 12-hour "1:30 p.m." in diary section Starts at, saves 13:30, and keeps it after reload', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await seedRecords(page, {});
  await page.goto('/settings/diary');
  const lunchRow = page.getByTestId('diary-section-row').nth(1);
  const startsAt = lunchRow.getByRole('textbox', { name: 'Starts at' });
  await expect(startsAt).toBeVisible({ timeout: 20_000 });

  await startsAt.fill('1:30 p.m.');
  await startsAt.press('Tab');
  await expect(startsAt).toHaveValue('13:30');

  await page.reload();
  const reloadedStartsAt = page
    .getByTestId('diary-section-row')
    .nth(1)
    .getByRole('textbox', { name: 'Starts at' });
  await expect(reloadedStartsAt).toHaveValue('13:30', { timeout: 20_000 });
});
