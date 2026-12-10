import {
  expect,
  test,
  unexpectedErrors,
  WEBKIT_CANCELLED_CATALOG_WORKER,
  WEBKIT_CANCELLED_DATA_FETCH,
} from './support/test';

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

  test('the built-in WebKit allowance for the catalog worker matches only its cancelled script load', () => {
    const allowed = [WEBKIT_CANCELLED_CATALOG_WORKER];
    // As Playwright reported it in batch 18 CI (`smoke.spec.ts:129`, iphone-webkit), and on 127.0.0.1.
    const cancelled = [
      'pageerror: Cannot load http: /localhost:4926/assets/catalog.worker-Bv6MjlaB.js due to access control checks.',
      'pageerror: Cannot load http: //127.0.0.1:4945/assets/catalog.worker-A1b2_C3-.js due to access control checks.',
    ];
    expect(unexpectedErrors(cancelled, allowed)).toEqual([]);
    const others = [
      // Another asset, another worker, another origin.
      'pageerror: Cannot load http: /localhost:4926/assets/search.worker-Bv6MjlaB.js due to access control checks.',
      'pageerror: Cannot load http: /localhost:4926/assets/app.js due to access control checks.',
      'pageerror: Cannot load http: /localhost:4926/assets/catalog-BWkjgIP0.js due to access control checks.',
      'pageerror: Cannot load https: /example.com/assets/catalog.worker-Bv6MjlaB.js due to access control checks.',
      // Other wording: a fetch, a real failure, anything appended.
      'pageerror: Fetch API cannot load http: /localhost:4926/assets/catalog.worker-Bv6MjlaB.js due to access control checks.',
      'pageerror: Cannot load http: /localhost:4926/assets/catalog.worker-Bv6MjlaB.js.',
      'pageerror: Cannot load http: /localhost:4926/assets/catalog.worker-Bv6MjlaB.js due to access control checks. And more',
      // The console form, which WebKit was not seen to emit for the worker script.
      'console.error: Cannot load http://localhost:4926/assets/catalog.worker-Bv6MjlaB.js due to access control checks. (http://localhost:4926/today:0)',
      // What a worker script that really fails logs (a 404).
      'console.error: Failed to load resource: the server responded with a status of 404 (Not Found) (http://localhost:4945/assets/catalog.worker-Bv6MjlaB.js)',
    ];
    expect(unexpectedErrors(others, allowed)).toEqual(others);
  });

  test('allows a cancelled catalog worker script page error in WebKit only', async ({
    page,
    browserName,
  }) => {
    // In Chromium the same page error must still fail the test.
    if (browserName !== 'webkit') test.fail();
    await page.goto('/today');
    await Promise.all([
      page.waitForEvent('pageerror'),
      page.evaluate(() => {
        // Reported as `<name>: <message>`, the shape of WebKit's line once Playwright splits it at the first colon.
        const error = new Error(
          `//${location.host}/assets/catalog.worker-Bv6MjlaB.js due to access control checks.`,
        );
        error.name = 'Cannot load http';
        setTimeout(() => {
          throw error;
        }, 0);
      }),
    ]);
  });
});
