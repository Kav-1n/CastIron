import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { OATS, SECTION_IDS, diaryEntry, localDay } from './fixtures/nutrition/records';
import { customFoodRecord } from './nutrition-library-records';
import { seedRecords } from './support/seed';

/**
 * Deterministic regression guard for FIX-ASKAI-SHIFT: unmounting the "Food database is loading…"
 * banner above the Add Food search bar while scrolled below it must not shift content upward when
 * WebKit drops scroll anchoring because the unmount clamps scrollY, and must never double-scroll
 * on Chromium (or on WebKit when scrollY is not clamped).
 */

test.use({ serviceWorkers: 'block' });

const today = localDay();
const CATALOG_LOAD_GATE = /(?:\/assets\/catalogWorker-[^/]+\.js$|\/data\/manifest\.json$)/;
const CATALOG_LOADING_TEXT = 'Food database is loading';

interface InstantScrollWindow extends Window {
  __instantScrollCalls?: number;
}

async function installInstantScrollCounter(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as InstantScrollWindow;
    win.__instantScrollCalls = 0;
    const orig = window.scrollTo.bind(window);
    window.scrollTo = ((...args: [ScrollToOptions] | [number, number]) => {
      const first = args[0];
      if (typeof first === 'object' && first.behavior === 'instant') {
        win.__instantScrollCalls = (win.__instantScrollCalls ?? 0) + 1;
      }
      if (typeof first === 'number') {
        orig(first, args[1] ?? 0);
      } else {
        orig(first);
      }
    }) as typeof window.scrollTo;
  });
}

async function resetInstantScrollCounter(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as InstantScrollWindow).__instantScrollCalls = 0;
  });
}

async function readInstantScrollCounter(page: Page): Promise<number> {
  return page.evaluate(() => (window as InstantScrollWindow).__instantScrollCalls ?? 0);
}

async function install200PercentText(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const apply = () => {
      const root = document.documentElement as HTMLElement | null;
      if (root) {
        root.style.fontSize = '200%';
        return true;
      }
      return false;
    };
    if (!apply()) {
      const mo = new MutationObserver(() => {
        if (apply()) mo.disconnect();
      });
      mo.observe(document, { childList: true });
    }
  });
}

async function holdCatalogLoad(page: Page): Promise<{
  readonly heldUrls: string[];
  readonly release: () => void;
}> {
  const heldUrls: string[] = [];
  let releaseFn: (() => void) | null = null;
  const gate = new Promise<void>((resolve) => {
    releaseFn = resolve;
  });
  await page.route(CATALOG_LOAD_GATE, async (route) => {
    heldUrls.push(new URL(route.request().url()).pathname);
    await gate;
    await route.continue();
  });
  return {
    heldUrls,
    release: () => {
      releaseFn?.();
    },
  };
}

