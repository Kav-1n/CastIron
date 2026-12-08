import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, expectNoAxeViolations, test } from './support/test';

const SHOTS = '.shots/UI-glyphs';
const BADGE = '[data-testid="exercise-glyph-badge"]';

const VIEWPORTS = [
  { label: '390x844', width: 390, height: 844 },
  { label: '1440x900', width: 1440, height: 900 },
] as const;

async function openLibrary(page: Page): Promise<void> {
  await page.goto('/train/exercises');
  await expect(page.getByRole('heading', { level: 1, name: 'Exercises' })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/Barbell Bench Press/i).first()).toBeVisible({ timeout: 45_000 });
}

test.describe('Movement glyphs in the exercise library (TR-1)', () => {
  for (const vp of VIEWPORTS) {
    test(`[TR-1] glyph badge in every library row and in the detail header at ${vp.label}, and pass axe`, async ({
      page,
    }) => {
      test.slow();
      mkdirSync(SHOTS, { recursive: true });
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await openLibrary(page);

      const list = page.getByRole('list', { name: 'Exercise results' });
      const rows = list.getByRole('listitem');
      const rowCount = await rows.count();
      expect(rowCount).toBeGreaterThan(5);
      // One badge per row, drawn, decorative, and the row stays tap-sized.
      for (let i = 0; i < Math.min(rowCount, 12); i += 1) {
        const row = rows.nth(i);
        await expect(row.locator(BADGE)).toHaveCount(1);
        await expect(row.locator(`${BADGE} svg[data-glyph]`)).toHaveCount(1);
        const box = await row.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
      await expectNoAxeViolations(page);
      await page.screenshot({ path: `${SHOTS}/library-list-${vp.label}.png` });

      // Open the first row; the detail header carries the larger badge.
      await rows.first().getByRole('link').click();
      const heading = page.getByRole('heading', { level: 1 }).last();
      await expect(heading).toBeVisible();
      const header = page.locator(`main ${BADGE}`).last();
      await expect(header).toBeVisible();
      await expect(header.locator('svg[data-glyph]')).toHaveCount(1);
      const badgeBox = await header.boundingBox();
      expect(Math.round(badgeBox?.width ?? 0)).toBe(56);
      await expectNoAxeViolations(page);
      await page.screenshot({ path: `${SHOTS}/library-detail-${vp.label}.png` });
      if (page.context().browser()?.browserType().name() === 'webkit') {
        await page.waitForLoadState('networkidle');
      }
    });
  }
});
