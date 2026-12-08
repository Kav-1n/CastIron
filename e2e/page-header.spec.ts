import { expect, test } from './support/test';
import { seedRecords } from './support/seed';

test.describe('PageHeader title wrapping (K60)', () => {
  test('keeps page titles on one line at 320 px with 150% text and zero horizontal overflow', async ({
    page,
  }) => {
    await seedRecords(page, {});
    await page.setViewportSize({ width: 320, height: 700 });

    for (const { label, path } of [
      { label: 'Food diary', path: '/food' },
      { label: 'Strength score', path: '/progress/strength' },
    ]) {
      await page.goto(path);
      const heading = page.locator('main header h1').first();
      await expect(heading).toBeVisible({ timeout: 15_000 });

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '150%';
      });

      const measure = () =>
        page.evaluate(() => {
          const doc = document.documentElement;
          const h1 = document.querySelector<HTMLElement>('main header h1');
          if (!h1) return { overflow: -1, ratio: 99 };
          const rect = h1.getBoundingClientRect();
          const lineHeight = Number.parseFloat(getComputedStyle(h1).lineHeight);
          return {
            overflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
            ratio: lineHeight > 0 ? Math.round((rect.height / lineHeight) * 100) / 100 : 99,
          };
        });

      await expect
        .poll(async () => (await measure()).overflow, {
          message: `${label} (${path}) horizontal overflow at 320 px, 150% text`,
        })
        .toBe(0);
      await expect
        .poll(async () => (await measure()).ratio, {
          message: `${label} (${path}) title height/lineHeight ratio at 320 px, 150% text`,
        })
        .toBeLessThan(1.6);

      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  });
});
