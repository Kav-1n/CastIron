import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    __shellCspViolations: string[];
  }
}

async function trackCspViolations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.__shellCspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__shellCspViolations.push(
        `${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`,
      );
    });
  });
}

async function assertAxeClean(
  page: Page,
  path: string,
  colorScheme: 'light' | 'dark',
): Promise<void> {
  await trackCspViolations(page);
  await page.emulateMedia({ colorScheme });
  await page.goto(path);
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  expect(await page.evaluate(() => window.__shellCspViolations)).toEqual([]);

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
}

test.describe('app shell (PL-6, PL-7, TD-3)', () => {
  test('renders bottom tab bar at 390x844 and navigates Today -> More -> Settings', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await trackCspViolations(page);

    await page.goto('/');
    await expect(page).toHaveURL(/\/today$/);

    const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
    await expect(bottomNav).toBeVisible();
    for (const tab of ['Today', 'Food', 'Train', 'Progress', 'More']) {
      await expect(bottomNav.getByRole('link', { name: tab })).toBeVisible();
    }
    await expect(page.getByRole('complementary', { name: 'Sidebar navigation' })).toBeHidden();

    // Navigate to More hub and then Settings
    await bottomNav.getByRole('link', { name: 'More' }).click();
    await expect(page).toHaveURL(/\/more$/);
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();

    await page
      .getByRole('main')
      .getByRole('link', { name: /Settings/i })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    expect(await page.evaluate(() => window.__shellCspViolations)).toEqual([]);
  });

  test('renders sidebar at 1440x900 with sync indicator and keyboard-only navigation + ? overlay', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await trackCspViolations(page);

    await page.goto('/today');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeHidden();
    await expect(sidebar.getByRole('button', { name: /Sync status: Local only/i })).toBeVisible();

    // Keyboard: open `?` shortcuts dialog
    await page.keyboard.press('?');
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
    const shortcutsSwitch = page.getByRole('switch', { name: /Keyboard shortcuts/i });
    await expect(shortcutsSwitch).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

    // Keyboard: g -> s navigates to Settings, g -> t navigates back to Today
    await page.keyboard.press('g');
    await page.keyboard.press('s');
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

    // Keyboard: Command Palette via Control+k, type filter, select with keyboard
    await page.keyboard.press('Control+k');
    const paletteSearch = page.getByLabel('Search commands and actions');
    await expect(paletteSearch).toBeVisible();
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.type('Settings');
    await expect(page.getByRole('option', { name: /Go to Settings/i })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/settings$/);

    expect(await page.evaluate(() => window.__shellCspViolations)).toEqual([]);
  });

  test('persists manual theme via theme-init.js without CSP violations', async ({ page }) => {
    await trackCspViolations(page);
    await page.goto('/today');

    await page.evaluate(() => {
      window.localStorage.setItem('castiron.theme', 'dark');
    });
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

    await page.evaluate(() => {
      window.localStorage.setItem('castiron.theme', 'light');
    });
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');

    expect(await page.evaluate(() => window.__shellCspViolations)).toEqual([]);
  });

  test('has no horizontal overflow at 320 px width on /today, /more, and /settings', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const path of ['/today', '/more', '/settings']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Horizontal overflow on ${path} at 320px`).toBeLessThanOrEqual(0);
    }
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const route of ['/today', '/more', '/settings', '/settings/unknown-section'] as const) {
      test(`axe clean on ${route} (${colorScheme})`, async ({ page }) => {
        await assertAxeClean(page, route, colorScheme);
      });
    }
  }
});
