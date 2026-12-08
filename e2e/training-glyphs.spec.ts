import { mkdirSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import { PHONE, addsPhoneRun } from './fixtures/nutrition/shots';
import { expect, expectNoAxeViolations, test } from './support/test';

const SHOTS = '.shots/UI-glyphs';
const BADGE = '[data-testid="exercise-glyph-badge"]';

/**
 * Saves `.shots/UI-glyphs/<screen>-<width>x<height>.png` (gitignored) for the UI-glyphs review. Chromium only:
 * WebKit's screenshot path injects a `<style>` that the app's CSP refuses and the console guard fails the test on
 * that report (see `e2e/fixtures/nutrition/shots.ts`). Desktop Chromium also runs the phone size, so both sizes are
 * captured.
 */
async function shot(page: Page, info: TestInfo, screen: string): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  mkdirSync(SHOTS, { recursive: true });
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  // `caret: 'initial'` and `animations: 'allow'` keep Playwright from injecting a <style>.
  await page.screenshot({
    path: `${SHOTS}/${screen}-${dims}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}

async function openLibrary(page: Page): Promise<void> {
  await page.goto('/train/exercises');
  await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/Barbell Bench Press/i).first()).toBeVisible({ timeout: 45_000 });
}

test.describe('Movement glyphs in the exercise library (TR-1)', () => {
  for (const phone of [false, true]) {
    const size = phone ? '390×844' : "the project's own size";
    test(`[TR-1] glyph badge in every library row and in the detail header at ${size}, and pass axe`, async ({
      page,
    }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.slow();
      if (phone) await page.setViewportSize(PHONE);
      await openLibrary(page);

      const list = page.getByRole('list', { name: 'Exercise results' });
      const rows = list.getByRole('listitem');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(5);
      // One badge per row, drawn, decorative, 40 px, and the row stays tap-sized.
      for (let i = 0; i < Math.min(rowCount, 12); i += 1) {
        const row = rows.nth(i);
        await expect(row.locator(BADGE)).toHaveCount(1);
        await expect(row.locator(BADGE)).toHaveAttribute('aria-hidden', 'true');
        await expect(row.locator(`${BADGE} svg[data-glyph]`)).toHaveCount(1);
        const badge = await row.locator(BADGE).boundingBox();
        expect(Math.round(badge?.width ?? 0)).toBe(40);
        const box = await row.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await expectNoAxeViolations(page);
      await shot(page, info, 'library-list');

      // Open the first row; the detail header carries the larger badge.
      await rows.first().getByRole('link').click();
      await expect(page.getByRole('heading', { level: 1 }).last()).toBeVisible();
      const header = page.locator(`main ${BADGE}`).last();
      await expect(header).toBeVisible();
      await expect(header.locator('svg[data-glyph]')).toHaveCount(1);
      const badgeBox = await header.boundingBox();
      expect(Math.round(badgeBox?.width ?? 0)).toBe(56);
      await expectNoAxeViolations(page);
      await shot(page, info, 'library-detail');
    });
  }
});
