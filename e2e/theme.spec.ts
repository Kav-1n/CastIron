import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import {
  ARMS_SESSION,
  BENCH_PROGRESSION,
  FOUR_GROUPS,
  FULL_PROFILE,
  diaryDays,
  sessions,
  settingsRow,
  weighInSeries,
} from './fixtures/progress/records';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  localDay,
  waterLog,
} from './fixtures/nutrition/records';
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

const LIGHT_CANVAS_RGB = 'rgb(243, 245, 248)';
const DARK_CANVAS_RGB = 'rgb(14, 17, 22)';
const LIGHT_THEME_COLOR = '#f3f5f8';
const DARK_THEME_COLOR = '#0e1116';

const DIST_DIR = join(process.cwd(), 'apps', 'web', 'dist');
const MODAL_AXE = { disableRules: ['landmark-one-main', 'page-has-heading-one'] };
// Same React Aria Autocomplete listbox exemption as e2e/shell.spec.ts: the searchbox controls
// options via aria-activedescendant rather than role=combobox, and #root is inert behind the modal.
const PALETTE_AXE_EXEMPT = {
  disableRules: ['landmark-one-main', 'page-has-heading-one', 'scrollable-region-focusable'],
};

const ACTIVE_WORKOUT_ID = '00000000-0000-4000-8000-00000000e101';
const ACTIVE_SLOT_ID = '00000000-0000-4000-8000-00000000e102';
const ACTIVE_SET_1_ID = '00000000-0000-4000-8000-00000000e103';
const ACTIVE_SET_2_ID = '00000000-0000-4000-8000-00000000e104';

interface FirstPaintSnapshot {
  readonly dataTheme: string | null;
  readonly backgroundColor: string;
  readonly colorSchemeMeta: string | null;
  readonly themeColorMetas: readonly { media: string | null; content: string | null }[];
}

declare global {
  interface Window {
    __firstPaintTheme?: FirstPaintSnapshot;
    __clsScore?: number;
  }
}

