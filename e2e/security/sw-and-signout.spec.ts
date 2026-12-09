import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { readNavStack } from '../fixtures/nav-stack';
import { customFoodRecord } from '../nutrition-library-records';
import { clientIpHeaders } from '../support/client-ip';
import { seedRecords } from '../support/seed';
import { expect, test } from '../support/test';

const DIST = join(process.cwd(), 'apps', 'web', 'dist');

interface DataManifest {
  readonly upc: { readonly release: string; readonly baseUrl: string };
}

function readManifest(): DataManifest {
  return JSON.parse(readFileSync(join(DIST, 'data', 'manifest.json'), 'utf8')) as DataManifest;
}

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

async function confirmRecoveryKit(page: Page): Promise<string> {
  await expect(page.getByText('Save your recovery kit')).toBeVisible({ timeout: 60_000 });
  const groups = (
    await page.getByTestId('recovery-kit-groups').locator('span.font-bold').allTextContents()
  ).map((g) => g.trim());
  const promptText =
    (await page.getByText(/Enter group \d and group \d from your recovery key/).textContent()) ??
    '';
  const match = /Enter group (\d) and group (\d)/.exec(promptText);
  if (!match) throw new Error(`Missing group prompt: ${promptText}`);
  await page.getByLabel(`Group ${match[1] ?? '1'}`).fill(groups[Number(match[1]) - 1] ?? '');
  await page.getByLabel(`Group ${match[2] ?? '2'}`).fill(groups[Number(match[2]) - 1] ?? '');
  await page.getByRole('button', { name: 'Confirm recovery kit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/of 50 MB used/i)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('main').getByText('Synced just now')).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByRole('main').getByText(/^Device: /)).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForLoadState('networkidle');
  return groups.join('-');
}

test.describe('Service worker isolation, sign-out wipe, and diagnostics privacy', () => {
  test('[SEC-2] [SEC-9] [SEC-31] built sw.js never opens castiron IndexedDB, gates skipWaiting() on SKIP_WAITING, and Cache Storage holds zero /api/ or cross-origin responses after a full session', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));

    // 1. Built dist/sw.js static verification: zero references to `castiron` DB, and `skipWaiting()` called only inside SKIP_WAITING message check.
    const swText = readFileSync(join(DIST, 'sw.js'), 'utf8');
    expect(swText.toLowerCase()).not.toContain('castiron');
    const skipMatches = [...swText.matchAll(/.{0,90}skipWaiting.{0,30}/g)].map((m) => m[0]);
    expect(skipMatches).toHaveLength(1);
    expect(skipMatches[0]).toContain('SKIP_WAITING');

    // 2. Runtime verification with active Service Worker controlling the page.
    const { baseUrl } = readManifest().upc;
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await page.waitForLoadState('networkidle');

    // Drive an authenticated session (/api/auth/register, /api/sync/*, /api/account/*) + UPC shard fetch while SW controls the page.
    const username = `swsec${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`;
    await page.goto('/account/signup');
    await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Passphrase', { exact: true }).fill('velvet lantern copper marrow');
    await page.getByLabel('Device name', { exact: true }).fill('SW Isolation Device');
    await page.getByRole('button', { name: 'Create account & upload local data' }).click();
    await confirmRecoveryKit(page);

    await page.evaluate(async (shardUrl) => {
      const r = await fetch(shardUrl);
      await r.json();
    }, `${baseUrl}000.json`);

    // Inspect every Cache Storage bucket and every cached Request URL.
    const cachedUrls = await page.evaluate(async () => {
      const origin = window.location.origin;
      const names = await caches.keys();
      const all: { cache: string; url: string; sameOrigin: boolean }[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          all.push({
            cache: name,
            url: req.url,
            sameOrigin: req.url.startsWith(origin),
          });
        }
      }
      return all;
    });

    expect(cachedUrls.length).toBeGreaterThan(0);
    expect(cachedUrls.filter((e) => !e.sameOrigin)).toEqual([]);
    expect(cachedUrls.filter((e) => new URL(e.url).pathname.startsWith('/api/'))).toEqual([]);
  });

  test.describe('sign-out remove data and diagnostics sync-error privacy', () => {
    test.use({ serviceWorkers: 'block' });

    test('[SEC-15] sign out with "Remove all data from this device" leaves no database, key, outbox, or user value in localStorage', async ({
      page,
      context,
    }, testInfo) => {
      test.setTimeout(180_000);
      await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(1));

      await seedRecords(page, {
        ...RETURNING_SETTINGS,
        waterLogs: [
          {
            id: '00000000-0000-4000-8000-000000000815',
            day: '2026-12-06',
            loggedAt: Date.parse('2026-12-06T10:00:00Z'),
            amount: { value: 600, unit: 'ml' },
          },
        ],
      });

      const username = `wipe${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`;
      await page.goto('/account/signup');
      await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
        timeout: 30_000,
      });
      await page.getByLabel('Username', { exact: true }).fill(username);
      await page.getByLabel('Passphrase', { exact: true }).fill('velvet lantern copper marrow');
      await page.getByLabel('Device name', { exact: true }).fill('Shared Computer');
      await page.getByRole('button', { name: 'Create account & upload local data' }).click();
      await confirmRecoveryKit(page);

      // Populate registered device localStorage keys and a `upc-*` + precache Cache Storage bucket to verify removal.
      await page.evaluate(async () => {
        localStorage.setItem('castiron.askAi.noticeSeen', '1');
        localStorage.setItem('castiron.lowIntake.snoozedUntil', '2026-12-20');
        await caches.open('upc-2026-10-29');
        await caches.open('workbox-precache-v2-keep');
      });

      await page
        .getByRole('main')
        .getByRole('link', { name: /^Sign out/i })
        .click();
      await expect(page.getByRole('heading', { level: 1, name: /Sign Out/i })).toBeVisible({
        timeout: 20_000,
      });
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: /Remove all data from this device/i }) })
        .click();
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();

      // The tab's navigation stack remembers the pages before this one (titles can name workouts, routines, foods).
      const stackBefore = await readNavStack(page);
      expect(stackBefore?.length ?? 0).toBeGreaterThanOrEqual(2);
      expect(stackBefore?.at(-1)?.pathname).toBe('/account/signout');

      const confirmDialog = page.getByRole('alertdialog');
      await expect(confirmDialog).toBeVisible();
      await confirmDialog.getByRole('button', { name: /Sign out & remove data/i }).click();

      await expect(page.getByText('Local only — your data stays on this device.')).toBeVisible({
        timeout: 30_000,
      });

      // Wait >350ms past diagnostics.ts FLUSH_DELAY_MS (250ms) to confirm closed sink never recreates castiron DB.
      await page.waitForTimeout(400);

      const postSignOutState = await page.evaluate(async () => {
        const dbs = (await indexedDB.databases()).map((d) => d.name ?? '');
        const ls: Record<string, string> = {};
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i);
          if (k !== null) ls[k] = localStorage.getItem(k) ?? '';
        }
        const cacheNames = await caches.keys();
        return { dbs, ls, cacheNames };
      });

      expect(postSignOutState.dbs).not.toContain('castiron');
      expect(postSignOutState.ls).toEqual({});
      expect(postSignOutState.cacheNames.filter((n) => n.startsWith('upc-'))).toEqual([]);
      expect(postSignOutState.cacheNames).toContain('workbox-precache-v2-keep');
      // Removing the data forgot every earlier page: only this flow's page and the /account it opened remain.
      expect((await readNavStack(page))?.map((entry) => entry.pathname)).toEqual([
        '/account/signout',
        '/account',
      ]);
    });

    test.describe('with deliberate 500 sync error', () => {
      // Allow browser's own network console error when stubbed /api/sync/pull returns HTTP 500.
      test.use({
        allowedConsoleErrors: [/Failed to load resource:.*500/],
      });

      test('[SEC-18] [SEC-35] excludes username, passphrase, recovery key, cookie, record content, and food name from Copy report and diagnostics ring after a sync error', async ({
        page,
        context,
      }, testInfo) => {
        test.setTimeout(180_000);
        await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(2));

        const canaryUser = `diag${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`;
        const canaryPass = 'canary-passphrase-diag-e2e-secret';
        const canaryFood = 'CanaryQuinoaSecretSalad';
        const canaryNote = 'CanaryBodySecretNote7744';

        await seedRecords(page, {
          ...RETURNING_SETTINGS,
          customFoods: [customFoodRecord({ name: canaryFood })],
          bodyMetrics: [
            {
              id: '00000000-0000-4000-8000-000000000935',
              kind: 'weight',
              day: '2026-12-06',
              loggedAt: Date.parse('2026-12-06T08:00:00Z'),
              measure: { value: 79.3, unit: 'kg' },
              note: canaryNote,
              excludeFromTrend: false,
            },
          ],
        });

        await page.goto('/account/signup');
        await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
          timeout: 30_000,
        });
        await page.getByLabel('Username', { exact: true }).fill(canaryUser);
        await page.getByLabel('Passphrase', { exact: true }).fill(canaryPass);
        await page.getByLabel('Device name', { exact: true }).fill('CanaryDiagDevice');
        await page.getByRole('button', { name: 'Create account & upload local data' }).click();
        const canaryKit = await confirmRecoveryKit(page);
        const canaryKitCompact = canaryKit.replaceAll('-', '');

        const cookies = await context.cookies();
        const sessionCookieValue =
          cookies.find((c) => c.name === 'sid' || c.name === '__Host-sid')?.value ?? '';
        expect(sessionCookieValue.length).toBeGreaterThan(20);

        // Force a 500 server_error on /api/sync/pull when pressing Sync now on /diagnostics.
        await page.route('**/api/sync/pull*', async (route) => {
          await route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
              error: { code: 'server_error', message: 'Something went wrong' },
            }),
          });
        });

        await page.goto('/diagnostics');
        await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible({
          timeout: 20_000,
        });
        await page.getByRole('button', { name: 'Sync now' }).click();
        await page.waitForTimeout(500);

        await page.evaluate(() => {
          (window as unknown as { __q2Report?: string }).__q2Report = '';
          navigator.clipboard.writeText = (text: string) => {
            (window as unknown as { __q2Report?: string }).__q2Report = text;
            return Promise.resolve();
          };
        });
        await page.getByRole('button', { name: 'Copy report' }).click();
        await expect(page.getByText('Report copied to clipboard.')).toBeVisible();

        const { reportText, ringText } = await page.evaluate(async () => {
          const report = (window as unknown as { __q2Report?: string }).__q2Report ?? '';
          const rows = await new Promise<unknown[]>((resolve, reject) => {
            const req = indexedDB.open('castiron');
            req.onerror = () => {
              reject(new Error(String(req.error)));
            };
            req.onsuccess = () => {
              const db = req.result;
              const getAll = db
                .transaction('diagnostics', 'readonly')
                .objectStore('diagnostics')
                .getAll();
              getAll.onsuccess = () => {
                db.close();
                resolve(getAll.result as unknown[]);
              };
              getAll.onerror = () => {
                db.close();
                reject(new Error(String(getAll.error)));
              };
            };
          });
          return { reportText: report, ringText: JSON.stringify(rows) };
        });

        // Verify the sync error was actually recorded in diagnostics!
        expect(ringText).toContain('engine.httpError');

        for (const secret of [
          canaryUser,
          canaryPass,
          canaryKit,
          canaryKitCompact,
          sessionCookieValue,
          canaryFood,
          canaryNote,
          'CanaryDiagDevice',
        ]) {
          expect(reportText).not.toContain(secret);
          expect(ringText).not.toContain(secret);
        }
      });
    });

    test('[SEC-35] /diagnostics screen and Copy report show only 4 hex digits of nodeId', async ({
      page,
    }) => {
      await page.goto('/diagnostics');
      await expect(page.getByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible({
        timeout: 20_000,
      });

      const fullNodeId = await page.evaluate(
        () =>
          new Promise<string>((resolve, reject) => {
            const req = indexedDB.open('castiron');
            req.onerror = () => {
              reject(new Error(String(req.error)));
            };
            req.onsuccess = () => {
              const db = req.result;
              const g = db.transaction('meta', 'readonly').objectStore('meta').get('nodeId');
              g.onsuccess = () => {
                db.close();
                resolve((g.result as { value?: string } | undefined)?.value ?? '');
              };
            };
          }),
      );
      expect(fullNodeId).toMatch(/^[0-9a-f]{16}$/);
      const prefix = fullNodeId.slice(0, 4);

      await expect(page.getByText(new RegExp(`-${prefix}\\b`))).toBeVisible({ timeout: 20_000 });
      const bodyText = await page.locator('body').innerText();
      expect(bodyText).toContain(prefix);
      expect(bodyText).not.toContain(fullNodeId);

      await page.evaluate(() => {
        (window as unknown as { __q2ClockReport?: string }).__q2ClockReport = '';
        navigator.clipboard.writeText = (text: string) => {
          (window as unknown as { __q2ClockReport?: string }).__q2ClockReport = text;
          return Promise.resolve();
        };
      });
      await page.getByRole('button', { name: 'Copy report' }).click();
      await expect(page.getByText('Report copied to clipboard.')).toBeVisible();

      const reportText = await page.evaluate(
        () => (window as unknown as { __q2ClockReport?: string }).__q2ClockReport ?? '',
      );
      expect(reportText.length).toBeGreaterThan(50);
      expect(reportText).not.toContain(fullNodeId);
      const parsed = JSON.parse(reportText) as { sync: { nodeIdPrefix: string; clock: string } };
      expect(parsed.sync.nodeIdPrefix).toBe(prefix);
      expect(parsed.sync.clock.endsWith(`-${prefix}`)).toBe(true);
    });
  });
});
