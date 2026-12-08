import { expect, test } from '../support/test';
import {
  chunk,
  chunkFailureErrors,
  failRequests,
  holdRequests,
  scrollToBottom,
  setTheme,
  settle,
  shoot,
  OFFLINE_ASSET_ERRORS,
  startSession,
} from './support/capture';
import { captureSmall } from './support/small';

/**
 * @shell (Q3-1) states, dark: 320 px and 200% text, the workout bar over Today, overlays (Command Palette, keyboard
 * shortcuts, Customize Today), a toast, offline, a card whose chunk is held (loading) or fails (error), and the
 * route error screen.
 */

captureSmall('shell', [
  {
    slug: 'today',
    path: '/today',
    known: ['Q3-1 tab bar labels at 320 with 200% text', 'Q3-1 page header below 42rem'],
  },
  { slug: 'more', path: '/more', known: ['Q3-1 sync badge on its own row (/more)'] },
  { slug: 'account', path: '/account', known: ['Q3-1 sync badge on its own row (/account)'] },
  { slug: 'settings', path: '/settings' },
  { slug: 'settings-general', path: '/settings/general' },
  { slug: 'data', path: '/data' },
  { slug: 'diagnostics', path: '/diagnostics' },
  { slug: 'account-signup', path: '/account/signup' },
]);

test.describe('@shell states', () => {
  test('today with the workout bar, scrolled to the bottom', async ({ page }, info) => {
    await startSession(page, { profile: 'active', theme: 'dark' });
    await page.goto('/today');
    await settle(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'today',
      state: 'workout-bar',
      theme: 'dark',
      profile: 'active',
      note: 'An active workout (Upper A, 24 min) shows the workout bar over every screen.',
    });
    await scrollToBottom(page);
    await settle(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'today',
      state: 'workout-bar-bottom',
      theme: 'dark',
      profile: 'active',
      screenOnly: true,
      note: 'Scrolled to the bottom: does the workout bar cover the last card?',
      known: ['Q3-1 /today scrolled to the bottom with the workout bar'],
    });
    for (const [slug, path] of [
      ['more', '/more'],
      ['food', '/food'],
      ['progress', '/progress'],
    ] as const) {
      await page.goto(path);
      await settle(page);
      await scrollToBottom(page);
      await settle(page);
      await shoot(page, info, {
        area: 'shell',
        slug,
        state: 'workout-bar-bottom',
        theme: 'dark',
        profile: 'active',
        screenOnly: true,
        note: 'The workout bar over the last rows of another screen.',
      });
    }
  });

  test('overlays: command palette, keyboard shortcuts, customize today, toast', async ({
    page,
  }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await page.goto('/today');
    await settle(page);
    const shot = (state: string, note: string) =>
      shoot(page, info, {
        area: 'shell',
        slug: 'today',
        state,
        theme: 'dark',
        profile: 'seeded',
        screenOnly: true,
        note,
      });

    if (info.project.name === 'desktop-chromium') {
      await page.getByRole('main').focus();
      await page.keyboard.press('Control+k');
      await expect(page.getByLabel('Search commands and actions')).toBeVisible({ timeout: 10_000 });
      await settle(page, { ready: false });
      await shot('palette', 'Command Palette (Ctrl+K).');
      await page.keyboard.type('log');
      await settle(page, { ready: false });
      await shot('palette-query', 'Command Palette filtered by "log".');
      await page.keyboard.press('Escape');

      const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
      await sidebar.getByRole('button', { name: 'Keyboard shortcuts' }).click();
      await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible({
        timeout: 10_000,
      });
      await settle(page, { ready: false });
      await shot('shortcuts', 'Keyboard shortcuts dialog.');
      await page.keyboard.press('Escape');
    }

    await page.getByRole('button', { name: 'Customize', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await settle(page, { ready: false });
    await shot('sheet-customize', 'Customize Today sheet.');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();

    await page
      .getByRole('button', { name: /^Add .+ water$/ })
      .first()
      .click();
    await expect(page.getByRole('region', { name: 'Notifications' })).toBeVisible({
      timeout: 10_000,
    });
    await settle(page);
    await shot('toast', 'The toast after logging 250 ml of water.');
  });
});

