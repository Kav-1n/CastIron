import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

// WCAG 2.0–2.2 A/AA tags only: `best-practice` is omitted because Chromium flags
// `landmark-one-main` and `page-has-heading-one` (moderate) while the Command Palette modal
// is open and React Aria properly marks `#root` `inert`.
const WCAG_AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const CSP_CONSOLE_PATTERN = /content security policy|securitypolicyviolation/i;

/**
 * Shared Playwright test fixture for Castiron E2E specs.
 *
 * Automatically records every `securitypolicyviolation` event and any console error mentioning
 * Content Security Policy across the full test lifecycle, failing at teardown if any occur.
 */
export const test = base.extend<{ cspGuard: undefined }>({
  cspGuard: [
    async ({ page }, use) => {
      const cspConsoleErrors: string[] = [];

      await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', (event) => {
          window.__cspViolations?.push(
            `${event.violatedDirective} blocked ${event.blockedURI || 'inline'} (${event.sourceFile}:${String(event.lineNumber)})`,
          );
        });
      });

      page.on('console', (message) => {
        if (message.type() === 'error' && CSP_CONSOLE_PATTERN.test(message.text())) {
          cspConsoleErrors.push(`console.error: ${message.text()}`);
        }
      });

      await use(undefined);

      expect(cspConsoleErrors, 'CSP console errors detected').toEqual([]);
      if (!page.isClosed()) {
        const url = page.url();
        if (url.startsWith('http://') || url.startsWith('https://')) {
          const violations = await page.evaluate(() => window.__cspViolations ?? []);
          expect(violations, 'securitypolicyviolation events detected').toEqual([]);
        }
      }
    },
    { auto: true },
  ],
});

export { expect };

/** Verifies no CSP violations were recorded on the page so far. */
export async function assertNoCspViolations(page: Page): Promise<void> {
  const violations = await page.evaluate(() => window.__cspViolations ?? []);
  expect(violations, 'securitypolicyviolation events detected').toEqual([]);
}

export interface AxeCheckOptions {
  /** Optional axe rule ids to disable (must be justified with a comment at the call site). */
  readonly disableRules?: readonly string[];
}

/**
 * Checks CSP first (so axe instrumentation cannot mask or create a violation), then runs
 * `@axe-core/playwright` with WCAG 2.0–2.2 A/AA tags and fails on EVERY impact level
 * (`minor`, `moderate`, `serious`, and `critical`).
 */
export async function expectNoAxeViolations(
  page: Page,
  options: AxeCheckOptions = {},
): Promise<void> {
  await assertNoCspViolations(page);

  let builder = new AxeBuilder({ page }).withTags(WCAG_AXE_TAGS);
  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules([...options.disableRules]);
  }

  const results = await builder.analyze();
  expect(
    results.violations.map(
      (violation) => `${violation.impact ?? 'unknown'}:${violation.id}: ${violation.help}`,
    ),
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}
