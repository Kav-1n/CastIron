import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { initialClock, stamp } from '@castiron/core/sync';
import type { Page } from '@playwright/test';
import { assertNoCspViolations, expect, test } from './support/test';

/**
 * The data layer's CSP guard (B4a deliverable 11). Every project, production build, real CSP: the app boots, opens
 * IndexedDB and Zod-parses the stored settings row in the page realm without a single `securitypolicyviolation`
 * (the shared fixture fails the test on any). Zod runs `jitless` (B1); this proves no schema falls back to `eval`.
 *
 * Phase 2 extends it: the wait will also cover the catalog load validating a bundle.
 */

const DB_NAME = 'castiron';

interface BootLine {
  readonly code: string;
  readonly data: Readonly<Record<string, unknown>> | null;
}

/** The `boot` lines in the diagnostics store, oldest first, read with the raw IndexedDB API (no test hooks ship). */
function bootLines(page: Page): Promise<BootLine[]> {
  return page.evaluate(async (name) => {
    const names = (await indexedDB.databases()).map((d) => d.name);
    if (!names.includes(name)) return [];
    return new Promise<BootLine[]>((resolve) => {
      const request = indexedDB.open(name);
      request.onerror = () => {
        resolve([]);
      };
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('diagnostics')) {
          db.close();
          resolve([]);
          return;
        }
        const read = db.transaction('diagnostics', 'readonly').objectStore('diagnostics').getAll();
        read.onsuccess = () => {
          const rows = read.result as { area: string; code: string; data: BootLine['data'] }[];
          db.close();
          resolve(
            rows.filter((r) => r.area === 'boot').map((r) => ({ code: r.code, data: r.data })),
          );
        };
        read.onerror = () => {
          db.close();
          resolve([]);
        };
      };
    });
  }, DB_NAME);
}

/** Stores a valid, stamped settings row (built with core in Node) with the raw IndexedDB API. */
async function storeSettingsRow(page: Page): Promise<void> {
  const nodeId = '0123456789abcdef';
  const { record } = stamp(
    'settings',
    null,
    {
      id: SINGLETON_IDS.settings,
      ...structuredClone(SETTINGS_DEFAULTS),
      units: { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' },
    },
    initialClock(nodeId),
    nodeId,
    Date.now(),
  );
  await page.evaluate(
    async ({ name, row }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onerror = () => {
          reject(new Error('open failed'));
        };
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('settings', 'readwrite');
          tx.objectStore('settings').put(row);
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            reject(new Error('write failed'));
          };
        };
      });
    },
    { name: DB_NAME, row: record },
  );
}

async function expectBootReady(
  page: Page,
  settings: 'none' | 'valid',
  count: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const ready = (await bootLines(page)).filter((line) => line.code === 'ready');
        return ready.length >= count ? (ready.at(-1)?.data?.settings ?? null) : null;
      },
      { timeout: 15_000, message: `boot/ready #${String(count)} with settings ${settings}` },
    )
    .toBe(settings);
}

test.describe('data layer under CSP', () => {
  test('boots, opens IndexedDB and Zod-parses settings with no CSP violation', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.name));

    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expectBootReady(page, 'none', 1);

    // Second launch with a stored settings row: boot Zod-parses it in the page realm.
    await storeSettingsRow(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expectBootReady(page, 'valid', 2);

    const lines = await bootLines(page);
    expect(lines.map((line) => line.code)).not.toContain('open.failed');
    expect(lines.map((line) => line.code)).not.toContain('settings.invalid');
    expect(pageErrors).toEqual([]);
    await assertNoCspViolations(page);
  });
});
