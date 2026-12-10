import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { initialClock, stamp } from '@castiron/core/sync';
import { localDay } from '../fixtures/nutrition/records';
import {
  customFoodRecord,
  plainFood,
  recipeRecord,
  snapshotItem,
} from '../nutrition-library-records';
import { clientIpHeaders } from '../support/client-ip';
import { waitForLocalFoodSearch } from '../support/food-search';
import { seedRecords } from '../support/seed';
import { assertNoCspViolations, expect, test } from '../support/test';

test.use({ serviceWorkers: 'block' });

declare global {
  interface Window {
    __q2XssExecuted?: boolean;
  }
}

const RETURNING_SETTINGS = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

async function expectNoHorizontalOverflowAt390(page: Page, contextLabel: string): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${contextLabel}: scrollWidth (${String(metrics.scrollWidth)}) > clientWidth (${String(metrics.clientWidth)})`,
  ).toBeLessThanOrEqual(metrics.clientWidth);
}

async function confirmRecoveryKit(page: Page): Promise<void> {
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
}

test.describe('stored, imported, and remote text XSS & 390px layout safety', () => {
  test('[SEC-10] renders HTML/script/javascript:/RTL/10,000-char strings as plain text across custom foods, recipes, notes, sessions, imports, and OFF search without requests, violations, or 390px overflow', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(0));
    await page.setViewportSize({ width: 390, height: 844 });

    const canaryRequests: string[] = [];
    context.on('request', (req) => {
      if (req.url().includes('__q2_xss_canary')) {
        canaryRequests.push(req.url());
      }
    });

    const today = localDay();
    const imgPayload = '<img src="/__q2_xss_canary_img" onerror="window.__q2XssExecuted=true">';
    const scriptPayload = '<script>window.__q2XssExecuted=true</script>';
    const jsLinkPayload = 'javascript:window.__q2XssExecuted=true';
    const rtlPayload = '\u202Edanger\u202C';
    const tenKString = 'W'.repeat(10_000);

    // Stub Open Food Facts search with hostile markup, RTL overrides, and a 10,000-char brand/name probe.
    await context.route(/^https:\/\/[^/]*openfoodfacts\.org\//, async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'search.openfoodfacts.org' && url.pathname === '/search') {
        await route.fulfill({
          status: 200,
          headers: { 'access-control-allow-origin': '*' },
          contentType: 'application/json',
          body: JSON.stringify({
            hits: [
              {
                code: '5010477348630',
                product_name: `ZorblatOff ${imgPayload} ${scriptPayload} ${rtlPayload}`,
                brands: [`xx:${jsLinkPayload} ${tenKString.slice(0, 180)}`],
                nutrition_data_per: '100g',
                nutriments: {
                  'energy-kcal_100g': 400,
                  proteins_100g: 10,
                  carbohydrates_100g: 50,
                  fat_100g: 12,
                },
                _score: 15,
              },
              {
                code: '4260031871036',
                product_name: `ZorblatOffLong ${tenKString}`,
                brands: ['xx:LongBrand'],
                nutrition_data_per: '100g',
                nutriments: {
                  'energy-kcal_100g': 200,
                  proteins_100g: 5,
                  carbohydrates_100g: 30,
                  fat_100g: 5,
                },
                _score: 12,
              },
            ],
            count: 2,
            page: 1,
            page_size: 20,
            page_count: 1,
            is_count_exact: true,
            took: 2,
            timed_out: false,
          }),
        });
        return;
      }
      await route.abort('failed');
    });

    const hostileCustomName = `ZorblatCustom ${imgPayload} ${rtlPayload}`;
    const hostileRecipeName = `ZorblatRecipe ${scriptPayload} ${jsLinkPayload}`;
    const hostileNote = `Note ${imgPayload} ${scriptPayload} ${jsLinkPayload} ${rtlPayload} ${'N'.repeat(400)}`;

    await seedRecords(page, {
      ...RETURNING_SETTINGS,
      customFoods: [
        customFoodRecord({
          name: hostileCustomName.slice(0, 200),
          brand: jsLinkPayload,
        }),
      ],
      recipes: [
        recipeRecord({
          name: hostileRecipeName.slice(0, 200),
          ingredients: [snapshotItem(plainFood('Oats'), 100)],
        }),
      ],
      bodyMetrics: [
        {
          id: randomUUID(),
          kind: 'weight',
          day: today,
          loggedAt: Date.now(),
          measure: { value: 80, unit: 'kg' },
          note: hostileNote.slice(0, 500),
          excludeFromTrend: false,
        },
      ],
    });

    // 1. Search custom food, recipe, and stubbed Open Food Facts product on /food/$day/add at 390px, plus 10,000-char input paste!
    await page.goto(`/food/${today}/add?tab=search`);
    const searchBox = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(searchBox).toBeVisible({ timeout: 30_000 });

    // Paste 10,000-character string into search box: must not cause horizontal scroll or crash.
    await searchBox.fill(tenKString);
    await expectNoHorizontalOverflowAt390(page, 'Add Food 10,000-char search');

    // Search Zorblat to display custom food + recipe + Open Food Facts hostile results together!
    await searchBox.fill('Zorblat');
    await waitForLocalFoodSearch(page);
    const localResults = page.getByRole('list', { name: 'Search results' });
    await expect(localResults).toBeVisible({ timeout: 30_000 });
    await expect(localResults).toContainText('<img src="/__q2_xss_canary_img"');
    await expect(localResults).toContainText('<script>window.__q2XssExecuted=true</script>');
    await expect(localResults).toContainText('javascript:window.__q2XssExecuted=true');

    const offBtn = page.getByRole('button', { name: "Search Open Food Facts for 'Zorblat'" });
    await expect(offBtn).toBeVisible({ timeout: 20_000 });
    await offBtn.click();
    const consent = page.getByRole('dialog', { name: 'Look up on Open Food Facts?' });
    await expect(consent).toBeVisible();
    await consent.getByRole('button', { name: 'Look up once' }).click();

    const offList = page.getByRole('list', { name: 'Open Food Facts results' });
    await expect(offList).toBeVisible({ timeout: 20_000 });
    await expect(offList).toContainText('<img src="/__q2_xss_canary_img"');
    await expect(offList).toContainText('<script>window.__q2XssExecuted=true</script>');
    await expectNoHorizontalOverflowAt390(page, 'Add Food with local + OFF XSS/10k results');

    // 2. Check /body note XSS plain-text rendering (markup rendered literally, zero DOM execution).
    await page.goto('/body');
    await expect(page.getByText(/<img src="\/__q2_xss_canary_img"/)).toBeVisible({
      timeout: 20_000,
    });

    // 3. Import a Castiron JSON backup containing hostile markup on /data and verify plain-text rendering & 390px layout.
    const importedMetric = stamp(
      'bodyMetrics',
      null,
      {
        id: randomUUID(),
        kind: 'weight',
        day: today,
        loggedAt: Date.now() + 5000,
        measure: { value: 81.2, unit: 'kg' },
        note: `Imported ${imgPayload} ${jsLinkPayload} ${rtlPayload}`,
        excludeFromTrend: false,
      },
      initialClock('dddddddddddddddd'),
      'dddddddddddddddd',
      Date.now() + 5000,
    ).record;

    const exportJson = JSON.stringify({
      format: 'castiron-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      app: { version: '0.1.0' },
      tables: { bodyMetrics: [importedMetric] },
    });

    await page.goto('/data');
    await expect(page.getByRole('heading', { level: 1, name: /Export & Import/i })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByLabel('Choose Castiron JSON backup file').setInputFiles({
      name: 'hostile-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(exportJson, 'utf8'),
    });
    await expect(page.getByText(/Found /i)).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Merge into my data' }).click();
    await expect(page.getByText(/Imported 1 record/i)).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalOverflowAt390(page, '/data after hostile JSON import');

    await page.goto('/body');
    await expect(page.getByText(/Imported <img src="\/__q2_xss_canary_img"/)).toBeVisible({
      timeout: 20_000,
    });

    // 4. Session device name with HTML/script/RTL markup on /account/sessions at 390px!
    const deviceLabel = `Dev ${imgPayload.slice(0, 45)} ${scriptPayload} ${rtlPayload}`.slice(
      0,
      95,
    );
    const username = `xss${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`;
    await page.goto('/account/signup');
    await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Passphrase', { exact: true }).fill('velvet lantern copper marrow');
    await page.getByLabel('Device name', { exact: true }).fill(deviceLabel);
    await page.getByRole('button', { name: 'Create account & upload local data' }).click();
    await confirmRecoveryKit(page);

    await page.goto('/account/sessions');
    await expect(page.getByRole('heading', { level: 1, name: /Active Sessions/i })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(deviceLabel)).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState('networkidle');

    // Final invariants: zero attacker network requests, zero script executions, zero CSP violations!
    expect(canaryRequests).toEqual([]);
    expect(await page.evaluate(() => window.__q2XssExecuted)).toBeUndefined();
    await assertNoCspViolations(page);
  });

  test('[SEC-10] unbroken long text in /body weigh-in history and /account/sessions device name wraps without horizontal scroll at 390px, 320px, and 200% text', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    await context.setExtraHTTPHeaders(clientIpHeaders(testInfo)(1));

    const longNote = 'N'.repeat(400);
    const longDeviceName = 'D'.repeat(100);
    const today = localDay();

    await seedRecords(page, {
      ...RETURNING_SETTINGS,
      bodyMetrics: [
        {
          id: randomUUID(),
          kind: 'weight',
          day: today,
          loggedAt: Date.now(),
          measure: { value: 80, unit: 'kg' },
          note: longNote,
          excludeFromTrend: false,
        },
      ],
    });

    // 1. /body with a 400-character unbroken weigh-in note at 390px, 320px, 720px (200% zoom), and 200% root text.
    const weighInsRegion = page.getByRole('region', { name: 'Recent weigh-ins' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/body');
    const noteEl = page.getByText(longNote);
    await expect(noteEl).toBeVisible({ timeout: 20_000 });
    await expectNoHorizontalOverflowAt390(page, '/body unbroken 400-char note at 390px');
    expect((await noteEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(390);

    await page.setViewportSize({ width: 320, height: 568 });
    await expectNoHorizontalOverflowAt390(page, '/body unbroken 400-char note at 320px');
    expect((await noteEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(320);

    await page.setViewportSize({ width: 720, height: 450 });
    await expectNoHorizontalOverflowAt390(
      page,
      '/body unbroken 400-char note at 720px (200% zoom)',
    );

    // At 200% root font-size on 390px and 320px, check Recent weigh-ins card and wrapped note directly
    // (BodyPage's sticky header is rewritten separately in UI-refresh A).
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    for (const vw of [390, 320]) {
      await page.setViewportSize({ width: vw, height: 844 });
      const regionBox = await weighInsRegion.boundingBox();
      const noteBox = await noteEl.boundingBox();
      expect(regionBox, `Recent weigh-ins box at ${String(vw)}px 200% text`).not.toBeNull();
      expect(noteBox, `note box at ${String(vw)}px 200% text`).not.toBeNull();
      expect((regionBox?.x ?? 0) + (regionBox?.width ?? 9999)).toBeLessThanOrEqual(vw + 1);
      expect(noteBox?.width ?? 9999).toBeLessThanOrEqual(vw);
      expect(noteBox?.height ?? 0).toBeGreaterThan(60);
    }
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '';
    });

    // 2. /account/sessions with a 100-character unbroken device name (protocol max) at 390px, 320px, and 200% text.
    await page.setViewportSize({ width: 390, height: 844 });
    const username = `wrap${Math.random().toString(16).slice(2, 10).padEnd(8, '0')}`;
    await page.goto('/account/signup');
    await expect(page.getByRole('heading', { level: 1, name: 'Create Account' })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel('Username', { exact: true }).fill(username);
    await page.getByLabel('Passphrase', { exact: true }).fill('velvet lantern copper marrow');
    await page.getByLabel('Device name', { exact: true }).fill(longDeviceName);
    await page.getByRole('button', { name: 'Create account & upload local data' }).click();
    await confirmRecoveryKit(page);

    await page.goto('/account/sessions');
    await expect(page.getByRole('heading', { level: 1, name: /Active Sessions/i })).toBeVisible({
      timeout: 20_000,
    });
    const deviceEl = page.getByText(longDeviceName);
    await expect(deviceEl).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState('networkidle');

    await expectNoHorizontalOverflowAt390(page, '/account/sessions 100-char deviceName at 390px');
    expect((await deviceEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(390);

    await page.setViewportSize({ width: 320, height: 844 });
    await expectNoHorizontalOverflowAt390(page, '/account/sessions 100-char deviceName at 320px');
    expect((await deviceEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(320);

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflowAt390(
      page,
      '/account/sessions 100-char deviceName at 390px 200% text',
    );
    expect((await deviceEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 320, height: 844 });
    await expectNoHorizontalOverflowAt390(
      page,
      '/account/sessions 100-char deviceName at 320px 200% text',
    );
    expect((await deviceEl.boundingBox())?.width ?? 9999).toBeLessThanOrEqual(320);
  });
});
