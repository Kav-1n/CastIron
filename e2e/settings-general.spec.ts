import { mkdirSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import {
  expect,
  expectNoAxeViolations,
  test,
  unexpectedErrors,
  watchConsoleErrors,
} from './support/test';

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

async function shoot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync('.shots/B8', { recursive: true });
  await page.screenshot({ path: `.shots/B8/${name}.png`, fullPage: false });
}

test.describe('settings sections, install card, and SW update deferral (PL-8, PL-3, ON-4, PL-2)', () => {
  test.describe('settings & install card (seeded)', () => {
    test.use({ serviceWorkers: 'block' });

    test('[PL-8] [PL-3] renders /settings and general/privacy/storage sections at 390x844 and 1440x900, persists preferences, toggles shortcuts, and passes axe', async ({
      page,
    }) => {
      test.slow();
      await seedRecords(page, RETURNING_SETTINGS);

      // 1. Mobile 390x844: section list -> detail -> Back to Settings, axe on each
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/settings');
      await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
      await expectNoAxeViolations(page);

      await page.getByRole('link', { name: /Units & Display/i }).click();
      await expect(page).toHaveURL(/\/settings\/general$/);
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-general-390');

      await page
        .getByRole('link', { name: /Settings/i })
        .first()
        .click();
      await expect(page).toHaveURL(/\/settings$/);

      // 2. Desktop 1440x900: SplitPane side-by-side, unit changes, keyboard shortcuts toggle, privacy & storage axe
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/settings/general');
      await expect(page.getByRole('radio', { name: 'Kilograms (kg)' })).toBeChecked();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-general-1440');

      await page.getByRole('radio', { name: 'Pounds (lb)' }).click();
      await page.getByRole('radio', { name: 'Kilojoules (kJ)' }).click();
      await page.getByRole('radio', { name: 'Sunday' }).click();
      await expect(page.getByText('Saved')).toBeVisible();

      // Turn off single-key keyboard shortcuts: `?` no longer opens dialog, while Control+k still opens Command Palette
      await page
        .locator('label')
        .filter({ has: page.getByRole('switch', { name: /^Keyboard shortcuts/i }) })
        .click();
      await expect(page.getByRole('switch', { name: /^Keyboard shortcuts/i })).not.toBeChecked();

      await page.getByRole('main').focus();
      await page.keyboard.press('?');
      await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

      await page.keyboard.press('Control+k');
      await expect(page.getByLabel('Search commands and actions')).toBeVisible();
      await page.keyboard.press('Escape');

      // Reload verifies units and weekStart persisted in IndexedDB
      await page.reload();
      await expect(page.getByRole('radio', { name: 'Pounds (lb)' })).toBeChecked();
      await expect(page.getByRole('radio', { name: 'Kilojoules (kJ)' })).toBeChecked();
      await expect(page.getByRole('radio', { name: 'Sunday' })).toBeChecked();

      // Privacy section: exact Open Food Facts sentence + radio persistence + axe
      await page.goto('/settings/privacy');
      await expect(
        page.getByText(
          'Lookups send only the barcode number to Open Food Facts; nothing else about you leaves this device.',
        ),
      ).toBeVisible();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-privacy-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'settings-privacy-390');
      await page.setViewportSize({ width: 1440, height: 900 });
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /^Never allow/i }) })
        .click();
      await expect(page.getByRole('radio', { name: /^Never allow/i })).toBeChecked();

      // Storage section: storage card + install card + axe
      await page.goto('/settings/storage');
      await expect(page.getByRole('heading', { name: 'On-device storage' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Home Screen & app install' })).toBeVisible();
      await expectNoAxeViolations(page);
      await shoot(page, 'settings-storage-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'settings-storage-390');
      await page.setViewportSize({ width: 1440, height: 900 });
    });

    test('[ON-4] shows Today settings.install card on iOS Safari outside standalone after onboarding, expands 2-step guide, and dismisses for 30 days', async ({
      browser,
    }, testInfo) => {
      const baseURL = testInfo.project.use.baseURL;
      const iosContext = await browser.newContext({
        ...(baseURL ? { baseURL } : {}),
        viewport: { width: 390, height: 844 },
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
        serviceWorkers: 'block',
      });
      const watch = watchConsoleErrors(iosContext);
      try {
        const page = await iosContext.newPage();
        await seedRecords(page, RETURNING_SETTINGS);
        await page.goto('/today');
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeVisible();

        await page.getByRole('button', { name: 'How to install' }).click();
        await expect(page.getByText(/1\. Tap Share in Safari's toolbar/i)).toBeVisible();
        await expect(page.getByText(/2\. Choose Add to Home Screen/i)).toBeVisible();

        await page.getByRole('button', { name: 'Not now' }).click();
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeHidden();

        // Remains dismissed across reload
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
        await expect(
          page.getByRole('heading', { name: 'Add Castiron to your Home Screen' }),
        ).toBeHidden();
      } finally {
        await iosContext.close();
      }
      expect(watch.csp).toEqual([]);
      expect(unexpectedErrors(watch.errors, [])).toEqual([]);
    });
  });

  test('[PL-2] suppresses Restart update toast during an active workout, shows deferral subtext in ActiveWorkoutBar, and shows Restart toast once workout ends', async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1440, height: 900 });

    const upstreamBase = testInfo.project.use.baseURL ?? 'http://localhost:4995';
    const upstreamUrl = new URL(upstreamBase);
    let swRevision = 1;

    // Real HTTP pass-through proxy on an ephemeral localhost port so browser-process ServiceWorker
    // script fetches (`reg.update()`) receive a byte-distinct v2 `/sw.js` in both Chromium and WebKit.
    const proxy = createServer((req, res) => {
      const reqPath = req.url ?? '/';
      const fwdHeaders: Record<string, string | string[] | undefined> = {
        ...req.headers,
        host: upstreamUrl.host,
        'accept-encoding': 'identity',
      };
      delete fwdHeaders['if-none-match'];

      const upstreamReq = httpRequest(
        {
          hostname: upstreamUrl.hostname,
          port: Number(upstreamUrl.port),
          path: reqPath,
          method: req.method ?? 'GET',
          headers: fwdHeaders,
        },
        (upstreamRes) => {
          const chunks: Buffer[] = [];
          upstreamRes.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
          });
          upstreamRes.on('end', () => {
            const outHeaders = { ...upstreamRes.headers };
            delete outHeaders['content-length'];
            delete outHeaders['transfer-encoding'];
            const pathname = reqPath.split('?')[0];
            if (pathname === '/sw.js' && swRevision > 1) {
              const updated = `${Buffer.concat(chunks).toString('utf8')}\n/* b8-sw-rev-${String(swRevision)} */\n`;
              res.writeHead(upstreamRes.statusCode ?? 200, outHeaders);
              res.end(updated);
              return;
            }
            res.writeHead(upstreamRes.statusCode ?? 200, outHeaders);
            res.end(Buffer.concat(chunks));
          });
        },
      );
      upstreamReq.on('error', () => {
        res.writeHead(502);
        res.end('proxy error');
      });
      req.pipe(upstreamReq);
    });

    await new Promise<void>((resolve) => {
      proxy.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    const proxyPort = (proxy.address() as AddressInfo).port;
    const proxyOrigin = `http://localhost:${String(proxyPort)}`;

    try {
      // 1. Load /train with real ServiceWorker and wait until SW controls the page
      await page.goto(`${proxyOrigin}/train`);
      await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible({
        timeout: 30_000,
      });
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
      await page.waitForLoadState('networkidle');

      // 2. Start an empty workout so an active workout is in progress
      await page.getByRole('button', { name: 'Start empty workout' }).click();
      await expect(page).toHaveURL(/\/train\/workout\//);

      // Navigate to /today so ActiveWorkoutBar is mounted in the shell
      await page
        .getByRole('complementary', { name: 'Sidebar navigation' })
        .getByRole('link', { name: 'Today', exact: true })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

      // 3. Advance `/sw.js` to revision 2 and trigger a real SW update check
      swRevision = 2;
      await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      });

      // 4. ActiveWorkoutBar shows "Update installs after your workout", and NO Restart toast is shown!
      const activeBar = page.getByRole('region', { name: 'Active workout and rest timer' });
      await expect(activeBar.getByText('Update installs after your workout')).toBeVisible({
        timeout: 30_000,
      });
      const notifications = page.getByRole('region', { name: 'Notifications' });
      await expect(notifications.getByRole('button', { name: 'Restart' })).toBeHidden();

      // 5. Resume active workout and discard it -> "Update ready · Restart" toast appears immediately!
      await activeBar.getByRole('button', { name: 'Resume' }).click();
      await expect(page).toHaveURL(/\/train\/workout\//);
      await page.getByRole('button', { name: 'Discard workout' }).first().click();
      const confirmDialog = page.getByRole('alertdialog');
      await expect(confirmDialog).toBeVisible();
      await confirmDialog.getByRole('button', { name: 'Discard workout' }).click();

      await expect(notifications.getByText('Update ready')).toBeVisible({ timeout: 20_000 });
      await expect(notifications.getByRole('button', { name: 'Restart' })).toBeVisible();
    } finally {
      proxy.closeAllConnections();
      await new Promise<void>((resolve) => {
        proxy.close(() => {
          resolve();
        });
      });
    }
  });
});

