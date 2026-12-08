import { OFF_FOUND_CODE, OFF_FOUND_NAME } from '../fixtures/nutrition/off';
import { expect, expectNoAxeViolations, test } from '../support/journey';
import {
  collectExternalResourceOrigins,
  installNetworkGuard,
  installResourceOriginTracker,
} from '../support/network';
import { installClock } from '../support/records';

/**
 * Journey 13: Privacy — zero third-party traffic (Deliverable 5, ARCH §13 "Anyone else: nothing").
 * Test 1 runs a full journey (onboarding, food search & log, a workout, progress, export) with Open Food Facts
 * consent denied and asserts zero requests to any non-app origin across both `context.on('request')` and
 * `performance.getEntriesByType('resource')` accumulated across every screen navigation.
 * Test 2 grants consent and asserts only the two Open Food Facts hosts (`world.openfoodfacts.org`,
 * `search.openfoodfacts.org`) were contacted, all served through stubs with non-zero hit counts.
 */
test.use({
  serviceWorkers: 'block',
  timezoneId: 'UTC',
});

test('[PL-1] [FD-3] [DP-1] full user journey with OFF consent denied makes zero requests to any third-party origin', async ({
  page,
  context,
  browserName,
}, testInfo) => {
  // K36 (docs/KNOWN_ISSUES.md): WebKit (iphone-webkit & desktop-webkit) cuts off background lazy chunk imports
  // across rapid cross-route navigations and emits `TypeError: Importing a module script failed` in console.
  // Follow-up: UI-refresh A's `quietLazy` fixes this; whoever merges second (Q1 or UI-refresh A) removes this fixme.
  test.fixme(
    browserName === 'webkit',
    'K36: WebKit aborts lazy chunk import on cross-route navigation (fixed by UI-refresh A quietLazy)',
  );
  // Cross-route denied-consent privacy audit (onboarding through workout and JSON export) needs slow timeout.
  test.slow();
  const baseURL = testInfo.project.use.baseURL;
  if (!baseURL) throw new Error('Playwright project.use.baseURL must be set');
  const appOrigin = new URL(baseURL).origin;
  await installResourceOriginTracker(page);
  const resourceOrigins = new Set<string>();
  const recordOrigins = async (): Promise<void> => {
    for (const origin of await collectExternalResourceOrigins(page, appOrigin)) {
      resourceOrigins.add(origin);
    }
  };
  const guard = await installNetworkGuard(context, { baseURL, blockAllExternal: true });
  const { today } = await installClock(page, '2026-12-06T10:00:00.000Z');

  // Onboarding (quick Skip setup -> then configure privacy deny in Settings)
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/);
  await page.getByRole('button', { name: 'Skip setup and go straight to app' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState('networkidle');
  await expectNoAxeViolations(page);
  await recordOrigins();

  await page.goto('/settings/privacy');
  await expect(
    page.getByRole('heading', { level: 1, name: /Settings|Privacy & Data Lookups/i }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await expectNoAxeViolations(page);
  await page
    .locator('label')
    .filter({ has: page.getByRole('radio', { name: /^Never allow/i }) })
    .click();
  await page.waitForLoadState('networkidle');
  await recordOrigins();

  // Food search & log
  await page.goto(`/food/${today}/add?tab=search`);
  await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
  await page
    .getByRole('list', { name: 'Search results' })
    .getByRole('button', { name: /^Cereals, oats, regular and quick/ })
    .click({ timeout: 30_000 });
  await page
    .getByRole('form', { name: /^Serving of / })
    .getByRole('button', { name: /^Add to / })
    .click();
  await expect(page.getByRole('status').filter({ hasText: /^Added .* to / })).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForLoadState('networkidle');
  await recordOrigins();

  // Attempt barcode miss while OFF consent is denied -> zero external requests
  await page.goto(`/food/${today}/scan`);
  const denyField = page.getByRole('textbox', { name: 'Barcode number' });
  await expect(denyField).toBeVisible({ timeout: 20_000 });
  await denyField.fill(OFF_FOUND_CODE);
  await denyField.press('Enter');
  await expect(page.getByText(/denied|privacy settings/i).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await recordOrigins();

  // Workout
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
  const skip = page.getByRole('button', { name: /^Skip$/i });
  if (await skip.isVisible()) await skip.click();
  await page.getByRole('button', { name: 'Finish', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page).toHaveURL(/\/train$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForLoadState('networkidle');
  await recordOrigins();

  // Progress & Export
  await page.goto('/progress');
  await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
    timeout: 20_000,
  });
  await expectNoAxeViolations(page);
  await page.waitForLoadState('networkidle');
  await recordOrigins();
  await page.goto('/data');
  await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible({
    timeout: 15_000,
  });
  await expectNoAxeViolations(page);
  if (browserName === 'chromium') {
    const dlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export JSON' }).click();
    await dlPromise;
  } else {
    await page.getByRole('button', { name: 'Export JSON' }).click();
    await expect(
      page.getByText(/^Saved castiron-export-\d{4}-\d{2}-\d{2}\.json\.$/).first(),
    ).toBeVisible();
  }
  await recordOrigins();

  expect(guard.unexpectedExternal).toEqual([]);
  expect([...guard.externalOrigins]).toEqual([]);
  expect(guard.off.all()).toBe(0);
  expect([...resourceOrigins]).toEqual([]);
});

test('[FD-3] [FD-9] consented Open Food Facts lookups contact only the two stubbed OFF hosts', async ({
  page,
  context,
}, testInfo) => {
  // K36 (docs/KNOWN_ISSUES.md): on desktop-webkit, navigating `/today` -> `/food/.../scan` cuts off
  // in-flight lazy chunk imports and emits `TypeError: Importing a module script failed` in console.
  // Follow-up: UI-refresh A's `quietLazy` fixes this; whoever merges second (Q1 or UI-refresh A) removes this fixme.
  test.fixme(
    testInfo.project.name === 'desktop-webkit',
    'K36: desktop-webkit aborts lazy chunk import across /today -> /food/.../scan (fixed by UI-refresh A quietLazy)',
  );
  // Consented Open Food Facts barcode lookup and branded search stubbing flow needs slow timeout.
  test.slow();
  const baseURL = testInfo.project.use.baseURL;
  if (!baseURL) throw new Error('Playwright project.use.baseURL must be set');
  const appOrigin = new URL(baseURL).origin;
  await installResourceOriginTracker(page);
  const resourceOrigins = new Set<string>();
  const recordOrigins = async (): Promise<void> => {
    for (const origin of await collectExternalResourceOrigins(page, appOrigin)) {
      resourceOrigins.add(origin);
    }
  };
  const guard = await installNetworkGuard(context, {
    baseURL,
    initialProducts: { [OFF_FOUND_CODE]: 'found' },
    initialSearch: 'oats',
  });
  const { today } = await installClock(page, '2026-12-06T10:00:00.000Z');

  await page.goto('/');
  await page.getByRole('button', { name: 'Skip setup and go straight to app' }).click();
  await expect(page).toHaveURL(/\/today$/);
  await page.waitForLoadState('networkidle');

  // Consented OFF barcode lookup
  await page.goto(`/food/${today}/scan`);
  const allowField = page.getByRole('textbox', { name: 'Barcode number' });
  await expect(allowField).toBeVisible({ timeout: 20_000 });
  await allowField.fill(OFF_FOUND_CODE);
  await allowField.press('Enter');
  await page.getByTestId('off-consent').getByRole('button', { name: 'Always allow' }).click();
  await expect(
    page.getByTestId('scan-result').getByRole('heading', { name: OFF_FOUND_NAME }),
  ).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState('networkidle');
  await recordOrigins();

  // Consented OFF branded name search (wait for local search list to settle before clicking OFF button)
  await page.goto(`/food/${today}/add?tab=search`);
  await page.getByRole('searchbox', { name: 'Search foods' }).fill('oats');
  await expect(page.getByRole('list', { name: 'Search results' })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: "Search Open Food Facts for 'oats'" }).click();
  await expect(page.getByText(/Open Database License \(ODbL\)/).first()).toBeVisible({
    timeout: 20_000,
  });
  await recordOrigins();

  expect(guard.off.products.length).toBeGreaterThanOrEqual(1);
  expect(guard.off.searches.length).toBeGreaterThanOrEqual(1);
  expect(guard.off.unstubbed).toEqual([]);
  expect(guard.unexpectedExternal).toEqual([]);
  expect([...guard.externalOrigins].sort()).toEqual([
    'https://search.openfoodfacts.org',
    'https://world.openfoodfacts.org',
  ]);
  for (const origin of resourceOrigins) {
    expect(['https://search.openfoodfacts.org', 'https://world.openfoodfacts.org']).toContain(
      origin,
    );
  }
});
