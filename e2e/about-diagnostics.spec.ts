import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { clientIpHeaders } from './support/client-ip';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const DIST = join(process.cwd(), 'apps', 'web', 'dist');

interface DataManifest {
  readonly upc: { readonly release: string; readonly baseUrl: string };
}

function readManifest(): DataManifest {
  return JSON.parse(readFileSync(join(DIST, 'data', 'manifest.json'), 'utf8')) as DataManifest;
}

async function shoot(page: Page, name: string): Promise<void> {
  if (page.context().browser()?.browserType().name() !== 'chromium') return;
  mkdirSync('.shots/B8', { recursive: true });
  await page.screenshot({ path: `.shots/B8/${name}.png`, fullPage: false });
}

test.describe('about, licences, and diagnostics (PL-5, WB-6, PL-4)', () => {
  test.describe('offline precache & cache preservation', () => {
    // During deliberate `context.setOffline(true)` reloads, `registerServiceWorker()` rechecks `/sw.js`
    // in the background; WebKit logs that expected offline SW script check as a console error.
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: (net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/sw\.js:/,
      ],
    });

    test('[PL-5] [WB-6] renders /about and /about/licenses offline after SW precache, shows dataset notices & OSS packages, and passes axe', async ({
      page,
      context,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1440, height: 900 });

      // Load /about once online so the Service Worker installs, activates, and precaches the app + oss-notices chunk
      await page.goto('/about');
      await expect(page.getByRole('heading', { level: 1, name: 'About Castiron' })).toBeVisible({
        timeout: 30_000,
      });
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
      await page.waitForLoadState('networkidle');
      await expectNoAxeViolations(page);
      await shoot(page, 'about-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'about-390');
      await page.setViewportSize({ width: 1440, height: 900 });

      // Go completely offline and verify /about and /about/licenses both work offline from precache!
      await context.setOffline(true);
      try {
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: 'About Castiron' })).toBeVisible();
        await expect(page.getByText(/Not medical advice\./i)).toBeVisible();

        await page.getByRole('link', { name: /Data sources & licences/i }).click();
        await expect(
          page.getByRole('heading', { level: 1, name: /Data sources & licences/i }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { name: 'USDA FoodData Central' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Open Food Facts' })).toBeVisible();
        await expect(page.getByText(/Copyright \(c\) 2018 Daniel Miessler/)).toBeVisible();
        await expect(page.getByText(/fflate@/i)).toBeVisible({ timeout: 20_000 });
        await expect(page.getByText(/zod@/i)).toBeVisible();
        await shoot(page, 'about-licenses-1440');

        await page.setViewportSize({ width: 390, height: 844 });
        await expectNoAxeViolations(page);
        await shoot(page, 'about-licenses-390');

        // Exact /data also loads and reloads offline from the service worker's precached shell (msg_62d233870749)
        await page.goto('/data');
        await expect(
          page.getByRole('heading', { level: 1, name: /Export & Import/i }),
        ).toBeVisible();
        await page.reload();
        await expect(
          page.getByRole('heading', { level: 1, name: /Export & Import/i }),
        ).toBeVisible();
      } finally {
        await context.setOffline(false);
      }
    });

    test('[PL-4] Clear caches preserves workbox-precache-* while dropping runtime caches, and offline reload still works', async ({
      page,
      context,
    }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: 1440, height: 900 });
      const { release, baseUrl } = readManifest().upc;

      await page.goto('/diagnostics');
      await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible({
        timeout: 30_000,
      });
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
      await page.waitForLoadState('networkidle');
      await expectNoAxeViolations(page);
      await shoot(page, 'diagnostics-1440');
      await page.setViewportSize({ width: 390, height: 844 });
      await shoot(page, 'diagnostics-390');
      await page.setViewportSize({ width: 1440, height: 900 });

      // Populate a runtime UPC shard cache (`upc-<release>`)
      await page.evaluate(async (url) => {
        const res = await fetch(url);
        await res.json();
      }, `${baseUrl}000.json`);
      await expect
        .poll(() =>
          page.evaluate(async () => (await caches.keys()).some((name) => name.startsWith('upc-'))),
        )
        .toBe(true);

      // Clear caches via Diagnostics confirmation dialog
      await page.getByRole('button', { name: 'Clear caches' }).click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Clear caches' }).click();
      await expect(page.getByText(/Cleared food lookup cache/i)).toBeVisible();

      const remainingCaches = await page.evaluate(async () => caches.keys());
      expect(remainingCaches.some((name) => name.startsWith('workbox-precache-'))).toBe(true);
      expect(remainingCaches.filter((name) => name.startsWith(`upc-${release}`))).toEqual([]);

      // Offline reload still works because workbox-precache-* was preserved!
      await context.setOffline(true);
      try {
        await page.reload();
        await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible();
      } finally {
        await context.setOffline(false);
      }
    });
  });

  test.describe('diagnostics report privacy canary & malformed search URL', () => {
    test.use({ serviceWorkers: 'block' });

    test('[PL-4] strips hand-edited search params and Copy report never contains username, passphrase, recovery key, or record content', async ({
      page,
      context,
      browserName,
    }, testInfo) => {
      test.setTimeout(180_000);
      await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
      if (browserName === 'chromium') {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      }
      await page.setViewportSize({ width: 390, height: 844 });

      const canaryUsername = `canary${Math.random().toString(16).slice(2, 8).padEnd(6, '0')}`;
      const canaryPassphrase = 'canary-secret-passphrase-never-leak';
      const canaryWorkoutNote = 'SUPER_SECRET_DIARY_CANARY_9911';

      await seedRecords(page, {
        bodyMetrics: [
          {
            id: '00000000-0000-4000-8000-000000000901',
            kind: 'weight',
            day: '2026-12-06',
            loggedAt: Date.parse('2026-12-06T08:00:00Z'),
            measure: { value: 77.7, unit: 'kg' },
            note: canaryWorkoutNote,
            excludeFromTrend: false,
          },
        ],
      });

      // Sign up with canaryUsername & canaryPassphrase
      await page.goto('/account/signup');
      await page.getByLabel('Username', { exact: true }).fill(canaryUsername);
      await page.getByLabel('Passphrase', { exact: true }).fill(canaryPassphrase);
      await page.getByLabel('Device name', { exact: true }).fill('CanaryHostPhone');
      await page.getByRole('button', { name: 'Create account & upload local data' }).click();

      await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
      const groups = (
        await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
      ).map((g) => g.trim());
      const canaryKit = groups.join('-');
      const canaryKitCompact = groups.join('');

      const promptText =
        (await page
          .getByText(/Enter group \d and group \d from your recovery key/)
          .textContent()) ?? '';
      const match = /Enter group (\d) and group (\d)/.exec(promptText);
      if (!match) throw new Error(`Missing prompt: ${promptText}`);
      await page.getByLabel(`Group ${match[1] ?? '1'}`).fill(groups[Number(match[1]) - 1] ?? '');
      await page.getByLabel(`Group ${match[2] ?? '2'}`).fill(groups[Number(match[2]) - 1] ?? '');
      await page.getByRole('button', { name: 'Confirm recovery kit' }).click();
      await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
        timeout: 30_000,
      });
      await page.waitForLoadState('networkidle');

      // Open hand-edited malformed URL /diagnostics?level=bogus&area=sync
      await page.goto('/diagnostics?level=bogus&area=sync');
      await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible();
      await expect(page.getByRole('button', { name: /All levels/i })).toBeVisible();
      await expect(page.getByLabel('Area filter', { exact: true })).toHaveValue('sync');
      await expectNoAxeViolations(page);

      // Intercept clipboard.writeText to capture the exact copied report across all browsers
      await page.evaluate(() => {
        (window as unknown as { __copiedReport?: string }).__copiedReport = '';
        navigator.clipboard.writeText = (text: string) => {
          (window as unknown as { __copiedReport?: string }).__copiedReport = text;
          return Promise.resolve();
        };
      });

      await page.getByRole('button', { name: 'Copy report' }).click();
      await expect(page.getByText('Report copied to clipboard.')).toBeVisible();

      const reportJson = await page.evaluate(
        () => (window as unknown as { __copiedReport?: string }).__copiedReport ?? '',
      );
      expect(reportJson.length).toBeGreaterThan(50);
      expect(reportJson).not.toContain(canaryUsername);
      expect(reportJson).not.toContain(canaryPassphrase);
      expect(reportJson).not.toContain(canaryKit);
      expect(reportJson).not.toContain(canaryKitCompact);
      expect(reportJson).not.toContain('CanaryHostPhone');
      expect(reportJson).not.toContain(canaryWorkoutNote);
      expect(reportJson).not.toContain('77.7');

      const parsed = JSON.parse(reportJson) as {
        sync: { signedIn: boolean; nodeIdPrefix: string };
      };
      expect(parsed.sync.signedIn).toBe(true);
      expect(parsed.sync.nodeIdPrefix).toMatch(/^[0-9a-f]{4}$/);
    });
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

