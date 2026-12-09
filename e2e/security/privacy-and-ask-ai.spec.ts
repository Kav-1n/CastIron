import type { Page } from '@playwright/test';
import { ASK_AI_PROMPT } from '@castiron/core/text';
import { installAskAiMocks, setAskAiMocks } from '../fixtures/nutrition/ask-ai/mocks';
import { jpegProblems } from '../fixtures/nutrition/ask-ai/jpeg';
import { buildMealPhoto, inspectImage, mealFile } from '../fixtures/nutrition/ask-ai/photo';
import { expectSafeNavStack, NAV_STACK_KEY, withoutNavStack } from '../fixtures/nav-stack';
import { localDay } from '../fixtures/nutrition/records';
import { toast } from '../fixtures/nutrition/toast';
import { seedRecords } from '../support/seed';
import { assertNoCspViolations, expect, test } from '../support/test';

test.use({ serviceWorkers: 'block' });

declare global {
  interface Window {
    q2AskAiXss?: boolean;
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

interface StorageState {
  readonly local: Record<string, string>;
  readonly session: Record<string, string>;
  readonly caches: Record<string, number>;
  readonly idbCounts: Record<string, number>;
  readonly hasAnyBinaryInIdb: boolean;
  readonly idbHasReplyCanary: boolean;
}

async function captureStorageState(page: Page, replyCanary: string): Promise<StorageState> {
  return page.evaluate(async (canary) => {
    const readWebStorage = (s: Storage): Record<string, string> => {
      const out: Record<string, string> = {};
      for (let i = 0; i < s.length; i += 1) {
        const k = s.key(i);
        if (k !== null) out[k] = s.getItem(k) ?? '';
      }
      return out;
    };

    const cachesMap: Record<string, number> = {};
    for (const name of await caches.keys()) {
      cachesMap[name] = (await (await caches.open(name)).keys()).length;
    }

    const hasBinary = (val: unknown, seen: Set<unknown>): boolean => {
      if (val instanceof Blob || val instanceof ArrayBuffer || ArrayBuffer.isView(val)) return true;
      if (typeof val !== 'object' || val === null || seen.has(val)) return false;
      seen.add(val);
      return Object.values(val).some((child) => hasBinary(child, seen));
    };

    const idbCounts: Record<string, number> = {};
    let hasAnyBinaryInIdb = false;
    let idbHasReplyCanary = false;

    for (const info of await indexedDB.databases()) {
      const dbName = info.name;
      if (!dbName) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onsuccess = () => {
          resolve(req.result);
        };
        req.onerror = () => {
          reject(new Error(`open ${dbName} failed`));
        };
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const req = db.transaction(store, 'readonly').objectStore(store).getAll();
          req.onsuccess = () => {
            resolve(req.result as unknown[]);
          };
          req.onerror = () => {
            reject(new Error(`getAll ${store} failed`));
          };
        });
        idbCounts[`${dbName}/${store}`] = rows.length;
        if (rows.some((r) => hasBinary(r, new Set()))) hasAnyBinaryInIdb = true;
        if (JSON.stringify(rows).includes(canary)) idbHasReplyCanary = true;
      }
      db.close();
    }

    return {
      local: readWebStorage(localStorage),
      session: readWebStorage(sessionStorage),
      caches: cachesMap,
      idbCounts,
      hasAnyBinaryInIdb,
      idbHasReplyCanary,
    };
  }, replyCanary);
}

