import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

// A returning user (onboarding done), so the first-run redirect from '/' to '/welcome' (B7a1) does not apply.
const RETURNING_USER = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

test.describe('smoke', () => {
  test('loads the shell with no console errors and no CSP violations', async ({ page }) => {
    await seedRecords(page, RETURNING_USER);
    const problems: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(`console.error: ${message.text()}`);
    });
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
    page.on('requestfailed', (request) =>
      problems.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? ''}`),
    );

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/today$/);
    await expect(page).toHaveTitle('Today · Castiron');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await page.waitForLoadState('networkidle');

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
    await page.goto('/today');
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

  test('has no axe violations (light and dark)', async ({ page }) => {
    test.slow();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/today');
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoAxeViolations(page);
    }
  });

  test('follows OS light and dark color schemes by default without storing castiron.theme', async ({
    page,
  }) => {
    for (const [colorScheme, expectedBg, expectedThemeColor] of [
      ['light', 'rgb(243, 245, 248)', '#f3f5f8'],
      ['dark', 'rgb(14, 17, 22)', '#0e1116'],
    ] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto('/today');
      await expect(page.getByRole('main')).toBeVisible();

      const state = await page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement);
        const bodyStyle = getComputedStyle(document.body);
        const activeThemeMeta = [...document.querySelectorAll('meta[name="theme-color"]')].find(
          (meta) => {
            const media = meta.getAttribute('media');
            return !media || window.matchMedia(media).matches;
          },
        );
        return {
          bg: rootStyle.backgroundColor,
          bodyBg: bodyStyle.backgroundColor,
          colorScheme: rootStyle.colorScheme,
          activeThemeColor: activeThemeMeta?.getAttribute('content') ?? null,
          dataTheme: document.documentElement.getAttribute('data-theme'),
          themeKey: window.localStorage.getItem('castiron.theme'),
        };
      });
      expect(state.bg).toBe(expectedBg);
      expect(state.bodyBg).toBe(expectedBg);
      expect(state.colorScheme).toBe('light dark');
      expect(state.activeThemeColor).toBe(expectedThemeColor);
      expect(state.dataTheme).toBeNull();
      expect(state.themeKey).toBeNull();
    }
  });

  test('registers a service worker that controls the page', async ({ page }) => {
    await page.goto('/today');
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