test.describe('diagnostics header (Q3-1-3)', () => {
  test('keeps the title and Copy report inside the screen at 320 and 390 px with 200% text', async ({
    page,
  }) => {
    await seedRecords(page, {
      settings: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        },
      ],
    });
    for (const width of [320, 390] as const) {
      for (const zoom of ['100%', '200%'] as const) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto('/diagnostics');
        await setTextSize(page, zoom);
        const tag = `/diagnostics @ ${String(width)}/${zoom}`;
        const m = await measureFlowHeader(page, /Back to More/, 'Copy report');
        expect.soft(m.h1Text, `${tag}: title`).toBe('Diagnostics');
        expect.soft(m.h1Clipped, `${tag}: title not clipped`).toBe(false);
        expect.soft(m.overflow, `${tag}: header inside the screen`).toBeLessThanOrEqual(0);
        expect.soft(m.back?.width ?? 0, `${tag}: back link width`).toBeGreaterThanOrEqual(44);
        expect.soft(m.back?.height ?? 0, `${tag}: back link height`).toBeGreaterThanOrEqual(44);
        expect.soft(m.action, `${tag}: Copy report`).not.toBeNull();
        expect
          .soft(m.action?.left ?? -1, `${tag}: Copy report left edge`)
          .toBeGreaterThanOrEqual(0);
        expect
          .soft(m.action?.right ?? 1e9, `${tag}: Copy report right edge`)
          .toBeLessThanOrEqual(m.vw);
        expect.soft(m.action?.height ?? 0, `${tag}: Copy report height`).toBeGreaterThanOrEqual(44);
      }
    }
  });
});