test.describe('Third-party traffic absence and Ask your AI privacy (ADR-0008, ARCH §13)', () => {
  test('[SEC-1] [SEC-4] [SEC-6] makes zero third-party requests and zero unauthenticated /api/sync or unconsented OFF calls across all primary screens', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    const baseOrigin = new URL(testInfo.project.use.baseURL ?? 'http://localhost:4962').origin;

    await seedRecords(page, RETURNING_SETTINGS);

    const allRequests: string[] = [];
    context.on('request', (req) => {
      allRequests.push(req.url());
    });

    const today = localDay();
    const routes: readonly { readonly path: string; readonly heading: string | RegExp }[] = [
      { path: '/welcome', heading: 'Castiron' },
      { path: '/today', heading: /^Today/ },
      { path: `/food/${today}`, heading: /^Food diary/ },
      { path: '/food/library', heading: 'Food library' },
      { path: '/train', heading: 'Train' },
      { path: '/train/exercises', heading: 'Exercises' },
      { path: '/progress', heading: 'Progress' },
      { path: '/body', heading: 'Body' },
      { path: '/targets', heading: 'Targets' },
      { path: '/settings', heading: 'Settings' },
      { path: '/account', heading: /Account & Sync/i },
      { path: '/data', heading: /Export & Import/i },
      { path: '/about', heading: 'About Castiron' },
      { path: '/about/licenses', heading: /Data sources & licences/i },
      { path: '/diagnostics', heading: 'Diagnostics' },
    ];

    for (const { path, heading } of routes) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible({
        timeout: 30_000,
      });
      await page.waitForLoadState('networkidle');
    }

    // Open Add Food search tab and type a query without consenting to Open Food Facts -> zero OFF traffic!
    await page.goto(`/food/${today}/add?tab=search`);
    const search = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(search).toBeVisible({ timeout: 30_000 });
    await search.fill('oats');
    await expect(
      page.getByRole('button', { name: "Search Open Food Facts for 'oats'" }),
    ).toBeVisible({
      timeout: 20_000,
    });
    await page.waitForLoadState('networkidle');

    // Every single network request must be same-origin (`baseOrigin`), `blob:`, or `data:`.
    const crossOrigin = allRequests.filter(
      (url) => !url.startsWith(baseOrigin) && !url.startsWith('blob:') && !url.startsWith('data:'),
    );
    expect(crossOrigin).toEqual([]);

    // In local-only mode (no account), zero `/api/sync/*` or `/api/auth/*` requests are sent.
    const accountOrSyncCalls = allRequests.filter((url) => {
      if (!url.startsWith(baseOrigin)) return false;
      const p = new URL(url).pathname;
      return p.startsWith('/api/sync') || p.startsWith('/api/auth') || p.startsWith('/api/account');
    });
    expect(accountOrSyncCalls).toEqual([]);
  });

  test('[SEC-5] [SEC-10] [SEC-19] Ask your AI full run strips EXIF, makes zero cross-origin requests, renders pasted HTML/script as plain text, keeps CSP unchanged, and persists only diaryEntries and noticeSeen', async ({
    page,
    context,
  }, testInfo) => {
    test.setTimeout(180_000);
    const baseOrigin = new URL(testInfo.project.use.baseURL ?? 'http://localhost:4962').origin;
    const today = localDay();

    const isMobile = (page.viewportSize()?.width ?? 1440) < 768;
    await installAskAiMocks(context, {
      coarse: isMobile,
      canShare: isMobile,
    });

    await seedRecords(page, RETURNING_SETTINGS);

    // Wait for food catalog to load before snapshotting baseline storage so catalog writes don't muddy the diff.
    await page.goto(`/food/${today}/add`);
    const search = page.getByRole('searchbox', { name: 'Search foods' });
    await expect(search).toBeVisible({ timeout: 30_000 });
    await search.fill('olive oil');
    await expect(
      page.getByRole('list', { name: 'Search results' }).getByRole('button').first(),
    ).toBeVisible({ timeout: 60_000 });
    await page.waitForLoadState('networkidle');

    const replyCanary = 'RAW_PROSE_OUTSIDE_BLOCK_NEVER_PERSISTED_Q2';
    const before = await captureStorageState(page, replyCanary);
    const photo = await buildMealPhoto(page);

    const askAiRequests: string[] = [];
    context.on('request', (req) => {
      askAiRequests.push(req.url());
    });

    // Navigate to Ask your AI and verify CSP header is unchanged (no AI assistant origin added).
    const askRes = await page.goto(`/food/${today}/ask-ai`);
    const csp = askRes?.headers()['content-security-policy'] ?? '';
    expect(csp).toContain(
      "connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org",
    );
    expect(csp).not.toContain('chatgpt');
    expect(csp).not.toContain('claude');
    expect(csp).not.toContain('gemini');

    // Accept first-use privacy notice.
    const notice = page.getByRole('dialog', { name: 'Before you send a photo' });
    await expect(notice).toBeVisible({ timeout: 20_000 });
    await notice.getByRole('button', { name: 'Continue' }).click();
    await expect(notice).toBeHidden();

    // Step 1: Choose photo with EXIF/GPS and copy/share -> verify EXIF/GPS stripped!
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Choose photo' }).click();
    await (await chooserPromise).setFiles(mealFile(photo));
    await expect(
      page.getByText('Photo ready. Location data removed.').and(page.locator(':not([aria-live])')),
    ).toBeVisible({ timeout: 45_000 });

    if (isMobile) {
      await page.getByRole('button', { name: 'Copy prompt & share photo' }).click();
      await expect(
        page.getByText('Prompt copied.').and(page.locator(':not([aria-live])')),
      ).toBeVisible({ timeout: 20_000 });
      const shared = await inspectImage(page, 'share');
      expect(jpegProblems(shared.bytes).problems).toEqual([]);
    } else {
      await page.getByRole('button', { name: 'Copy prompt' }).click();
      await expect(
        page.getByText('Prompt copied.').and(page.locator(':not([aria-live])')),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Copy photo' }).click();
      await expect(
        page.getByText('Photo copied.').and(page.locator(':not([aria-live])')),
      ).toBeVisible({ timeout: 20_000 });
      const copied = await inspectImage(page, 'write');
      for (const marker of ['Exif', 'CASTIRON-FIXTURE-MAKE', 'CASTIRON-FIXTURE-GPS']) {
        expect(copied.bytes.includes(Buffer.from(marker, 'latin1'))).toBe(false);
      }
    }

    // Step 2: Paste AI answer containing HTML/XSS markup + prose canary + valid food lines.
    const pastedMarkupAnswer = [
      `${replyCanary} <script>window.q2AskAiXss=true</script>`,
      '',
      '```text',
      'Olive oil – 14 g',
      '<img src="/q2-askai-canary" onerror="window.q2AskAiXss=true"> – 50 g',
      'Steamed <script>window.q2AskAiXss=true</script> carrots',
      '```',
    ].join('\n');

    await setAskAiMocks(page, { clipboardText: pastedMarkupAnswer });
    await page.getByRole('button', { name: 'Paste', exact: true }).click();

    const rows = page.getByTestId('multi-add-line');
    await expect(rows).toHaveCount(2, { timeout: 30_000 });
    await expect(rows.nth(1).getByRole('textbox')).toHaveValue(/<img src="\/q2-askai-canary"/);

    // Skipped line containing <script> also renders as literal plain text when expanded!
    await page.getByRole('button', { name: 'Show skipped lines' }).click();
    await expect(page.getByRole('list', { name: 'Skipped lines' })).toContainText(
      'Steamed <script>window.q2AskAiXss=true</script> carrots',
    );

    expect(await page.evaluate(() => window.q2AskAiXss)).toBeUndefined();

    // Re-paste with two cleanly matched foods + markup in skipped line & prose so `Add all (2)` saves and navigates to diary!
    const cleanSaveAnswer = [
      `${replyCanary} <script>window.q2AskAiXss=true</script>`,
      '```text',
      'Cooked white rice – 180 g',
      'Olive oil – 14 g',
      '<img src="/q2-askai-canary" onerror="window.q2AskAiXss=true"> (no weight)',
      '```',
    ].join('\n');
    await page.getByRole('textbox', { name: "Your AI's answer" }).fill(cleanSaveAnswer);
    await page.getByRole('button', { name: 'Find foods' }).click();
    await expect(rows).toHaveCount(2, { timeout: 30_000 });

    await page.getByRole('button', { name: 'Add all (2)' }).click();
    await expect(toast(page, /^Added 2 foods to /)).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    await page.waitForLoadState('networkidle');

    // Verify zero cross-origin requests and zero XSS canary requests!
    const crossOrigin = askAiRequests.filter(
      (url) => !url.startsWith(baseOrigin) && !url.startsWith('blob:') && !url.startsWith('data:'),
    );
    expect(crossOrigin).toEqual([]);
    expect(askAiRequests.filter((url) => url.includes('q2-askai-canary'))).toEqual([]);
    expect(await page.evaluate(() => window.q2AskAiXss)).toBeUndefined();
    await assertNoCspViolations(page);

    // Verify storage footprint: only castiron.askAi.noticeSeen in localStorage, 0 Cache Storage entries,
    // 0 binary Blobs/ArrayBuffers in IndexedDB, 0 raw AI prose persisted, and diaryEntries gained +2!
    const after = await captureStorageState(page, replyCanary);
    const addedLocalKeys = Object.keys(after.local).filter((k) => !(k in before.local));
    expect(addedLocalKeys).toEqual(['castiron.askAi.noticeSeen']);
    // sessionStorage: the one key allowed to change is the tab's navigation stack (NAV-B P3, `app/navStack.ts`),
    // which the visit and Add all's move to the diary rewrite by design. It may hold only the v1 shape with in-app
    // paths, and nothing of the meal: not the reply canary, the pasted markup, the prompt or a data:/blob: URL.
    const navStackAfter = after.session[NAV_STACK_KEY];
    expect(withoutNavStack(after.session)).toEqual(withoutNavStack(before.session));
    expectSafeNavStack(navStackAfter, [
      replyCanary,
      '<script',
      'q2-askai-canary',
      'onerror',
      'q2AskAiXss',
      'Cooked white rice',
      'Olive oil',
      'Location data removed',
      ASK_AI_PROMPT.split('\n')[0] ?? ASK_AI_PROMPT,
    ]);
    expect(after.caches).toEqual(before.caches);
    expect(after.hasAnyBinaryInIdb).toBe(false);
    expect(after.idbHasReplyCanary).toBe(false);
    expect(
      (after.idbCounts['castiron/diaryEntries'] ?? 0) -
        (before.idbCounts['castiron/diaryEntries'] ?? 0),
    ).toBe(2);
    expect(after.idbCounts['castiron/photos'] ?? 0).toBe(0);
  });
});