/** Q3-1-3: the flow header is the shared PageHeader; at 200% text its title, back link and actions still fit. */
async function measureFlowHeader(
  page: Page,
  backName: RegExp,
  actionName?: string,
): Promise<{
  readonly h1Text: string;
  readonly h1Clipped: boolean;
  readonly back: { readonly width: number; readonly height: number } | null;
  readonly action: {
    readonly left: number;
    readonly right: number;
    readonly height: number;
  } | null;
  readonly vw: number;
  readonly overflow: number;
}> {
  const header = page.locator('main header').first();
  const h1 = header.locator('h1');
  await expect(h1).toBeVisible({ timeout: 15_000 });
  const backBox = await header.getByRole('link', { name: backName }).boundingBox();
  const actionBox = actionName
    ? await header.getByRole('button', { name: actionName }).boundingBox()
    : null;
  const dims = await h1.evaluate((el) => ({
    text: el.textContent,
    clipped: el.scrollWidth > el.clientWidth,
    vw: document.documentElement.clientWidth,
    // The header's own boxes and text only: page content below it is out of this check's scope.
    overflow: (() => {
      const header = el.closest('header');
      if (!header) return 0;
      let right = header.getBoundingClientRect().right;
      for (const node of header.querySelectorAll('*'))
        right = Math.max(right, node.getBoundingClientRect().right);
      const walker = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(n);
        right = Math.max(right, range.getBoundingClientRect().right);
      }
      return Math.ceil(right - document.documentElement.clientWidth);
    })(),
  }));
  return {
    h1Text: dims.text,
    h1Clipped: dims.clipped,
    back: backBox ? { width: backBox.width, height: backBox.height } : null,
    action: actionBox
      ? { left: actionBox.x, right: actionBox.x + actionBox.width, height: actionBox.height }
      : null,
    vw: dims.vw,
    overflow: dims.overflow,
  };
}

