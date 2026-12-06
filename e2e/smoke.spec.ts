import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __cspViolations: string[];
  }
}

/** Records every CSP violation as soon as the document exists. Any entry fails the test. */
async function trackCspViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations.push(
        `${event.violatedDirective} blocked ${event.blockedURI || 'inline'} (${event.sourceFile}:${String(event.lineNumber)})`,
      );
    });
  });
}

test.describe('smoke', () => {
  test('loads the shell with no console errors and no CSP violations', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
    page.on('requestfailed', (request) =>
      problems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`),
    );
    await trackCspViolations(page);

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/today$/);
    await expect(page).toHaveTitle('Today · Castiron');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await page.waitForLoadState('networkidle');

    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('makes no third-party requests', async ({ page, baseURL }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin !== new URL(baseURL ?? '').origin && url.protocol.startsWith('http')) {
        external.push(request.url());
      }
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    expect(external).toEqual([]);
  });

  test('serves the security headers on the shell', async ({ request }) => {
    const res = await request.get('/', { headers: { accept: 'text/html' } });
    const headers = res.headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['cross-origin-resource-policy']).toBe('same-origin');
    // Plain-http loopback omits HSTS and upgrade-insecure-requests (see apps/server/src/security-headers.ts);
    // the full set for real hosts is covered by the server unit tests.
    expect(headers['strict-transport-security']).toBeUndefined();
    expect(headers['content-security-policy']).not.toContain('upgrade-insecure-requests');
    expect(headers['permissions-policy']).toContain('camera=(self)');
    expect(headers['cache-control']).toBe('no-cache');
  });

  test('falls back to the shell for deep links but not for API paths or missing files', async ({
    page,
    request,
  }) => {
    const response = await page.goto('/some/deep/link');
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    expect((await request.get('/api/does-not-exist')).status()).toBe(404);
    expect((await request.get('/assets/missing-file.js')).status()).toBe(404);
  });

  test('GET /api/health is ok', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      version: '0.1.0',
      protocol: 1,
      minClientVersion: '0.1.0',
      limits: { maxChanges: 200, maxBodyBytes: 1048576, maxBlobBytes: 65536, pullLimit: 500 },
    });
    expect(res.headers()['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers()['cache-control']).toBe('no-store');
  });

  test('web manifest and icons are served', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest');
    expect(res.status()).toBe(200);
    const manifest = (await res.json()) as {
      name: string;
      short_name: string;
      display: string;
      start_url: string;
      scope: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(manifest).toMatchObject({
      name: 'Castiron',
      short_name: 'Castiron',
      display: 'standalone',
      start_url: '/',
      scope: '/',
    });
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(['192x192', '512x512', '512x512']);
    for (const icon of [...manifest.icons.map((i) => i.src), '/apple-touch-icon.png']) {
      const iconRes = await request.get(icon);
      expect(iconRes.status(), icon).toBe(200);
      expect(iconRes.headers()['content-type'], icon).toBe('image/png');
    }
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`has no serious or critical axe violations (${colorScheme})`, async ({ page }) => {
      await trackCspViolations(page);
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      await expect(page.getByRole('main')).toBeVisible();
      // Check CSP before axe runs, so axe's own instrumentation cannot hide or cause a violation.
      expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      const blocking = results.violations.filter(
        (violation) => violation.impact === 'serious' || violation.impact === 'critical',
      );
      expect(
        blocking.map((violation) => `${violation.id}: ${violation.help}`),
        JSON.stringify(blocking, null, 2),
      ).toEqual([]);
    });
  }

  test('registers a service worker that controls the page', async ({ page }) => {
    await page.goto('/');
    const scope = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.scope;
    });
    expect(scope).toBe(new URL('/', page.url()).href);
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
  });
});
