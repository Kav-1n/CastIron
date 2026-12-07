import type { Page, TestInfo } from '@playwright/test';

/**
 * Saves a screenshot for the B5a review as `.shots/B5a/<screen>-<width>x<height>-<project>.png` (gitignored), so each
 * screen can be looked at in every size the suite runs.
 *
 * Chromium only: WebKit's screenshot path injects a `<style>` that the app's CSP refuses, even with `caret: 'initial'`
 * and `animations: 'allow'`, and the console guard (rightly) fails the test on that report. Desktop Chromium also runs
 * the phone size ({@link PHONE}), so both sizes are still captured.
 */
export async function shot(page: Page, info: TestInfo, screen: string): Promise<void> {
  if (!info.project.name.includes('chromium')) return;
  const size = page.viewportSize();
  const dims = size ? `${String(size.width)}x${String(size.height)}` : 'default';
  // `caret: 'initial'` and `animations: 'allow'` keep Playwright from injecting a <style>, which the app's CSP refuses.
  await page.screenshot({
    path: `.shots/B5a/${screen}-${dims}-${info.project.name}.png`,
    caret: 'initial',
    animations: 'allow',
  });
}

/** The phone size the specs add on desktop Chromium, so 390×844 runs on Chromium as well as on iPhone WebKit. */
export const PHONE = { width: 390, height: 844 } as const;

/** True on the project that also runs the phone size (desktop Chromium); the other projects keep their own size. */
export function addsPhoneRun(info: TestInfo): boolean {
  return info.project.name === 'desktop-chromium';
}
