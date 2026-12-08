import type { Page, TestInfo } from '@playwright/test';

/**
 * Saves a screenshot for the B5c review as `.shots/B5c/<state>-<width>x<height>-<project>.png` (gitignored).
 *
 * Chromium only, for the reason `fixtures/nutrition/shots.ts` gives: WebKit's screenshot path injects a `<style>` that
 * the app's CSP refuses, and the console guard rightly fails the test on that report. Desktop Chromium also runs the
 * phone size (see `PHONE` there), so 390×844 and 1440×900 are both captured.
 */
export async function askAiShot(page: Page, info: TestInfo, state: string): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  await page.screenshot({
    path: `.shots/B5c/${state}-${dims}-${info.project.name}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}
