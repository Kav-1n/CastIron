/**
 * Browser CSP enforcement tests (ADR-0005 §7, Q2 Deliverable 4).
 *
 * Imports `test` and `expect` directly from `@playwright/test` instead of `../support/test`
 * because U1's `cspGuard` auto-fixture fails any test that raises a `securitypolicyviolation`
 * event or CSP `console.error`, whereas these tests deliberately trigger and assert real
 * browser CSP violations.
 */
import { expect, test } from '@playwright/test';

interface RecordedViolation {
  readonly violatedDirective: string;
  readonly effectiveDirective: string;
  readonly blockedURI: string;
}

declare global {
  interface Window {
    __q2CspEvents?: RecordedViolation[];
    __q2InlineRan?: boolean;
    __q2JsUrlRan?: boolean;
  }
}

test.describe('Content Security Policy browser enforcement', () => {
  test('[SEC-25] blocks injected inline <script> and javascript: URL execution and raises securitypolicyviolation', async ({
    page,
    context,
  }) => {
    await context.addInitScript(() => {
      window.__q2CspEvents = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        window.__q2CspEvents?.push({
          violatedDirective: event.violatedDirective,
          effectiveDirective: event.effectiveDirective,
          blockedURI: event.blockedURI,
        });
      });
    });

    const response = await page.goto('/today');
    expect(response?.status()).toBe(200);
    const cspHeader = response?.headers()['content-security-policy'] ?? '';
    expect(cspHeader).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(cspHeader).toContain("style-src 'self'");
    expect(cspHeader).not.toContain('unsafe-inline');

    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForLoadState('networkidle');
    expect(await page.evaluate(() => window.__q2CspEvents ?? [])).toEqual([]);

    // 1. Injected inline script via page.addScriptTag({ content }) must not execute and must fire securitypolicyviolation.
    await page.addScriptTag({ content: 'window.__q2InlineRan = true;' }).catch(() => undefined);

    await expect
      .poll(async () => (await page.evaluate(() => window.__q2CspEvents ?? [])).length)
      .toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => window.__q2InlineRan)).toBeUndefined();

    const afterInline = await page.evaluate(() => window.__q2CspEvents ?? []);
    expect(
      afterInline.some(
        (e) =>
          e.violatedDirective.startsWith('script-src') ||
          e.effectiveDirective.startsWith('script-src'),
      ),
    ).toBe(true);

    // 2. Activating a `javascript:` link must not execute and must raise a second securitypolicyviolation.
    const countBeforeJsUrl = afterInline.length;
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.id = 'q2-js-url-probe';
      link.href = 'javascript:window.__q2JsUrlRan=true';
      link.textContent = 'Trigger JS URL';
      document.body.appendChild(link);
      link.click();
    });

    await expect
      .poll(async () => (await page.evaluate(() => window.__q2CspEvents ?? [])).length)
      .toBeGreaterThan(countBeforeJsUrl);
    expect(await page.evaluate(() => window.__q2JsUrlRan)).toBeUndefined();

    const afterJsUrl = await page.evaluate(() => window.__q2CspEvents ?? []);
    const latest = afterJsUrl.slice(countBeforeJsUrl);
    expect(
      latest.some(
        (e) =>
          e.violatedDirective.startsWith('script-src') ||
          e.effectiveDirective.startsWith('script-src'),
      ),
    ).toBe(true);
  });
});