async function setTextSize(page: Page, zoom: '100%' | '200%'): Promise<void> {
  await page.evaluate((z) => {
    document.documentElement.style.fontSize = z === '100%' ? '' : z;
  }, zoom);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test.describe('phone settings section header (Q3-1-3)', () => {
  test('uses the shared header with a 44 px back link and an unclipped title at 320 and 390 px with 200% text', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_SETTINGS);
    for (const width of [320, 390] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/settings/general');
      await setTextSize(page, '200%');
      const tag = `/settings/general @ ${String(width)}/200%`;
      const m = await measureFlowHeader(page, /^Settings$/);
      expect.soft(m.h1Text, `${tag}: title`).toBe('Units & Display');
      expect.soft(m.h1Clipped, `${tag}: title not clipped`).toBe(false);
      expect.soft(m.overflow, `${tag}: header inside the screen`).toBeLessThanOrEqual(0);
      expect.soft(m.back?.width ?? 0, `${tag}: back link width`).toBeGreaterThanOrEqual(44);
      expect.soft(m.back?.height ?? 0, `${tag}: back link height`).toBeGreaterThanOrEqual(44);
      const pinned = await page.locator('main header').first().getAttribute('data-pinned');
      expect.soft(pinned, `${tag}: the shared sticky header`).not.toBeNull();
    }
  });
});
