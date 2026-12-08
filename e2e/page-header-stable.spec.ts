import { OATS, diaryEntry, localDay } from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * K60 CLS: header actions that render after the first paint (the diary's completeness pill appears once the day's
 * status loads) must not change the PageHeader height. Before the fix the pill pushed the actions onto a second row
 * at 390 px, moving the whole diary down 34 px (CLS 0.38-0.43 in charts.spec.ts [NU-9] Minor 5).
 */

test.use({ serviceWorkers: 'block' });

declare global {
  interface Window {
    __headerHeights?: number[];
  }
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`the /food header keeps its height while the day status loads at ${String(viewport.width)} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const today = localDay();
    await seedRecords(page, { diaryEntries: [diaryEntry(OATS, { day: today, grams: 50 })] });

    // Record the header height on every frame from its first paint, before any app code runs.
    await page.addInitScript(() => {
      window.__headerHeights = [];
      const sample = (): void => {
        const header = document.querySelector('main header');
        if (header) window.__headerHeights?.push(Math.round(header.getBoundingClientRect().height));
        if (performance.now() < 20_000) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });

    await page.goto(`/food/${today}`);
    await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
      timeout: 15_000,
    });
    // The late header action: the completeness pill renders once the day's status has loaded.
    const pill = page.getByTestId('completeness-pill');
    await expect(pill).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByRole('button', { name: new RegExp(`^Edit ${OATS.name}`) }),
    ).toBeVisible();
    await page.waitForTimeout(500);

    const heights = await page.evaluate(() => window.__headerHeights ?? []);
    expect(heights.length, 'header height samples').toBeGreaterThan(0);
    const distinct = [...new Set(heights)];
    expect(
      distinct,
      `header heights seen from first paint: ${distinct.join(', ')} px`,
    ).toHaveLength(1);

    // The pill and the menu share the header's action box, and every action keeps a 44 px target.
    const header = page.locator('main header');
    for (const target of [
      pill,
      header.getByRole('button', { name: 'More actions for this day' }),
    ]) {
      const box = await target.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
  });
}
