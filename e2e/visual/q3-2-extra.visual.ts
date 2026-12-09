import { expect, test } from '../support/test';
import { settle, shoot, startSession, type ShotInfo } from './support/capture';
import { TODAY } from './support/profile';

/**
 * Q3-2 extra captures for @food states not in Q3-0's set:
 * - Multi-select BulkBar (NU-8) over the diary at 390 and 1440
 * - Micronutrients drawer (NU-7)
 * - Timeline mode (NU-1)
 * - Serving picker (FD-2)
 * - Ask your AI (FD-11) after the privacy notice and with review rows
 */

const DAY = `/food/${TODAY}`;

function info(state: string, note: string, extra: Partial<ShotInfo> = {}): ShotInfo {
  return {
    area: 'food',
    slug: 'food-day',
    state,
    theme: 'dark',
    profile: 'seeded',
    note,
    ...extra,
  };
}

test.describe('@q3-2-extra missing food states', () => {
  test('diary timeline, micronutrients drawer, and multi-select bulk bar', async ({
    page,
  }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });

    await page.goto(`${DAY}?mode=timeline`);
    await settle(page);
    await shoot(page, testInfo, info('timeline', 'Food diary in chronological Timeline view.'));

    await page.goto(DAY);
    await settle(page);
    await page.getByRole('button', { name: 'Micronutrients' }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await settle(page, { ready: false });
    await shoot(
      page,
      testInfo,
      info('sheet-micros', 'Micronutrients drawer open over the diary.', { screenOnly: true }),
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Select', exact: true }).click();
    const selectRowButtons = page.getByRole('button', { name: /^Select / });
    await expect(selectRowButtons.first()).toBeVisible({ timeout: 10_000 });
    await selectRowButtons.nth(0).click();
    await selectRowButtons.nth(1).click();
    await expect(page.getByTestId('bulk-bar')).toContainText('2 selected', { timeout: 10_000 });
    // Scroll so entries sit above the sticky bulk bar at the bottom viewport edge.
    await page.evaluate(() => {
      window.scrollTo(0, 450);
    });
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('bulk-select', 'Multi-select mode with 2 entries selected and BulkBar sticky.', {
        screenOnly: true,
      }),
    );
  });

  test('serving picker from search', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.goto(`${DAY}/add?tab=search`);
    await settle(page);
    const search = page.getByRole('searchbox').or(page.getByRole('combobox')).first();
    await search.fill('chicken');
    const rowButton = page.getByTestId('food-row').first().getByRole('button').first();
    await expect(rowButton).toBeVisible({ timeout: 20_000 });
    await rowButton.click();
    await expect(
      page.getByTestId('add-food-page').getByRole('button', { name: /^Add to / }),
    ).toBeVisible({ timeout: 10_000 });
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('serving-picker', 'Serving picker opened for a USDA chicken search result.', {
        slug: 'food-day-add-search',
        screenOnly: true,
      }),
    );
  });

  test('Ask your AI steps (notice dismissed) and review state', async ({ page }, testInfo) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.evaluate(() => {
      localStorage.setItem('castiron.askAi.noticeSeen', 'true');
    });
    await page.goto(`${DAY}/ask-ai`);
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('ready', 'Ask your AI steps with the first-use privacy notice already accepted.', {
        slug: 'food-day-ask-ai',
      }),
    );

    const box = page.getByRole('textbox', { name: "Your AI's answer" });
    await box.fill(
      '```\n120 g cooked white rice\n150 g grilled chicken breast\n10 g olive oil\n1 tbsp mystery sauce\n```',
    );
    await page.getByRole('button', { name: 'Find foods' }).click();
    await expect(page.getByRole('heading', { name: /Check the foods/ })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('list', { name: 'Foods to review' })).toBeVisible({
      timeout: 20_000,
    });
    await settle(page);
    await shoot(
      page,
      testInfo,
      info('review', 'Ask your AI review list with matched, unmatched, and skipped lines.', {
        slug: 'food-day-ask-ai',
      }),
    );
  });
});
