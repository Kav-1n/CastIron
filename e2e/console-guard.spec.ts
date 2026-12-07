import { expect, test, unexpectedErrors, WEBKIT_CANCELLED_DATA_FETCH } from './support/test';

test.describe('console guard self-test', () => {
  test('fails on an unexpected console.error', async ({ page }) => {
    test.fail();
    await page.goto('/today');
    await Promise.all([
      page.waitForEvent('console', (message) => message.type() === 'error'),
      page.evaluate(() => {
        console.error('castiron-guard-probe');
      }),
    ]);
  });

  test('fails on an uncaught error thrown inside setTimeout', async ({ page }) => {
    test.fail();
    await page.goto('/today');
    await Promise.all([
      page.waitForEvent('pageerror'),
      page.evaluate(() => {
        setTimeout(() => {
          throw new Error('castiron-guard-probe');
        }, 0);
      }),
    ]);
  });

  test.describe('matching global-flag allowance', () => {
    // Self-test probe: verifies `/g` regex allowances match repeated identical messages.
    test.use({ allowedConsoleErrors: [/castiron-guard-probe/g] });

    test('passes when an allowed console.error is logged twice', async ({ page }) => {
      await page.goto('/today');
      for (let i = 0; i < 2; i += 1) {
        await Promise.all([
          page.waitForEvent('console', (message) => message.type() === 'error'),
          page.evaluate(() => {
            console.error('castiron-guard-probe');
          }),
        ]);
      }
    });
  });

  test.describe('non-matching allowance', () => {
    // Self-test probe: deliberately non-matching allowance must still let the guard fail.
    test.use({ allowedConsoleErrors: [/something-else/] });

    test('fails when an allowance does not match the error', async ({ page }) => {
      test.fail();
      await page.goto('/today');
      await Promise.all([
        page.waitForEvent('console', (message) => message.type() === 'error'),
        page.evaluate(() => {
          console.error('castiron-guard-probe');
        }),
      ]);
    });
  });

  test.describe('CSP violation with wildcard allowance', () => {
    // Self-test probe: verifies CSP violations fail even when allowedConsoleErrors matches everything.
    test.use({ allowedConsoleErrors: [/.*/] });

    test('fails on an injected inline script blocked by CSP even with [/.*/]', async ({ page }) => {
      test.fail();
      await page.goto('/today');
      await Promise.all([
        page.waitForEvent('console', (message) => message.type() === 'error'),
        page.evaluate(() => {
          const script = document.createElement('script');
          script.textContent = 'window.__castironGuardProbe = true;';
          document.head.appendChild(script);
        }),
      ]);
    });

    test('fails on a CSP violation in a page opened with context.newPage() even with [/.*/]', async ({
      context,
    }) => {
      test.fail();
      const secondPage = await context.newPage();
      await secondPage.goto('/today');
      await Promise.all([
        secondPage.waitForEvent('console', (message) => message.type() === 'error'),
        secondPage.evaluate(() => {
          const script = document.createElement('script');
          script.textContent = 'window.__castironGuardProbeNewPage = true;';
          document.head.appendChild(script);
        }),
      ]);
    });
  });

  test('installs the securitypolicyviolation init script on pages opened with context.newPage()', async ({
    context,
  }) => {
    const secondPage = await context.newPage();
    await secondPage.goto('/today');
    const installed = await secondPage.evaluate(() => Array.isArray(window.__cspViolations));
    expect(installed).toBe(true);
  });

  test('the built-in WebKit allowance matches only a cancelled same-origin /data/ JSON fetch', () => {
    const allowed = [WEBKIT_CANCELLED_DATA_FETCH];
    // As Playwright reports it (split at the first colon), and as a console line.
    const cancelled = [
      'pageerror: Fetch API cannot load http: /localhost:4925/data/exercises.395994fd58c8.json due to access control checks.',
      'console.error: Fetch API cannot load http://localhost:4925/data/foods-generic.0123abcd.json due to access control checks. (http://localhost:4925/today:0)',
    ];
    expect(unexpectedErrors(cancelled, allowed)).toEqual([]);
    const others = [
      'pageerror: Fetch API cannot load http: /localhost:4925/api/sync/pull due to access control checks.',
      'pageerror: Fetch API cannot load https: /example.com/data/foods.json due to access control checks.',
      'pageerror: Fetch API cannot load http: /localhost:4925/data/app.js due to access control checks.',
      'pageerror: TypeError: Load failed',
      'console.error: castiron-guard-probe (http://localhost:4925/today:1)',
    ];
    expect(unexpectedErrors(others, allowed)).toEqual(others);
  });

  test('allows a cancelled /data/ fetch message in WebKit only', async ({ page, browserName }) => {
    // In Chromium the same line must still fail the test.
    if (browserName !== 'webkit') test.fail();
    await page.goto('/today');
    await Promise.all([
      page.waitForEvent('console', (message) => message.type() === 'error'),
      page.evaluate(() => {
        console.error(
          `Fetch API cannot load ${location.origin}/data/foods.0123abcd.json due to access control checks.`,
        );
      }),
    ]);
  });
});