/**
 * Q3F-1 M-1: the page body reflows at 320 px with 200% text. The detail lists and the live row
 * counts take one column until their card has room, long monospace values wrap inside their own
 * cell, and table names wrap instead of being cut to an ellipsis (WCAG 2.2 1.4.4 and 1.4.10).
 */
async function measureDiagnosticsBody(page: Page): Promise<{
  readonly pageOverflow: number;
  readonly cellsPastEdge: readonly string[];
  readonly overlaps: readonly string[];
  readonly cutNames: readonly string[];
  readonly nameCount: number;
}> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const textRects = (el: Element): DOMRect[] => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    };
    const label = (el: Element): string => el.textContent.trim().slice(0, 40);
    const hit = (a: DOMRect, b: DOMRect): boolean =>
      a.left < b.right - 0.5 &&
      b.left < a.right - 0.5 &&
      a.top < b.bottom - 0.5 &&
      b.top < a.bottom - 0.5;

    const rowsTitle = [...document.querySelectorAll('main p')].find(
      (p) => p.textContent.trim() === 'Live row counts',
    );
    const rows = rowsTitle?.nextElementSibling ? [...rowsTitle.nextElementSibling.children] : [];
    const names = rows.map((row) => row.firstElementChild).filter((n): n is Element => n !== null);
    const groups: Element[][] = [
      ...[...document.querySelectorAll('main dl')].map((dl) => [
        ...dl.querySelectorAll(':scope > dt, :scope > dd, :scope > div > dt, :scope > div > dd'),
      ]),
      rows.flatMap((row) => [...row.children]),
    ];

    const cellsPastEdge: string[] = [];
    const overlaps: string[] = [];
    for (const cells of groups) {
      const rects = cells.map((cell) => ({ cell, rects: textRects(cell) }));
      for (const { cell, rects: own } of rects) {
        if (own.some((r) => r.right > vw + 0.5 || r.left < -0.5)) cellsPastEdge.push(label(cell));
      }
      for (let i = 0; i < rects.length; i += 1) {
        for (let j = i + 1; j < rects.length; j += 1) {
          const a = rects[i];
          const b = rects[j];
          if (a && b && a.rects.some((ra) => b.rects.some((rb) => hit(ra, rb))))
            overlaps.push(`${label(a.cell)} × ${label(b.cell)}`);
        }
      }
    }
    const cutNames = names
      .filter((n) => {
        const style = getComputedStyle(n);
        return n.scrollWidth > n.clientWidth + 0.5 || style.textOverflow === 'ellipsis';
      })
      .map(label);
    return {
      pageOverflow: Math.ceil(document.documentElement.scrollWidth - vw),
      cellsPastEdge,
      overlaps,
      cutNames,
      nameCount: names.length,
    };
  });
}

test.describe('diagnostics body reflow (Q3F-1 M-1)', () => {
  test('fits 320 px with 200% text: no sideways scroll, no overlapping text, no cut table names', async ({
    page,
  }) => {
    await seedRecords(page, {
      settings: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        },
      ],
    });
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/diagnostics');
    await expect(page.getByText('Live row counts')).toBeVisible({ timeout: 15_000 });
    await setTextSize(page, '200%');
    const m = await measureDiagnosticsBody(page);
    expect(m.nameCount, 'live row counts listed').toBeGreaterThan(3);
    expect.soft(m.pageOverflow, 'no horizontal scroll').toBeLessThanOrEqual(0);
    expect.soft(m.cellsPastEdge, 'no text past the screen edge').toEqual([]);
    expect.soft(m.overlaps, 'no overlapping text boxes').toEqual([]);
    expect.soft(m.cutNames, 'no cut or ellipsised table names').toEqual([]);
  });
});
