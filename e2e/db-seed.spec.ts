import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * B4a amendment: the E2E seeding helper (`e2e/support/seed.ts`) in every project. Records are seeded through the
 * import path in a fresh context, before the first app navigation; the app then boots on top of them and they are
 * still there, stamped by the seed node, with no outbox rows (no sync identity).
 */

// page.route can't see requests a service worker makes, so keep the worker out of these pages.
test.use({ serviceWorkers: 'block' });

const WATER_IDS = ['0b5c3b9e-9d0a-4c47-8f0e-2b1d6f3a7c11', '1c6d4caf-ae1b-4d58-9f1f-3c2e7a4b8d22'];
const BODY_ID = '5e2a1f04-3c6b-4d8e-9a71-0f4b2c8d6e33';
const SEED_NODE_ID = 'e2e5eed000000001';

interface StoredRow {
  readonly id: string;
  readonly hlc: string;
  readonly deleted: boolean;
}

/** Every row of a store of the app's database, read with raw IndexedDB (no app code involved). */
async function readStore(page: Page, store: string): Promise<StoredRow[]> {
  return page.evaluate(
    (name) =>
      new Promise<StoredRow[]>((resolve, reject) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          reject(new Error(open.error?.message ?? 'open failed'));
        };
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction(name, 'readonly').objectStore(name).getAll();
          request.onerror = () => {
            db.close();
            reject(new Error(request.error?.message ?? 'getAll failed'));
          };
          request.onsuccess = () => {
            db.close();
            resolve(request.result as StoredRow[]);
          };
        };
      }),
    store,
  );
}

test.describe('E2E seeding helper', () => {
  test('seeded records survive the first app boot', async ({ page }) => {
    // The helper bundles its browser entry with Vite once per worker.
    test.setTimeout(60_000);
    const report = await seedRecords(page, {
      waterLogs: WATER_IDS.map((id, i) => ({
        id,
        day: '2026-12-06',
        loggedAt: Date.parse('2026-12-06T12:00:00Z') + i * 60_000,
        amount: { value: 250 * (i + 1), unit: 'ml' },
      })),
      bodyMetrics: [
        {
          id: BODY_ID,
          kind: 'weight',
          day: '2026-12-06',
          loggedAt: Date.parse('2026-12-06T07:00:00Z'),
          measure: { value: 80.4, unit: 'kg' },
          note: '',
          excludeFromTrend: false,
        },
      ],
    });
    expect(report).toMatchObject({ ok: true, imported: 3, failedTotal: 0 });

    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
      timeout: 15_000,
    });

    const water = await readStore(page, 'waterLogs');
    expect(water.map((row) => row.id).sort()).toEqual([...WATER_IDS].sort());
    const metrics = await readStore(page, 'bodyMetrics');
    expect(metrics.map((row) => row.id)).toEqual([BODY_ID]);
    for (const row of [...water, ...metrics]) {
      expect(row.deleted).toBe(false);
      expect(row.hlc.endsWith(SEED_NODE_ID)).toBe(true);
    }
    expect(await readStore(page, 'outbox')).toEqual([]);
  });

  test('a rejected record makes the helper throw and nothing is written', async ({ page }) => {
    test.setTimeout(60_000);
    await expect(
      seedRecords(page, {
        waterLogs: [
          {
            id: WATER_IDS[0],
            day: '2026-12-06',
            loggedAt: Date.parse('2026-12-06T12:00:00Z'),
            amount: { value: -1, unit: 'ml' },
          },
        ],
      }),
    ).rejects.toThrow(/seed: 1 record\(s\) rejected\nwaterLogs\[0\] 0b5c3b9e/);
    expect(await readStore(page, 'waterLogs')).toEqual([]);
  });
});