function buildSeededAppData() {
  const today = localDay();
  const lifts = sessions([...FOUR_GROUPS, ARMS_SESSION, ...BENCH_PROGRESSION]);
  return {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    bodyMetrics: weighInSeries(20, 84, -0.05),
    diaryEntries: [
      ...diaryDays(7, {
        energyKcal: 2150,
        proteinG: 145,
        carbsG: 225,
        fatG: 68,
        sodiumMg: 1750,
      }),
      diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
      diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
    ],
    waterLogs: [waterLog(today, 750)],
    workouts: [
      ...lifts.workouts,
      {
        id: ACTIVE_WORKOUT_ID,
        day: today,
        startedAt: Date.now() - 15 * 60 * 1000,
        endedAt: null,
        status: 'active',
        name: 'Upper A',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: { value: 84, unit: 'kg' },
        exercises: [
          {
            key: ACTIVE_SLOT_ID,
            exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
            supersetGroup: null,
            restSec: 90,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
        gymAdapt: null,
      },
    ],
    sets: [
      ...lifts.sets,
      {
        id: ACTIVE_SET_1_ID,
        workoutId: ACTIVE_WORKOUT_ID,
        exerciseKey: ACTIVE_SLOT_ID,
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        order: 1000,
        kind: 'working',
        weight: { value: 80, unit: 'kg' },
        reps: 8,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        completedAt: Date.now() - 10 * 60 * 1000,
        pain: false,
        notes: '',
      },
      {
        id: ACTIVE_SET_2_ID,
        workoutId: ACTIVE_WORKOUT_ID,
        exerciseKey: ACTIVE_SLOT_ID,
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        order: 2000,
        kind: 'working',
        weight: { value: 82.5, unit: 'kg' },
        reps: 8,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        completedAt: null,
        pain: false,
        notes: '',
      },
    ],
  };
}

async function readThemeDom(page: Page) {
  return page.evaluate(() => {
    const rootStyle = getComputedStyle(document.documentElement);
    const colorSchemeMeta =
      document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') ?? null;
    const themeColorMetas = [...document.querySelectorAll('meta[name="theme-color"]')].map(
      (el) => ({
        media: el.getAttribute('media'),
        content: el.getAttribute('content'),
      }),
    );
    return {
      dataTheme: document.documentElement.getAttribute('data-theme'),
      backgroundColor: rootStyle.backgroundColor,
      colorSchemeMeta,
      themeColorMetas,
      storedTheme: window.localStorage.getItem('castiron.theme'),
    };
  });
}

test.describe('Theme boot, persistence, charts, Figtree, and dual-theme axe', () => {
  test('precache manifest includes theme-init.js and upright Figtree woff2 subsets only', () => {
    const sw = readFileSync(join(DIST_DIR, 'sw.js'), 'utf8');
    const urls = [...sw.matchAll(/"url":"([^"]+)"/g)].map((match) => match[1] ?? '');

    expect(urls).toContain('theme-init.js');
    expect(urls.some((u) => /^assets\/figtree-latin-wght-normal-[^/]+\.woff2$/.test(u))).toBe(true);
    expect(urls.some((u) => /^assets\/figtree-latin-ext-wght-normal-[^/]+\.woff2$/.test(u))).toBe(
      true,
    );
    expect(urls.filter((u) => /figtree.*italic/i.test(u))).toEqual([]);
  });

  for (const scenario of [
    {
      name: 'stored light overrides OS dark before first paint',
      stored: 'light' as const,
      osScheme: 'dark' as const,
      expectedAttr: 'light',
      expectedBg: LIGHT_CANVAS_RGB,
      expectedColorScheme: 'light',
      expectedMetas: [
        { media: '(prefers-color-scheme: light)', content: LIGHT_THEME_COLOR },
        { media: '(prefers-color-scheme: dark)', content: LIGHT_THEME_COLOR },
      ],
    },
    {
      name: 'stored dark overrides OS light before first paint',
      stored: 'dark' as const,
      osScheme: 'light' as const,
      expectedAttr: 'dark',
      expectedBg: DARK_CANVAS_RGB,
      expectedColorScheme: 'dark',
      expectedMetas: [
        { media: '(prefers-color-scheme: light)', content: DARK_THEME_COLOR },
        { media: '(prefers-color-scheme: dark)', content: DARK_THEME_COLOR },
      ],
    },
    {
      name: 'system follows OS light before first paint',
      stored: null,
      osScheme: 'light' as const,
      expectedAttr: null,
      expectedBg: LIGHT_CANVAS_RGB,
      expectedColorScheme: 'light dark',
      expectedMetas: [
        { media: '(prefers-color-scheme: light)', content: LIGHT_THEME_COLOR },
        { media: '(prefers-color-scheme: dark)', content: DARK_THEME_COLOR },
      ],
    },
    {
      name: 'system follows OS dark before first paint',
      stored: null,
      osScheme: 'dark' as const,
      expectedAttr: null,
      expectedBg: DARK_CANVAS_RGB,
      expectedColorScheme: 'light dark',
      expectedMetas: [
        { media: '(prefers-color-scheme: light)', content: LIGHT_THEME_COLOR },
        { media: '(prefers-color-scheme: dark)', content: DARK_THEME_COLOR },
      ],
    },
  ]) {
    test(`first paint: ${scenario.name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scenario.osScheme });
      await page.addInitScript((storedChoice: string | null) => {
        if (storedChoice === null) {
          window.localStorage.removeItem('castiron.theme');
        } else {
          window.localStorage.setItem('castiron.theme', storedChoice);
        }
        document.addEventListener('DOMContentLoaded', () => {
          const rootStyle = getComputedStyle(document.documentElement);
          window.__firstPaintTheme = {
            dataTheme: document.documentElement.getAttribute('data-theme'),
            backgroundColor: rootStyle.backgroundColor,
            colorSchemeMeta:
              document.querySelector('meta[name="color-scheme"]')?.getAttribute('content') ?? null,
            themeColorMetas: [...document.querySelectorAll('meta[name="theme-color"]')].map(
              (el) => ({
                media: el.getAttribute('media'),
                content: el.getAttribute('content'),
              }),
            ),
          };
        });
      }, scenario.stored);

      await page.goto('/today');
      await expect(page.getByRole('main')).toBeVisible();
      // Let lazy Today-card chunks settle before reloading so WebKit never aborts an in-flight dynamic import.
      await page.waitForLoadState('networkidle');

      const firstPaint = await page.evaluate(() => window.__firstPaintTheme);
      expect(firstPaint).toEqual({
        dataTheme: scenario.expectedAttr,
        backgroundColor: scenario.expectedBg,
        colorSchemeMeta: scenario.expectedColorScheme,
        themeColorMetas: scenario.expectedMetas,
      });

      // Reload preserves the stored choice and metas.
      await page.reload();
      await expect(page.getByRole('main')).toBeVisible();
      await page.waitForLoadState('networkidle');
      const afterReload = await readThemeDom(page);
      expect(afterReload.dataTheme).toBe(scenario.expectedAttr);
      expect(afterReload.backgroundColor).toBe(scenario.expectedBg);
      expect(afterReload.colorSchemeMeta).toBe(scenario.expectedColorScheme);
      expect(afterReload.themeColorMetas).toEqual(scenario.expectedMetas);
    });
  }

  test('System mode tracks live prefers-color-scheme changes without reload', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/today');
    await expect(page.getByRole('main')).toBeVisible();
    expect((await readThemeDom(page)).backgroundColor).toBe(LIGHT_CANVAS_RGB);

    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(async () => (await readThemeDom(page)).backgroundColor).toBe(DARK_CANVAS_RGB);

    await page.emulateMedia({ colorScheme: 'light' });
    await expect
      .poll(async () => (await readThemeDom(page)).backgroundColor)
      .toBe(LIGHT_CANVAS_RGB);
  });

  test('loads Figtree from same origin with low CLS, zero third-party requests, and works offline via SW', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(60_000);
    const origin = new URL(baseURL ?? 'http://localhost').origin;
    const externalRequests: string[] = [];
    const fontRequests: string[] = [];

    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.protocol.startsWith('http') && url.origin !== origin) {
        externalRequests.push(request.url());
      }
      if (url.pathname.endsWith('.woff2')) {
        fontRequests.push(url.pathname);
      }
    });

    await page.addInitScript(() => {
      window.__clsScore = 0;
      if (typeof PerformanceObserver !== 'undefined') {
        try {
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const shift = entry as PerformanceEntry & {
                hadRecentInput?: boolean;
                value?: number;
              };
              if (!shift.hadRecentInput && typeof shift.value === 'number') {
                window.__clsScore = (window.__clsScore ?? 0) + shift.value;
              }
            }
          }).observe({ type: 'layout-shift', buffered: true });
        } catch {
          // Browsers without layout-shift entry support (e.g. WebKit) leave score at 0.
        }
      }
    });

    await page.goto('/today');
    await expect(page.getByRole('main')).toBeVisible();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    await page.waitForLoadState('networkidle');

    expect(externalRequests).toEqual([]);
    expect(fontRequests.some((p) => /\/assets\/figtree-latin-wght-normal-.*\.woff2$/.test(p))).toBe(
      true,
    );

    const fontInfo = await page.evaluate(() => {
      const loaded = [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family.replace(/^['"]|['"]$/g, ''));
      const computedFamily = getComputedStyle(document.documentElement).fontFamily;
      return { loaded, computedFamily, cls: window.__clsScore ?? 0 };
    });
    expect(fontInfo.loaded).toContain('Figtree Variable');
    expect(fontInfo.computedFamily).toContain('Figtree Variable');
    expect(fontInfo.cls).toBeLessThan(0.05);

    // Verify the SW precache holds the Figtree font and boot script, and reload offline.
    const cachedAssets = await page.evaluate(async () => {
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const reqs = await cache.keys();
        for (const req of reqs) {
          urls.push(new URL(req.url).pathname);
        }
      }
      return urls;
    });
    expect(cachedAssets).toContain('/theme-init.js');
    expect(cachedAssets.some((p) => /\/assets\/figtree-latin-wght-normal-.*\.woff2$/.test(p))).toBe(
      true,
    );

    await context.setOffline(true);
    try {
      await page.reload();
      await expect(page.getByRole('main')).toBeVisible();
      const offlineFonts = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts]
          .filter((f) => f.status === 'loaded')
          .map((f) => f.family.replace(/^['"]|['"]$/g, ''));
      });
      expect(offlineFonts).toContain('Figtree Variable');
    } finally {
      await context.setOffline(false);
    }
  });
});

test.describe('Chart live redraw & dual-theme axe gate (Light and Dark)', () => {
  test.use({ serviceWorkers: 'block' });

  test('ChartContainer redraws its uPlot canvas when switching between Light and Dark', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: 'light' });
    await seedRecords(page, buildSeededAppData());
    await page.goto('/progress');

    const chartHost = page.locator('[data-ui="chart-canvas"]').first();
    await expect(chartHost).toBeVisible({ timeout: 20_000 });
    const canvas = chartHost.locator('canvas').first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });

    const lightDataUrl = await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
    expect(lightDataUrl.length).toBeGreaterThan(100);

    // Trigger a live theme switch to dark via storage event (the same path Settings uses).
    await page.evaluate(() => {
      window.localStorage.setItem('castiron.theme', 'dark');
      window.dispatchEvent(new StorageEvent('storage', { key: 'castiron.theme' }));
    });

    await expect.poll(async () => (await readThemeDom(page)).backgroundColor).toBe(DARK_CANVAS_RGB);

    await expect
      .poll(async () => {
        const currentCanvas = page.locator('[data-ui="chart-canvas"] canvas').first();
        if ((await currentCanvas.count()) === 0) return lightDataUrl;
        return currentCanvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL());
      })
      .not.toBe(lightDataUrl);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`every primary screen and key dialogs pass axe in ${theme} theme`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ colorScheme: theme });
      await seedRecords(page, buildSeededAppData());
      const today = localDay();

      // 1. Today + Customize sheet
      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      const customizeBtn = page.getByRole('button', { name: /Customize/i });
      if (await customizeBtn.isVisible()) {
        await customizeBtn.click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expectNoAxeViolations(page, MODAL_AXE);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
      }

      // 2. Food diary
      await page.goto(`/food/${today}`);
      await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 3. Train hub + active workout logger
      await page.goto('/train');
      await expect(page.getByRole('heading', { level: 1, name: /^Train/ })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      await page.goto(`/train/workout/${ACTIVE_WORKOUT_ID}`);
      await expect(page.getByRole('heading', { level: 1, name: /Upper A/i })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 4. Progress overview (with charts)
      await page.goto('/progress');
      await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 5. Body
      await page.goto('/body');
      await expect(page.getByRole('heading', { level: 1, name: /^Body/ })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 6. Targets
      await page.goto('/targets');
      await expect(page.getByRole('heading', { level: 1, name: /^Targets/ })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 7. More & Settings
      await page.goto('/more');
      await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      await page.goto('/settings');
      await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible({
        timeout: 15_000,
      });
      await expectNoAxeViolations(page);

      // 8. Desktop keyboard dialogs (`?` shortcuts + `Ctrl+k` command palette)
      const viewport = page.viewportSize();
      if (viewport && viewport.width >= 1024) {
        await page.goto('/today');
        await expect(page.getByRole('main')).toBeVisible();
        await page.getByRole('main').focus();

        await page.keyboard.press('?');
        await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible();
        await expectNoAxeViolations(page, MODAL_AXE);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

        await page.keyboard.press('Control+k');
        await expect(page.getByLabel('Search commands and actions')).toBeVisible();
        await expectNoAxeViolations(page, PALETTE_AXE_EXEMPT);
        await page.keyboard.press('Escape');
      }
    });
  }

  for (const hc of [
    { name: 'Light HC', colorScheme: 'light' as const, expectedBg: 'rgb(255, 255, 255)' },
    { name: 'Dark HC', colorScheme: 'dark' as const, expectedBg: 'rgb(7, 9, 13)' },
  ]) {
    test(`axe clean on /today in ${hc.name} (prefers-contrast: more)`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: hc.colorScheme, contrast: 'more' });
      await seedRecords(page, buildSeededAppData());
      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
        timeout: 15_000,
      });
      expect((await readThemeDom(page)).backgroundColor).toBe(hc.expectedBg);
      await expectNoAxeViolations(page);
    });
  }
});
