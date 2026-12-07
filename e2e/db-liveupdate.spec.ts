import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import type { Dexie as DexieClass } from 'dexie';
import { assertNoCspViolations, expect, test } from './support/test';

/**
 * ARCHITECTURE §19 #6 (B4a): two pages of the same origin, in Chromium and WebKit. A Dexie write in page A refreshes
 * a `liveQuery` in page B by Dexie's own cross-tab propagation, with no `castiron-data` message involved.
 *
 * Dexie's UMD build (the same version the app bundles) is served from the app's origin, so the pages keep the real
 * CSP. The probe uses its own database, so the app's data in these pages is never touched.
 */

const DEXIE_URL = '/__e2e/dexie.js';
const DEXIE_SOURCE = readFileSync(
  join(process.cwd(), 'node_modules', 'dexie', 'dist', 'dexie.min.js'),
  'utf8',
);
const PROBE_DB = 'castiron-e2e-live';

declare global {
  interface Window {
    /** The probe ids page B's live query has seen, one array per emission. */
    __liveSeen?: string[][];
  }
}

// page.route can't see requests a service worker makes, so keep the worker out of these pages.
test.use({ serviceWorkers: 'block' });

async function openWithDexie(page: Page): Promise<void> {
  await page.route(`**${DEXIE_URL}`, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: DEXIE_SOURCE }),
  );
  await page.goto('/today');
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
  await page.addScriptTag({ url: DEXIE_URL });
  await page.waitForFunction(() => 'Dexie' in window);
}

test.describe('§19 #6: liveQuery across pages', () => {
  test('a write in page A refreshes a liveQuery in page B without the castiron-data channel', async ({
    page,
    context,
  }) => {
    // Two app loads in WebKit share the CPU with the other e2e workers.
    test.setTimeout(60_000);
    const pageB = await context.newPage();
    await openWithDexie(page);
    await openWithDexie(pageB);

    // Count castiron-data posts in both pages: the propagation must not depend on them. One post is not counted: in a
    // fresh context the app's idle catalog load (db/catalog.ts) writes the catalog and then announces only the catalog
    // tables, and that can land after the counter is installed. It is about the app's own data, not the probe database.
    for (const p of [page, pageB]) {
      await p.evaluate(() => {
        const original = Object.getOwnPropertyDescriptor(BroadcastChannel.prototype, 'postMessage')
          ?.value as (this: BroadcastChannel, message: unknown) => void;
        const counter = window as Window & { __castironDataPosts?: number };
        counter.__castironDataPosts = 0;
        const catalogTables = new Set(['catalogFoods', 'catalogExercises']);
        const isCatalogAnnouncement = (message: unknown): boolean => {
          if (typeof message !== 'object' || message === null) return false;
          const { type, tables } = message as { type?: unknown; tables?: unknown };
          return (
            type === 'tables' &&
            Array.isArray(tables) &&
            tables.length > 0 &&
            (tables as unknown[]).every(
              (table) => typeof table === 'string' && catalogTables.has(table),
            )
          );
        };
        BroadcastChannel.prototype.postMessage = function (
          this: BroadcastChannel,
          message: unknown,
        ) {
          if (this.name === 'castiron-data' && !isCatalogAnnouncement(message))
            counter.__castironDataPosts = (counter.__castironDataPosts ?? 0) + 1;
          original.call(this, message);
        };
      });
    }

    await pageB.evaluate((name) => {
      const { Dexie } = window as unknown as { Dexie: typeof DexieClass };
      const db = new Dexie(name);
      db.version(1).stores({ probe: 'id' });
      window.__liveSeen = [];
      Dexie.liveQuery(() => db.table<{ id: string }, string>('probe').toArray()).subscribe({
        next: (rows) => window.__liveSeen?.push(rows.map((r) => r.id)),
      });
    }, PROBE_DB);
    // The first emission (empty) shows the subscription is live before page A writes.
    await expect
      .poll(() => pageB.evaluate(() => window.__liveSeen?.length ?? 0))
      .toBeGreaterThan(0);

    await page.evaluate(async (name) => {
      const { Dexie } = window as unknown as { Dexie: typeof DexieClass };
      const db = new Dexie(name);
      db.version(1).stores({ probe: 'id' });
      await db.table('probe').put({ id: 'written-in-page-a' });
      db.close();
    }, PROBE_DB);

    await expect
      .poll(() => pageB.evaluate(() => window.__liveSeen?.at(-1) ?? []), { timeout: 5_000 })
      .toEqual(['written-in-page-a']);

    for (const p of [page, pageB]) {
      const posts = await p.evaluate(
        () => (window as Window & { __castironDataPosts?: number }).__castironDataPosts ?? 0,
      );
      expect(posts).toBe(0);
    }
    await assertNoCspViolations(page);
    await pageB.close();
  });
});
