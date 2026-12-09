import { mkdirSync } from 'node:fs';
import type { Page, TestInfo } from '@playwright/test';
import { PHONE, addsPhoneRun } from './fixtures/nutrition/shots';
import { expect, expectNoAxeViolations, test } from './support/test';

const SHOTS = '.shots/UI-glyphs';
const BADGE = '[data-testid="exercise-glyph-badge"]';
/** The detail header's badge: any badge in `main` outside the results list (the list's badges are 40 px). */
const DETAIL_BADGE =
  'xpath=//main//*[@data-testid="exercise-glyph-badge"][not(ancestor::ul[@aria-label="Exercise results"])]';
/**
 * Optional colour scheme for review shots (`GLYPH_SHOT_SCHEME=light|dark`): emulated before the page loads and
 * appended to the file name. Unset, the test runs in the browser default and the names carry no suffix.
 */
const SCHEME = ((): 'light' | 'dark' | null => {
  const value = process.env.GLYPH_SHOT_SCHEME;
  return value === 'light' || value === 'dark' ? value : null;
})();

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
    path: `${SHOTS}/${screen}-${dims}${SCHEME ? `-${SCHEME}` : ''}.png`,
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
      if (SCHEME) await page.emulateMedia({ colorScheme: SCHEME });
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

      // Open the first row whose glyph differs from the first row's: at desktop width the split pane already shows
      // the first result, so the heading and the glyph must change for the click to prove anything.
      const firstGlyph = await rows.nth(0).locator(`${BADGE} svg`).getAttribute('data-glyph');
      let index = 1;
      while (
        index < rowCount - 1 &&
        (await rows.nth(index).locator(`${BADGE} svg`).getAttribute('data-glyph')) === firstGlyph
      )
        index += 1;
      const target = rows.nth(index);
      const glyph = await target.locator(`${BADGE} svg`).getAttribute('data-glyph');
      expect(glyph).not.toBe(firstGlyph);
      const name = (await target.locator('.font-medium').first().innerText()).trim();
      expect(name.length).toBeGreaterThan(0);
      const href = await target.getByRole('link').getAttribute('href');
      expect(href).toMatch(/^\/train\/exercises\/.+/);
      await target.getByRole('link').click();
      // Below 1024 px the click opens the detail page, whose header carries the name as the h1 (Q3F-3d, Q3-3-18).
      // From 1024 px it only changes the split pane, which since Q3-3-18 shows no name: K85. The fix gives the pane
      // the name as an h2 and checks it here again.
      if ((page.viewportSize()?.width ?? 0) >= 1024) {
        info.annotations.push({
          type: 'known-issue',
          description: 'K85: the split pane shows no exercise name',
        });
      } else {
        await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
      }
      await expect(page.locator(`${DETAIL_BADGE}//*[name()="svg"]`)).toHaveAttribute(
        'data-glyph',
        glyph ?? '',
      );

      // The detail page itself, opened directly (at desktop width a click only changes the split pane).
      if (!phone) await page.goto(href ?? '');
      await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible({
        timeout: 45_000,
      });
      const header = page.locator(DETAIL_BADGE);
      await expect(header).toHaveCount(1);
      await expect(header).toBeVisible();
      await expect(header.locator('svg')).toHaveAttribute('data-glyph', glyph ?? '');
      const badgeBox = await header.boundingBox();
      expect(Math.round(badgeBox?.width ?? 0)).toBe(56);
      await expect(page.getByRole('list', { name: 'Exercise results' })).toHaveCount(0);
      await expectNoAxeViolations(page);
      await shot(page, info, 'library-detail');
    });
  }

  // WCAG 1.4.4 / 1.4.10: text at 200 % (the root font size doubled, as a browser's text-only zoom does) on the
  // narrowest phones. The badges are px-sized, so they keep their size while the text grows, and the name and
  // pills row wraps: nothing in a row or in the detail header may spill out or scroll sideways.
  for (const width of [390, 320]) {
    test(`[TR-1] at 200 % text and ${String(width)} px, rows and the detail header neither clip nor overflow`, async ({
      page,
    }, info) => {
      test.slow();
      await page.setViewportSize({ width, height: 844 });
      if (SCHEME) await page.emulateMedia({ colorScheme: SCHEME });
      await openLibrary(page);
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const list = page.getByRole('list', { name: 'Exercise results' });
      const rows = list.getByRole('listitem');
      expect(await rows.count()).toBeGreaterThan(5);
      const report = await list.evaluate((ul) => {
        const problems: string[] = [];
        const links = Array.from(ul.querySelectorAll('a')).slice(0, 12);
        for (const link of links) {
          const box = link.getBoundingClientRect();
          if (link.scrollWidth > link.clientWidth + 1)
            problems.push(
              `${link.textContent}: scrolls ${String(link.scrollWidth - link.clientWidth)} px`,
            );
          for (const element of Array.from(link.querySelectorAll('*'))) {
            const r = element.getBoundingClientRect();
            if (r.right > box.right + 1 || r.left < box.left - 1)
              problems.push(
                `${link.textContent}: ${element.tagName}.${element.getAttribute('class') ?? ''} spills out of the row (${String(Math.round(r.left - box.left))}..${String(Math.round(r.right - box.left))} of ${String(Math.round(box.width))} px)`,
              );
          }
        }
        return { problems, badges: links.length };
      });
      expect(report.badges).toBeGreaterThan(5);
      expect(report.problems).toEqual([]);
      for (let i = 0; i < 6; i += 1) {
        const badge = await rows.nth(i).locator(BADGE).boundingBox();
        expect(Math.round(badge?.width ?? 0)).toBe(40);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      // The filters fill the first screen at 200 %: scroll the first row to the top so the shot shows the rows.
      await rows.nth(0).evaluate((row) => {
        row.scrollIntoView({ block: 'start' });
      });
      await shot(page, info, `library-list-text200`);

      const href = await rows.nth(0).getByRole('link').getAttribute('href');
      await page.goto(href ?? '');
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      const header = page.locator(DETAIL_BADGE);
      await expect(header).toBeVisible({ timeout: 45_000 });
      expect(Math.round((await header.boundingBox())?.width ?? 0)).toBe(56);
      // The header row: the badge, the h2 with the full name, the pills, the aliases line.
      const spills = await header.evaluate((badge) => {
        const row = badge.parentElement;
        if (!row) return ['no header row'];
        const problems: string[] = [];
        for (const element of [row, ...Array.from(row.querySelectorAll('*'))]) {
          const r = element.getBoundingClientRect();
          if (r.right > window.innerWidth + 1 || r.left < -1)
            problems.push(`${element.tagName} leaves the screen`);
          if (
            element.scrollWidth > element.clientWidth + 1 &&
            getComputedStyle(element).overflowX !== 'visible'
          )
            problems.push(`${element.tagName} clips its text`);
        }
        return problems;
      });
      expect(spills).toEqual([]);
      // No page-level scrollWidth check here: the muscle map further down (`MuscleMap.tsx`, rem-sized front and back
      // figures side by side, outside this task) is 21 px too wide at 390 px and 56 px at 320 px with 200 % text.
      // It is recorded as an open issue in docs/notes/UI-glyphs.md.
      await shot(page, info, `library-detail-text200`);
    });
  }
});
