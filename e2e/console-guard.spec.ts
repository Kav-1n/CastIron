import { expect, test } from './support/test';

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
});
