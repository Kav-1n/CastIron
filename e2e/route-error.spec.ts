import { expect, expectNoAxeViolations, test } from './support/test';

// The blocked MoreHub chunk is deliberate: Chromium logs the 404/failed dynamic import and
// WebKit logs "Importing a module script failed". One regex because Playwright treats a 2-element
// array in test.use as a [value, options] tuple.
test.use({
  serviceWorkers: 'block',
  allowedConsoleErrors: [
    /\/assets\/MoreHub-[\w-]+\.js|404 \(Not Found\)|Failed to load resource|Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module/,
  ],
});

test.describe('route chunk failure recovery', () => {
  test('shows styled RouteErrorScreen after first load and reload both fail, passes axe, and recovers on Try again', async ({
    page,
  }) => {
    test.setTimeout(60_000);

    const chunkPattern = '**/assets/MoreHub-*.js';
    let failedAttempts = 0;

    await page.route(chunkPattern, (route) => {
      failedAttempts += 1;
      return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Not found' });
    });

    // Navigate directly to /more while its lazy chunk returns 404 on both the initial load
    // and TanStack Router's automatic reload-once.
    await page.goto('/more');

    // Wait for our styled defaultErrorComponent (after the automatic reload also fails).
    await expect(
      page.getByRole('heading', { level: 2, name: "Couldn't load this page" }),
    ).toBeVisible({ timeout: 20_000 });
    expect(failedAttempts).toBeGreaterThanOrEqual(2);

    await expect(
      page.getByText(
        'Check your connection and try again, or reload Castiron. Your local data is safe.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();

    // Never expose raw error text, chunk URLs, or stack traces.
    const mainText = (await page.locator('main').textContent()) ?? '';
    expect(mainText).not.toMatch(/MoreHub-|Failed to fetch|Importing a module script|TypeError/i);

    await expectNoAxeViolations(page);

    // Restore the chunk and click Try again -> /more loads cleanly.
    await page.unroute(chunkPattern);
    await page.getByRole('button', { name: 'Try again' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible({
      timeout: 20_000,
    });
    await expectNoAxeViolations(page);
  });
});
