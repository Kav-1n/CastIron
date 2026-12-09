import { expect, expectNoAxeViolations, test } from '../support/journey';
import { browserUtcDay, returningSettings, seedJourney } from '../support/records';

/**
 * Journey 10: Offline-first PWA (`PL-1`, `FD-1`, `FD-2`, `FD-3`, `TR-1`, `TR-3`).
 * Loads the app with service workers enabled, waits until the SW controls the page (reloading once if needed),
 * drops the network (`context.setOffline(true)`), proves `fetch('/api/health')` fails, verifies core flows work
 * offline without an offline banner, and confirms the offline banner appears only when a network action runs.
 *
 * The test drains `/sw.js` fetches before going offline and after reconnecting; the app-side race
 * (`pwa.ts` `reg.update()` in flight when the network drops) stays under `K37`. Do not allow `/sw.js`.
 */
// Keep real browser clock because service worker registration and update lifecycle require real timers; pin UTC timezone cleanly.
test.use({
  timezoneId: 'UTC',
  allowedConsoleErrors: [
    // Narrow allowance for the deliberate offline proof fetch('/api/health') and network-only OFF consent check.
    /^console\.error: Failed to load resource: (?:net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/api\/health:/,
  ],
});

test('[PL-1] [FD-1] [FD-2] [FD-3] [TR-1] [TR-3] service worker controls page and core logging works offline; offline banner shows only on network action', async ({
  page,
  context,
  browserName,
}, testInfo) => {
  // Service worker activation, offline food search/logging, scan, and workout logger need slow timeout.
  test.slow();
  const today = await browserUtcDay(page);

  await seedJourney(page, {
    settings: [returningSettings()],
  });

  let reloadedForControl = false;
  let swSeen = 0;
  const swInFlight = new Set<import('@playwright/test').Request>();
  context.on('request', (req) => {
    if (new URL(req.url()).pathname === '/sw.js') {
      swSeen += 1;
      swInFlight.add(req);
    }
  });
  const dropSw = (req: import('@playwright/test').Request) => {
    swInFlight.delete(req);
  };
  context.on('requestfinished', dropSw);
  context.on('requestfailed', dropSw);
  const drainSw = async (prevSeen: number, waitForNewMs: number, drainTimeoutMs = 10_000) => {
    if (waitForNewMs > 0) {
      await expect
        .poll(() => swSeen > prevSeen, { timeout: waitForNewMs })
        .toBe(true)
        .catch(() => undefined);
    }
    await expect
      .poll(() => swInFlight.size, {
        timeout: drainTimeoutMs,
        message: 'a /sw.js request is still in flight',
      })
      .toBe(0);
  };

  await test.step('Wait until service worker controls the page', async () => {
    const swBeforeFirst = swSeen;
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 20_000,
    });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    const hasController = await page.evaluate(() => navigator.serviceWorker.controller !== null);
    if (!hasController) {
      reloadedForControl = true;
      const swBeforeReload = swSeen;
      await page.reload();
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
          timeout: 20_000,
        })
        .toBe(true);
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
        timeout: 20_000,
      });
      await drainSw(swBeforeReload, 2_000);
    } else {
      await drainSw(swBeforeFirst, 5_000);
    }
    // Wait for startup /sw.js fetch to finish, then warm a UPC shard via SPA navigation
    // (avoiding extra controlled page.goto full loads that re-trigger reg.update() right before going offline).
    await drainSw(swSeen, 0);
    await page
      .getByRole('group', { name: 'Quick actions' })
      .getByRole('button', { name: 'Scan barcode' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/scan$`));
    const warmField = page.getByRole('textbox', { name: 'Barcode number' });
    await expect(warmField).toBeVisible({ timeout: 20_000 });
    await warmField.fill('0011110109569');
    await warmField.press('Enter');
    await expect(
      page.getByTestId('scan-result').getByRole('heading', { name: /Cookies N' Cream/ }),
    ).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await page
      .getByRole('navigation')
      .getByRole('link', { name: 'Today', exact: true })
      .first()
      .click();
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 20_000,
    });
    await page.waitForLoadState('networkidle');
    await drainSw(swSeen, 0);
    // Confirm the SW actively controls the page and annotate whether an extra reload was needed.
    testInfo.annotations.push({
      type: 'sw-first-load',
      description: `reloadedForControl=${String(reloadedForControl)}`,
    });
    expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  });

  await test.step('Go offline and prove /api/health fails', async () => {
    await context.setOffline(true);
    const healthOk = await page.evaluate(async () => {
      try {
        const res = await fetch('/api/health');
        return res.ok;
      } catch {
        return false;
      }
    });
    expect(healthOk).toBe(false);
    // No offline banner should appear just from being offline on /today
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
  });

  await test.step('FD-1 & FD-2: offline food search & serving log work with no offline banner', async () => {
    await page.goto(`/food/${today}/add?tab=search`);
    await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
    await page
      .getByRole('list', { name: 'Search results' })
      .getByRole('button', { name: /^Cereals, oats, regular and quick/ })
      .click({ timeout: 30_000 });
    await page
      .getByRole('form', { name: /^Serving of / })
      .getByRole('button', { name: /^Add to / })
      .click();
    await expect(
      page.getByRole('region', { name: 'Notifications' }).getByText(/^Added Cereals, oats/),
    ).toBeVisible();
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
  });

  await test.step('FD-3: manual barcode entry of bundled USDA UPC works offline', async () => {
    await page.goto(`/food/${today}/scan`);
    await expect(page.getByTestId('scan-page')).toBeVisible({ timeout: 20_000 });
    const barcodeField = page.getByRole('textbox', { name: 'Barcode number' });
    await expect(barcodeField).toBeVisible({ timeout: 15_000 });
    await barcodeField.fill('0011110109569');
    await barcodeField.press('Enter');
    const result = page.getByTestId('scan-result');
    await expect(result.getByRole('heading', { name: /Cookies N' Cream/ })).toBeVisible({
      timeout: 20_000,
    });
    await result.getByRole('button', { name: /^Add to / }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
  });

  await test.step('TR-1 & TR-3: exercise library and active workout logger work offline', async () => {
    await page.goto('/train/exercises');
    await expect(page.getByRole('heading', { level: 1, name: /Exercises/i })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('searchbox', { name: /Search exercises/i }).fill('bench press');
    await expect(page.getByRole('link', { name: /Barbell Bench Press/i }).first()).toBeVisible({
      timeout: 15_000,
    });

    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);
    await page.getByRole('button', { name: 'Add exercise' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Add exercise' });
    await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Bench Press');
    await picker
      .getByRole('button', { name: /Barbell Bench Press/i })
      .first()
      .click();
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();
    await expect(
      page.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
    ).toBeChecked();
    const skip = page.getByRole('button', { name: /^Skip$/i });
    await expect(skip).toBeVisible({ timeout: 10_000 });
    await skip.click();
    await expect(page.getByText(/You're offline\./)).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  await test.step('PL-1: offline banner appears only when invoking a network-only action', async () => {
    await page.goto('/account/signin');
    await expect(page.getByRole('heading', { level: 1, name: 'Sign In' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByText(
        "You're offline. Account changes need an internet connection—your local data is unaffected.",
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // Let pwa.ts's 'online' update check start (if triggered) and finish cleanly before teardown closes the context.
    // Only WebKit is given time to start a new /sw.js request after reconnecting; Chromium starts none here, so its
    // 5 s wait for one only ever timed out (Q1 R3-N1). Both still wait for any request in flight to finish.
    const swBeforeReconnect = swSeen;
    await context.setOffline(false);
    await drainSw(swBeforeReconnect, browserName === 'webkit' ? 5_000 : 0, 5_000);
  });
});
