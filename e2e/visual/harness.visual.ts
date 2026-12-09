import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../support/test';
import { META_DIR, onlyOn, settle, shoot, SHOTS_ROOT, startSession } from './support/capture';

/**
 * @harness self-check for Q3-0F: verifies that `shoot()` on desktop-chromium Today at 1440x900 does not fire
 * `matchMedia` change events or width-changing `resize` events, does not unmount/remount Today's right rail or
 * flash `LoadingSkeleton` placeholders mid-capture, keeps the pinned clock fixed, and restores the viewport.
 */

test.describe('@harness capture invariants', () => {
  test('desktop Today shoot() fires no matchMedia changes and keeps right rail mounted', async ({
    page,
  }, info) => {
    test.skip(onlyOn(info, 'desktop-chromium'), 'Checks Chromium full-page capture behavior.');

    await startSession(page, { profile: 'seeded', theme: 'light' });
    await page.goto('/today');
    await settle(page);

    await expect(page.getByTestId('today-progress')).toBeVisible();
    await expect(page.getByTestId('today-trend')).toBeVisible();

    const beforeNow = await page.evaluate(() => Date.now());
    await page.evaluate(() => {
      const aside = document.querySelector('main aside');
      const state = {
        aside,
        matchMediaChanges: [] as { query: string; matches: boolean }[],
        resizeEvents: [] as { width: number; height: number }[],
        loadingMounts: [] as string[],
      };
      for (const query of ['(min-width: 42rem)', '(min-width: 64rem)', '(min-width: 75rem)']) {
        window.matchMedia(query).addEventListener('change', (event) => {
          state.matchMediaChanges.push({ query, matches: event.matches });
        });
      }
      window.addEventListener('resize', () => {
        state.resizeEvents.push({ width: window.innerWidth, height: window.innerHeight });
      });
      const main = document.querySelector('main');
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (!(node instanceof Element)) continue;
            const matches = node.matches('[role="status"][aria-label^="Loading"]')
              ? [node]
              : Array.from(node.querySelectorAll('[role="status"][aria-label^="Loading"]'));
            for (const el of matches) {
              state.loadingMounts.push(el.getAttribute('aria-label') ?? 'Loading');
            }
          }
        }
      });
      if (main) observer.observe(main, { childList: true, subtree: true });
      (
        window as unknown as { __q3Harness?: typeof state & { observer: MutationObserver } }
      ).__q3Harness = { ...state, observer };
    });

    const slug = 'harness-check';
    const base = `${slug}__loaded-light__1440`;
    try {
      await shoot(page, info, {
        area: 'shell',
        slug,
        state: 'loaded',
        theme: 'light',
        profile: 'seeded',
        note: 'Temporary harness check capture; deleted immediately in finally.',
      });
    } finally {
      for (const rel of [
        join('shell', `${base}.png`),
        join('shell', `${base}.first.png`),
        join('shell', META_DIR, `${base}.json`),
      ]) {
        rmSync(join(SHOTS_ROOT, rel), { force: true });
      }
    }

    const result = await page.evaluate(() => {
      const store = (
        window as unknown as {
          __q3Harness?: {
            aside: Element | null;
            matchMediaChanges: { query: string; matches: boolean }[];
            resizeEvents: { width: number; height: number }[];
            loadingMounts: string[];
            observer: MutationObserver;
          };
        }
      ).__q3Harness;
      store?.observer.disconnect();
      return {
        asideConnected: store?.aside?.isConnected ?? false,
        matchMediaChanges: store?.matchMediaChanges ?? [],
        resizeEvents: store?.resizeEvents ?? [],
        loadingMounts: store?.loadingMounts ?? [],
        afterNow: Date.now(),
      };
    });

    const widthResizes = result.resizeEvents.filter((event) => event.width !== 1440);
    info.annotations.push({
      type: 'q3-0f-harness',
      description:
        `matchMediaChanges=${String(result.matchMediaChanges.length)}, ` +
        `resizeEvents=${String(result.resizeEvents.length)} (widthChanging=${String(widthResizes.length)}), ` +
        `asideConnected=${String(result.asideConnected)}, ` +
        `loadingMounts=${String(result.loadingMounts.length)}, ` +
        `clockDriftMs=${String(result.afterNow - beforeNow)}`,
    });

    expect(result.matchMediaChanges, 'shoot() must not fire matchMedia change events').toEqual([]);
    expect(widthResizes, 'shoot() must not change viewport width').toEqual([]);
    expect(result.asideConnected, 'Today right rail must remain mounted across shoot()').toBe(true);
    expect(
      result.loadingMounts,
      'shoot() must not remount LoadingSkeleton placeholders during capture',
    ).toEqual([]);
    expect(result.afterNow - beforeNow, 'fixed clock must not drift during shoot()').toBe(0);
    expect(page.viewportSize()).toEqual({ width: 1440, height: 900 });
    await expect(page.getByTestId('today-progress')).toBeVisible();
    await expect(page.getByTestId('today-trend')).toBeVisible();
  });
});