async function twoFrames(page: Page): Promise<void> {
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

async function measureAskAi(page: Page): Promise<{
  readonly top: number;
  readonly bottom: number;
  readonly maxBottom: number;
  readonly scrollY: number;
}> {
  return page.evaluate(() => {
    const link = document.querySelector<HTMLElement>('[data-search-actions] [data-ask-ai-link]');
    const tabBar = document.querySelector<HTMLElement>('nav[aria-label="Bottom navigation"]');
    const lr = link?.getBoundingClientRect();
    const tr = tabBar?.getBoundingClientRect();
    return {
      top: lr ? Math.round(lr.top) : -999,
      bottom: lr ? Math.round(lr.bottom) : 9999,
      maxBottom: tr && tr.height > 0 ? Math.round(tr.top) : window.innerHeight,
      scrollY: Math.round(window.scrollY),
    };
  });
}

test.describe('AddFoodPage catalog-loading banner unmount scroll stability', () => {
  test('banner unmount after Not now keeps Ask AI stationary at 320x568 / 200%', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });
    await install200PercentText(page);
    await installInstantScrollCounter(page);
    const catalog = await holdCatalogLoad(page);

    await page.goto(`/food/${today}/add?tab=search`);
    const banner = page.getByText(CATALOG_LOADING_TEXT);
    const askAiLink = page.getByRole('link', { name: 'Ask AI about a meal photo' });
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(banner).toBeVisible({ timeout: 15_000 });

    await askAiLink.click();
    const notNow = page.getByRole('button', { name: 'Not now' });
    await expect(notNow).toBeVisible({ timeout: 15_000 });
    await notNow.click();

    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=search`));
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(askAiLink).toBeFocused();
    await expect(banner).toBeVisible();

    await page.waitForTimeout(220);
    await twoFrames(page);
    const before = await measureAskAi(page);
    expect(before.top, 'Ask AI visible before banner unmount').toBeGreaterThanOrEqual(0);
    expect(before.bottom, 'Ask AI above tab bar before banner unmount').toBeLessThanOrEqual(
      before.maxBottom + 1,
    );

    await expect.poll(() => catalog.heldUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await resetInstantScrollCounter(page);
    catalog.release();
    await expect(banner).toBeHidden({ timeout: 15_000 });
    await twoFrames(page);

    const after = await measureAskAi(page);
    const instantCalls = await readInstantScrollCounter(page);
    expect(after.top, 'Ask AI top >= 0 after banner unmount').toBeGreaterThanOrEqual(0);
    expect(after.bottom, 'Ask AI above tab bar after banner unmount').toBeLessThanOrEqual(
      after.maxBottom + 1,
    );
    expect(
      Math.abs(after.top - before.top),
      `Ask AI shifted vertically (${String(before.top)} -> ${String(after.top)})`,
    ).toBeLessThanOrEqual(1);
    expect(
      instantCalls,
      'ScrollAnchor must not call scrollTo on Chromium and must compensate once on clamped WebKit',
    ).toBe(info.project.name === 'desktop-chromium' ? 0 : 1);
  });

  test('banner unmount after Back to Search keeps Ask AI stationary at 320x568 / 200%', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await seedRecords(page, {
      diaryEntries: [diaryEntry(OATS, { day: today, grams: 80, sectionId: SECTION_IDS.breakfast })],
    });
    await install200PercentText(page);
    await installInstantScrollCounter(page);
    const catalog = await holdCatalogLoad(page);

    await page.goto(`/food/${today}/add?tab=search`);
    const banner = page.getByText(CATALOG_LOADING_TEXT);
    const askAiLink = page.getByRole('link', { name: 'Ask AI about a meal photo' });
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(banner).toBeVisible({ timeout: 15_000 });

    await askAiLink.click();
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    const backSearch = page.getByRole('button', { name: 'Back to Search' });
    await expect(backSearch).toBeVisible({ timeout: 15_000 });
    await backSearch.click();

    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=search`));
    await expect(askAiLink).toBeVisible({ timeout: 15_000 });
    await expect(askAiLink).toBeFocused();
    await expect(banner).toBeVisible();

    await page.waitForTimeout(220);
    await twoFrames(page);
    const before = await measureAskAi(page);
    expect(before.top, 'Ask AI visible before banner unmount').toBeGreaterThanOrEqual(0);

    await expect.poll(() => catalog.heldUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await resetInstantScrollCounter(page);
    catalog.release();
    await expect(banner).toBeHidden({ timeout: 15_000 });
    await twoFrames(page);

    const after = await measureAskAi(page);
    const instantCalls = await readInstantScrollCounter(page);
    expect(
      after.top,
      'Ask AI top >= 0 after Back to Search + banner unmount',
    ).toBeGreaterThanOrEqual(0);
    expect(after.bottom, 'Ask AI above tab bar after banner unmount').toBeLessThanOrEqual(
      after.maxBottom + 1,
    );
    expect(
      Math.abs(after.top - before.top),
      `Ask AI shifted vertically (${String(before.top)} -> ${String(after.top)})`,
    ).toBeLessThanOrEqual(1);
    expect(
      instantCalls,
      'ScrollAnchor must not call scrollTo on Chromium and must compensate once on clamped WebKit',
    ).toBe(info.project.name === 'desktop-chromium' ? 0 : 1);
  });

  test('banner unmount while manually scrolled down at 390x844 normal text keeps list stationary', async ({
    page,
  }, info) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    // Seed 10 custom foods so scrolling near the lower half (maxScrollY - 60) sits above the
    // post-unmount maxScrollY, reproducing WebKit's clamp-induced scroll-anchoring drop at 100%.
    const foods = Array.from({ length: 10 }, (_, i) =>
      customFoodRecord({ name: `Zorblat oat bar ${String(i + 1).padStart(2, '0')}` }),
    );
    await seedRecords(page, { customFoods: foods });
    await installInstantScrollCounter(page);
    const catalog = await holdCatalogLoad(page);

    await page.goto(`/food/${today}/add?tab=search&q=Zorblat`);
    const banner = page.getByText(CATALOG_LOADING_TEXT);
    const targetRow = page.getByText('Zorblat oat bar 06', { exact: true });
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await expect(targetRow).toBeVisible({ timeout: 15_000 });

    // Scroll into the lower half (60 px above bottom) so oldScrollY > newMaxScrollY on banner unmount.
    await page.evaluate(() => {
      const maxY = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo(0, Math.max(240, maxY - 60));
    });
    await twoFrames(page);

    const beforeScrollY = await page.evaluate(() => Math.round(window.scrollY));
    expect(beforeScrollY, 'page scrolled past banner').toBeGreaterThanOrEqual(240);
    const beforeTop = await targetRow.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    expect(beforeTop, 'target row visible before unmount').toBeGreaterThanOrEqual(0);

    await expect.poll(() => catalog.heldUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await resetInstantScrollCounter(page);
    catalog.release();
    await expect(banner).toBeHidden({ timeout: 15_000 });
    await twoFrames(page);

    const afterTop = await targetRow.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const instantCalls = await readInstantScrollCounter(page);

    expect(
      Math.abs(afterTop - beforeTop),
      `scrolled list shifted vertically (${String(beforeTop)} -> ${String(afterTop)})`,
    ).toBeLessThanOrEqual(1);
    expect(
      instantCalls,
      'ScrollAnchor must not call scrollTo on Chromium and must compensate once on clamped WebKit',
    ).toBe(info.project.name === 'desktop-chromium' ? 0 : 1);
  });

  test('banner unmount while scrolled unclamped at 390x844 lets native anchoring run with 0 ScrollAnchor calls', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    // Seed 28 custom foods so scrollY=320 stays far below post-unmount maxScrollY (unclamped).
    const foods = Array.from({ length: 28 }, (_, i) =>
      customFoodRecord({ name: `Zorblat oat bar ${String(i + 1).padStart(2, '0')}` }),
    );
    await seedRecords(page, { customFoods: foods });
    await installInstantScrollCounter(page);
    const catalog = await holdCatalogLoad(page);

    await page.goto(`/food/${today}/add?tab=search&q=Zorblat`);
    const banner = page.getByText(CATALOG_LOADING_TEXT);
    const targetRow = page.getByText('Zorblat oat bar 06', { exact: true });
    await expect(banner).toBeVisible({ timeout: 15_000 });
    await expect(targetRow).toBeVisible({ timeout: 15_000 });

    await page.evaluate(() => {
      window.scrollTo(0, 320);
    });
    await twoFrames(page);

    const beforeTop = await targetRow.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    expect(beforeTop, 'target row visible before unmount').toBeGreaterThanOrEqual(0);

    await expect.poll(() => catalog.heldUrls.length, { timeout: 15_000 }).toBeGreaterThan(0);
    await resetInstantScrollCounter(page);
    catalog.release();
    await expect(banner).toBeHidden({ timeout: 15_000 });
    await twoFrames(page);

    const afterTop = await targetRow.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const instantCalls = await readInstantScrollCounter(page);

    expect(
      Math.abs(afterTop - beforeTop),
      `unclamped list shifted vertically (${String(beforeTop)} -> ${String(afterTop)})`,
    ).toBeLessThanOrEqual(1);
    expect(
      instantCalls,
      'unclamped native scroll anchoring must leave ScrollAnchor at 0 scrollTo calls on every engine',
    ).toBe(0);
  });
});