test.describe('@shell states: offline', () => {
  // Lazy chunks (sync badge, catalog, housekeeping) and /sw.js requested after the network drops fail to load: there
  // is no service worker in the capture to serve them. Only those failures are allowed, in this block only.
  test.use({ allowedConsoleErrors: OFFLINE_ASSET_ERRORS });

  test('offline: Today, More and an account flow', async ({ page, context }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    for (const [slug, path, ready] of [
      ['today', '/today', null],
      ['more', '/more', null],
      ['account-signin', '/account/signin', /offline/i],
    ] as const) {
      await context.setOffline(false);
      await page.goto(path);
      await settle(page);
      await context.setOffline(true);
      if (ready !== null)
        await expect(page.getByText(ready).first()).toBeVisible({ timeout: 10_000 });
      await settle(page);
      await shoot(page, info, {
        area: 'shell',
        slug,
        state: 'offline',
        theme: 'dark',
        profile: 'seeded',
        note: 'Went offline after the page loaded (no service worker in the capture).',
      });
    }
    await context.setOffline(false);
  });
});

test.describe('@shell states: a Today card while its chunk loads', () => {
  test('nutrition card loading', async ({ page }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    const gate = await holdRequests(page, chunk('NutritionCard'));
    await page.goto('/today');
    await gate.requested;
    await settle(page, { loading: true });
    await shoot(page, info, {
      area: 'shell',
      slug: 'today',
      state: 'loading',
      theme: 'dark',
      profile: 'seeded',
      note: 'The Nutrition card chunk is held: the card shows its loading state.',
    });
    gate.release();
    await settle(page);
  });
});

test.describe('@shell states: errors', () => {
  test.use({ allowedConsoleErrors: chunkFailureErrors('NutritionCard', 'MoreHub') });

  test('a Today card whose chunk fails, and the route error screen', async ({ page }, info) => {
    await startSession(page, { profile: 'seeded', theme: 'dark' });
    await failRequests(page, chunk('NutritionCard'));
    await page.goto('/today');
    await expect(page.getByText(/Couldn.t load/i).first()).toBeVisible({ timeout: 20_000 });
    await settle(page);
    await shoot(page, info, {
      area: 'shell',
      slug: 'today',
      state: 'error-card',
      theme: 'dark',
      profile: 'seeded',
      note: 'The Nutrition card chunk failed to load: the card offers Try again.',
    });
    await failRequests(page, chunk('MoreHub'));
    // The router reloads the page once when a route chunk fails, then shows the route error screen.
    await page.goto('/more');
    await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
      timeout: 20_000,
    });
    await settle(page, { ready: false });
    await shoot(page, info, {
      area: 'shell',
      slug: 'more',
      state: 'error-route',
      theme: 'dark',
      profile: 'seeded',
      note: 'The More page chunk failed to load: the route error screen.',
    });
  });

  test('light theme route error screen', async ({ page }, info) => {
    test.skip(info.project.name !== 'iphone-webkit', 'One light error screen is enough.');
    await startSession(page, { profile: 'empty', theme: 'light' });
    await setTheme(page, 'light');
    await failRequests(page, chunk('MoreHub'));
    await page.goto('/more');
    await expect(page.getByRole('button', { name: /Try again/i }).first()).toBeVisible({
      timeout: 20_000,
    });
    await settle(page, { ready: false });
    await shoot(page, info, {
      area: 'shell',
      slug: 'more',
      state: 'error-route',
      theme: 'light',
      profile: 'empty',
      note: 'The route error screen in light.',
    });
  });
});
