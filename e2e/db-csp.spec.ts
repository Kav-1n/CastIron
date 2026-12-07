import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { initialClock, stamp } from '@castiron/core/sync';
import type { Page } from '@playwright/test';
import { assertNoCspViolations, expect, test } from './support/test';

/**
 * The data layer's CSP guard (B4a deliverable 11). Every project, production build, real CSP: the app boots, opens
 * IndexedDB and, at idle, Zod-parses the stored settings row (B4c moved that check off the first render) and loads
 * the catalog (hash check plus B2's bundle schemas) in the page realm without a single `securitypolicyviolation` (the
 * shared fixture fails the test on any). Zod runs `jitless` (B1); this proves no schema falls back to `eval`.
 */

const DB_NAME = 'castiron';

interface DiagnosticLine {
  readonly code: string;
  readonly data: Readonly<Record<string, unknown>> | null;
}

/** The lines of one area in the diagnostics store, oldest first, read with the raw IndexedDB API (no test hooks ship). */
function diagnosticLines(page: Page, area: string): Promise<DiagnosticLine[]> {
  return page.evaluate(
    async ({ name, area }) => {
      const names = (await indexedDB.databases()).map((d) => d.name);
      if (!names.includes(name)) return [];
      return new Promise<DiagnosticLine[]>((resolve) => {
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
          const read = db
            .transaction('diagnostics', 'readonly')
            .objectStore('diagnostics')
            .getAll();
          read.onsuccess = () => {
            const rows = read.result as {
              area: string;
              code: string;
              data: DiagnosticLine['data'];
            }[];
            db.close();
            resolve(
              rows.filter((r) => r.area === area).map((r) => ({ code: r.code, data: r.data })),
            );
          };
          read.onerror = () => {
            db.close();
            resolve([]);
          };
        };
      });
    },
    { name: DB_NAME, area },
  );
}

function bootLines(page: Page): Promise<DiagnosticLine[]> {
  return diagnosticLines(page, 'boot');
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

/**
 * Waits for launch number `count` to be ready and for its idle settings check, which loads Zod and the table schemas
 * and parses the stored row, to report `settings`.
 */
async function expectSettingsChecked(
  page: Page,
  settings: 'none' | 'valid',
  count: number,
): Promise<void> {
  await expect
    .poll(
      async () => {
        const lines = await bootLines(page);
        const ready = lines.filter((line) => line.code === 'ready');
        const checked = lines.filter((line) => line.code === 'settings.checked');
        return ready.length >= count && checked.length >= count
          ? (checked.at(-1)?.data?.settings ?? null)
          : null;
      },
      {
        timeout: 15_000,
        message: `boot/ready and boot/settings.checked #${String(count)} with settings ${settings}`,
      },
    )
    .toBe(settings);
}

test.describe('data layer under CSP', () => {
  test('boots, opens IndexedDB and Zod-parses settings with no CSP violation', async ({ page }) => {
    // Two launches plus the idle catalog load: the waits below add up to about 80 s, so the default 30 s test budget
    // ran out in WebKit under parallel load before the 30 s catalog poll could finish (KNOWN_ISSUES K24).
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.name));

    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expectSettingsChecked(page, 'none', 1);

    // The idle catalog load fetched the bundles, checked their SHA-256 and validated them with Zod.
    await expect
      .poll(
        async () => {
          const lines = await diagnosticLines(page, 'catalog');
          const updated = lines.find((line) => line.code === 'updated');
          return updated === undefined
            ? lines.map((line) => line.code).join(',')
            : Number(updated.data?.validated);
        },
        { timeout: 30_000, message: 'catalog/updated with validated >= 1' },
      )
      .toBeGreaterThanOrEqual(1);

    // Second launch with a stored settings row: the idle settings check Zod-parses it in the page realm.
    await storeSettingsRow(page);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expectSettingsChecked(page, 'valid', 2);

    const lines = await bootLines(page);
    expect(lines.map((line) => line.code)).not.toContain('open.failed');
    expect(lines.map((line) => line.code)).not.toContain('settings.invalid');
    expect(lines.map((line) => line.code)).not.toContain('settings.failed');
    expect((await diagnosticLines(page, 'catalog')).map((line) => line.code)).not.toContain(
      'failed',
    );
    expect(pageErrors).toEqual([]);
    await assertNoCspViolations(page);
  });
});
