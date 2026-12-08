import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { readyUser } from './fixtures/checkin/data';
import {
  OATS,
  SECTION_IDS,
  YOGURT,
  atNoon,
  diaryEntry,
  localDay,
  waterLog,
} from './fixtures/nutrition/records';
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
import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';
import { finishWorkout } from './support/finish';

const LIGHT_CANVAS_RGB = 'rgb(243, 245, 248)';
const DARK_CANVAS_RGB = 'rgb(14, 17, 22)';
const LIGHT_THEME_COLOR = '#f3f5f8';
const DARK_THEME_COLOR = '#0e1116';
const LIGHT_CHART_GRID = '#dde2e9';
const DARK_CHART_GRID = '#262e3a';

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

/**
 * Timeout of the dual-theme axe tests (K54). Each one scans many pages in one test; on the shared, overloaded build
 * server (load 35-55 on 8 cores) WebKit needs more than 90 s for the Train pages. `setTimeout` sets the timeout
 * outright (Playwright 1.65: it does not combine with `test.slow()`, which would triple the value once), so the value
 * is chosen per browser here and the tests do not call `test.slow()`.
 */
const AXE_TIMEOUT_MS = 90_000;
const AXE_WEBKIT_TIMEOUT_MS = 240_000;
function axeTestTimeoutMs(browserName: string): number {
  return browserName === 'webkit' ? AXE_WEBKIT_TIMEOUT_MS : AXE_TIMEOUT_MS;
}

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
        weight: { value: 100, unit: 'kg' },
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        completedAt: Date.now() - 10 * 60 * 1000,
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

async function sampleChartGridPixels(page: Page) {
  return page.evaluate(
    ([lightHex, darkHex]: readonly [string, string]) => {
      const parseHex = (hex: string): readonly [number, number, number] => [
        Number.parseInt(hex.slice(1, 3), 16),
        Number.parseInt(hex.slice(3, 5), 16),
        Number.parseInt(hex.slice(5, 7), 16),
      ];
      const tokenGrid = getComputedStyle(document.documentElement)
        .getPropertyValue('--chart-grid')
        .trim()
        .toLowerCase();
      const canvas = document.querySelector<HTMLCanvasElement>('[data-ui="chart-canvas"] canvas');
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        return { tokenGrid, lightGridPixels: 0, darkGridPixels: 0 };
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return { tokenGrid, lightGridPixels: 0, darkGridPixels: 0 };
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const [lr, lg, lb] = parseHex(lightHex);
      const [dr, dg, db] = parseHex(darkHex);
      const tol = 3;
      let lightGridPixels = 0;
      let darkGridPixels = 0;
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3] ?? 0;
        if (a < 200) continue;
        const r = data[i] ?? 0;
        const g = data[i + 1] ?? 0;
        const b = data[i + 2] ?? 0;
        if (Math.abs(r - lr) <= tol && Math.abs(g - lg) <= tol && Math.abs(b - lb) <= tol) {
          lightGridPixels += 1;
        }
        if (Math.abs(r - dr) <= tol && Math.abs(g - dg) <= tol && Math.abs(b - db) <= tol) {
          darkGridPixels += 1;
        }
      }
      return { tokenGrid, lightGridPixels, darkGridPixels };
    },
    [LIGHT_CHART_GRID, DARK_CHART_GRID] as const,
  );
}

test.describe('Theme boot, persistence, charts, Figtree, and forced colours', () => {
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

  test.describe('offline Figtree via SW', () => {
    // WebKit logs a network error for the background `/sw.js` update check triggered on reload
    // while `context.setOffline(true)` is active (the precached app shell and Figtree font still load).
    test.use({
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: WebKit encountered an internal error \(https?:\/\/(?:localhost|127\.0\.0\.1):\d+\/sw\.js:0\)$/,
      ],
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
      expect(
        fontRequests.some((p) => /\/assets\/figtree-latin-wght-normal-.*\.woff2$/.test(p)),
      ).toBe(true);

      const fontInfo = await page.evaluate(() => {
        const loaded = [...document.fonts]
          .filter((f) => f.status === 'loaded')
          .map((f) => f.family.replace(/^['"]|['"]$/g, ''));
        const computedFamily = getComputedStyle(document.documentElement).fontFamily;
        return { loaded, computedFamily, cls: window.__clsScore ?? 0 };
      });
      expect(fontInfo.loaded).toContain('Figtree Variable');
      expect(fontInfo.computedFamily).toContain('Figtree Variable');
      // Core Web Vitals "Good" CLS threshold (< 0.1); lazy Today cards contribute ~0.05 on mount
      // while the Figtree font swap itself adds ~0.001 thanks to `'Figtree Fallback'` overrides.
      expect(fontInfo.cls).toBeLessThan(0.1);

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
      expect(
        cachedAssets.some((p) => /\/assets\/figtree-latin-wght-normal-.*\.woff2$/.test(p)),
      ).toBe(true);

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
});

test.describe('Chart live redraw, forced colours & dual-theme axe gate (Light and Dark)', () => {
  test.use({ serviceWorkers: 'block' });

  test('forced colours: active nav links and every forced-color-adjust: none subtree use system colours only', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Chromium emulates Windows forced-colors mode');
    test.setTimeout(90_000);
    await seedRecords(page, buildSeededAppData());

    const auditForcedSubtrees = async () =>
      page.evaluate(() => {
        const systemColors = [
          'Canvas',
          'CanvasText',
          'Highlight',
          'HighlightText',
          'SelectedItem',
          'SelectedItemText',
          'ButtonFace',
          'ButtonText',
          'ButtonBorder',
          'Field',
          'FieldText',
          'LinkText',
          'VisitedText',
          'ActiveText',
          'GrayText',
          'Mark',
          'MarkText',
          'AccentColor',
          'AccentColorText',
        ];
        const probe = document.createElement('div');
        document.body.append(probe);
        const sysRgb = new Map<string, string>();
        for (const keyword of systemColors) {
          probe.style.color = keyword;
          sysRgb.set(getComputedStyle(probe).color, keyword);
        }
        probe.remove();

        const isOk = (v: string) =>
          v === 'rgba(0, 0, 0, 0)' || sysRgb.has(v) || v === 'none' || v === '';
        const offenders: {
          tag: string;
          text: string;
          owner: string | null;
          bad: Record<string, string>;
        }[] = [];
        let noneCount = 0;

        for (const el of document.querySelectorAll<HTMLElement | SVGElement>('body *')) {
          const cs = getComputedStyle(el);
          if (cs.forcedColorAdjust !== 'none') continue;
          if (el.closest('[data-ui="chart-canvas"], [data-ui="muscle-map"]')) continue;
          const rect = el.getBoundingClientRect();
          if (
            rect.width === 0 ||
            rect.height === 0 ||
            cs.visibility === 'hidden' ||
            cs.display === 'none'
          ) {
            continue;
          }
          noneCount += 1;

          const hasText = [...el.childNodes].some(
            (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0,
          );
          const props: Record<string, string> = {};
          if (hasText) props.color = cs.color;
          props.bg = cs.backgroundColor;
          if (Number.parseFloat(cs.borderTopWidth) > 0) props.border = cs.borderTopColor;
          if (el instanceof SVGElement) {
            if (cs.fill !== 'none') props.fill = cs.fill;
            if (cs.stroke !== 'none') props.stroke = cs.stroke;
          }

          const bad = Object.entries(props).filter(([, v]) => !isOk(v));
          if (bad.length > 0) {
            const owner = el.closest(
              '[aria-current],[aria-selected="true"],[data-selected],[aria-pressed="true"],[data-completed="true"]',
            );
            offenders.push({
              tag: el.tagName.toLowerCase(),
              text: el.textContent.trim().slice(0, 30),
              owner: owner
                ? `${owner.tagName.toLowerCase()}[${[...owner.attributes]
                    .filter((a) =>
                      /aria-current|aria-selected|data-selected|aria-pressed|data-completed|data-ui/.test(
                        a.name,
                      ),
                    )
                    .map((a) => `${a.name}=${a.value}`)
                    .join(' ')}]`
                : null,
              bad: Object.fromEntries(bad),
            });
          }
        }
        return { noneCount, offenders };
      });

    const routes = [
      '/today',
      '/settings/diary',
      '/targets',
      `/train/workout/${ACTIVE_WORKOUT_ID}`,
    ] as const;

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, forcedColors: 'active' });

      for (const route of routes) {
        await test.step(`forced-${colorScheme}: ${route}`, async () => {
          await page.goto(route);
          await expect(page.getByRole('main')).toBeVisible({ timeout: 15_000 });
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });

          if (route === '/today') {
            const activeItems = await page.evaluate(() =>
              [...document.querySelectorAll<HTMLElement>('[aria-current="page"]')]
                .filter((el) => {
                  const rect = el.getBoundingClientRect();
                  return rect.width > 0 && rect.height > 0;
                })
                .map((el) => {
                  const style = getComputedStyle(el);
                  return {
                    text: el.textContent.trim(),
                    forcedColorAdjust: style.forcedColorAdjust,
                    bg: style.backgroundColor,
                    color: style.color,
                  };
                }),
            );
            expect(activeItems.length).toBeGreaterThan(0);
            for (const item of activeItems) {
              expect(item.forcedColorAdjust, item.text).toBe('none');
              expect(item.bg, item.text).not.toBe('rgba(0, 0, 0, 0)');
              expect(item.color, item.text).not.toBe(item.bg);
            }
          }

          if (route === '/settings/diary') {
            await expect(page.getByRole('switch').first()).toBeVisible({ timeout: 15_000 });
          }

          if (route === '/targets') {
            await expect(page.getByRole('radio').first()).toBeVisible({ timeout: 15_000 });
          }

          if (route.startsWith('/train/workout/')) {
            await expect(
              page.locator('[data-ui="set-row"][data-completed="true"]').first(),
            ).toBeVisible({ timeout: 15_000 });
          }

          const audit = await auditForcedSubtrees();
          expect(audit.noneCount, `${route} (${colorScheme})`).toBeGreaterThan(0);
          expect(
            audit.offenders,
            `Non-system colours under forced-color-adjust: none on ${route} (${colorScheme})`,
          ).toEqual([]);
        });
      }
    }
  });

  test('ChartContainer redraws canvas grid pixels matching --chart-grid on OS media change and cross-tab storage write', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: 'light' });
    await seedRecords(page, buildSeededAppData());
    await page.goto('/progress');

    const canvas = page.locator('[data-ui="chart-canvas"] canvas').first();
    await expect(canvas).toBeVisible({ timeout: 20_000 });

    // 1. Initial Light theme: grid pixels match Light `--chart-grid` (#dde2e9).
    await expect
      .poll(async () => {
        const s = await sampleChartGridPixels(page);
        return (
          s.tokenGrid === LIGHT_CHART_GRID && s.lightGridPixels > 100 && s.darkGridPixels === 0
        );
      })
      .toBe(true);

    // 2. Live OS prefers-color-scheme switch to dark: grid pixels redraw in Dark `--chart-grid` (#262e3a).
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect
      .poll(async () => {
        const s = await sampleChartGridPixels(page);
        return s.tokenGrid === DARK_CHART_GRID && s.darkGridPixels > 100 && s.lightGridPixels === 0;
      })
      .toBe(true);

    // 3. Real second-tab `localStorage` write (triggers browser cross-tab `storage` event -> `initTheme`).
    const secondTab = await context.newPage();
    try {
      await secondTab.goto('/more');
      await expect(secondTab.getByRole('main')).toBeVisible();

      await secondTab.evaluate(() => {
        window.localStorage.setItem('castiron.theme', 'light');
      });
      await expect
        .poll(async () => {
          const s = await sampleChartGridPixels(page);
          return (
            s.tokenGrid === LIGHT_CHART_GRID && s.lightGridPixels > 100 && s.darkGridPixels === 0
          );
        })
        .toBe(true);

      await secondTab.evaluate(() => {
        window.localStorage.setItem('castiron.theme', 'dark');
      });
      await expect
        .poll(async () => {
          const s = await sampleChartGridPixels(page);
          return (
            s.tokenGrid === DARK_CHART_GRID && s.darkGridPixels > 100 && s.lightGridPixels === 0
          );
        })
        .toBe(true);
    } finally {
      await secondTab.close();
    }
  });

  test('Appearance control in Settings switches theme immediately, survives reload, syncs across tabs, and passes axe in both themes', async ({
    page,
    context,
  }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: 'light' });
    await seedRecords(page, buildSeededAppData());
    await page.goto('/settings/general');

    const group = page.getByRole('radiogroup', { name: 'Appearance' });
    await expect(group).toBeVisible({ timeout: 15_000 });
    await expect(group.getByRole('radio', { name: 'System' })).toBeChecked();
    // UI-theme nit N2: measurement unit & calendar radiogroups carry programmatic labels.
    for (const label of [
      'Weight & mass',
      'Height & body measurements',
      'Water & liquids',
      'Energy',
      'Week starts on',
    ]) {
      await expect(page.getByRole('radiogroup', { name: label })).toBeVisible();
    }
    // UI-theme nit N1: arrow key moves focus and selects immediately (APG radio pattern).
    await group.getByRole('radio', { name: 'System' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(group.getByRole('radio', { name: 'Light' })).toBeChecked();
    await page.keyboard.press('ArrowLeft');
    await expect(group.getByRole('radio', { name: 'System' })).toBeChecked();
    expect((await readThemeDom(page)).backgroundColor).toBe(LIGHT_CANVAS_RGB);
    await expectNoAxeViolations(page);

    // Choose Dark -> applies immediately and passes axe once CSS color transitions settle.
    const darkRadio = group.getByRole('radio', { name: 'Dark' });
    await darkRadio.click();
    await expect(darkRadio).toBeChecked();
    await expect.poll(async () => (await readThemeDom(page)).backgroundColor).toBe(DARK_CANVAS_RGB);
    await expect
      .poll(() => darkRadio.evaluate((el) => getComputedStyle(el).color))
      .toBe('rgb(241, 244, 248)');
    await page.waitForTimeout(200);
    expect((await readThemeDom(page)).dataTheme).toBe('dark');
    await expectNoAxeViolations(page);

    // Reload preserves Dark choice and dark rendering.
    await page.reload();
    await expect(page.getByRole('radiogroup', { name: 'Appearance' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole('radiogroup', { name: 'Appearance' }).getByRole('radio', { name: 'Dark' }),
    ).toBeChecked();
    expect((await readThemeDom(page)).backgroundColor).toBe(DARK_CANVAS_RGB);

    // Another tab changing castiron.theme updates Settings live.
    const secondTab = await context.newPage();
    try {
      await secondTab.goto('/more');
      await expect(secondTab.getByRole('main')).toBeVisible();
      await secondTab.evaluate(() => {
        window.localStorage.setItem('castiron.theme', 'light');
      });
      await expect(
        page.getByRole('radiogroup', { name: 'Appearance' }).getByRole('radio', { name: 'Light' }),
      ).toBeChecked();
      await expect
        .poll(async () => (await readThemeDom(page)).backgroundColor)
        .toBe(LIGHT_CANVAS_RGB);
    } finally {
      await secondTab.close();
    }
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`axe [${theme}]: Today, Check-in, Body, Targets, More, Settings, and shell overlays`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(axeTestTimeoutMs(browserName));
      await page.emulateMedia({ colorScheme: theme });
      await seedRecords(page, readyUser());

      await test.step('/today + Customize sheet + Sync popover', async () => {
        await page.goto('/today');
        await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await page.getByRole('button', { name: /Customize/i }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expectNoAxeViolations(page, MODAL_AXE);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();

        const syncBtn = page.getByRole('button', { name: /Sync status: Local only/i }).first();
        await syncBtn.click();
        await expect(page.getByRole('dialog', { name: /Sync status/i })).toBeVisible();
        await expectNoAxeViolations(page);
        await page.keyboard.press('Escape');
      });

      await test.step('/check-in', async () => {
        await page.goto('/check-in');
        await expect(page.getByRole('heading', { level: 1, name: /Weekly check-in/i })).toBeVisible(
          { timeout: 15_000 },
        );
        await expectNoAxeViolations(page);
      });

      await test.step('/body', async () => {
        await page.goto('/body');
        await expect(page.getByRole('heading', { level: 1, name: /^Body/ })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/targets', async () => {
        await page.goto('/targets');
        await expect(page.getByRole('heading', { level: 1, name: /^Targets/ })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/more and /settings', async () => {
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
      });

      const viewport = page.viewportSize();
      if (viewport && viewport.width >= 1024) {
        await test.step('Keyboard shortcuts & Command Palette dialogs', async () => {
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
        });
      }
    });

    test(`axe [${theme}]: Food diary, food detail sheet, Add food (search/quick), and barcode scanner`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(axeTestTimeoutMs(browserName));
      await page.emulateMedia({ colorScheme: theme });
      await seedRecords(page, buildSeededAppData());
      const today = localDay();
      const width = page.viewportSize()?.width ?? 1440;

      await test.step('/food/<day> and food entry detail sheet', async () => {
        await page.goto(`/food/${today}`);
        await expect(page.getByRole('heading', { level: 1, name: /^Food diary/ })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await page.getByRole('button', { name: new RegExp(`^Edit ${OATS.name}`) }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        await expectNoAxeViolations(page, MODAL_AXE);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toBeHidden();
      });

      await test.step('/food/<day>/add?tab=search', async () => {
        await page.goto(`/food/${today}/add?tab=search`);
        await expect(page.getByRole('searchbox', { name: 'Search foods' })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/food/<day>/add?tab=quick', async () => {
        await page.goto(`/food/${today}/add?tab=quick`);
        await expect(page.getByRole('form', { name: 'Quick add' })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/food/<day>/scan (manual barcode fallback without camera)', async () => {
        await page.goto(`/food/${today}/scan`);
        await expect(page.getByRole('textbox', { name: /barcode/i })).toBeVisible({
          timeout: 15_000,
        });
        // Scanner renders as a modal dialog from 1024px up and a full page below it.
        await expectNoAxeViolations(page, width >= 1024 ? MODAL_AXE : undefined);
      });
    });

    test(`axe [${theme}]: Train hub, logger + finish dialog, routines + editor, exercises + detail, programs, history`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(axeTestTimeoutMs(browserName));
      await page.emulateMedia({ colorScheme: theme });
      await seedRecords(page, buildSeededAppData());

      await test.step('/train', async () => {
        await page.goto('/train');
        await expect(page.getByRole('heading', { level: 1, name: /^Train/ })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/train/routines and /train/routines/new', async () => {
        await page.goto('/train/routines');
        await expect(page.getByRole('heading', { level: 1, name: /Routines/i })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await page.goto('/train/routines/new');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
        await expectNoAxeViolations(page);
      });

      await test.step('/train/exercises and exercise detail', async () => {
        await page.goto('/train/exercises');
        await expect(page.getByRole('heading', { level: 1, name: /Exercises/i })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await page.goto('/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip');
        await expect(
          page.getByRole('heading', { level: 1, name: /Barbell Bench Press/i }),
        ).toBeVisible({ timeout: 20_000 });
        await expectNoAxeViolations(page);
      });

      await test.step('/train/programs and /train/history', async () => {
        await page.goto('/train/programs');
        await expect(page.getByRole('heading', { level: 1, name: /Programs/i })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await page.goto('/train/history');
        await expect(page.getByRole('heading', { level: 1, name: /History/i })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);
      });

      await test.step('/train/workout/<id> and Finish dialog', async () => {
        await page.goto(`/train/workout/${ACTIVE_WORKOUT_ID}`);
        await expect(page.getByRole('heading', { level: 1, name: /Upper A/i })).toBeVisible({
          timeout: 15_000,
        });
        await expectNoAxeViolations(page);

        await finishWorkout(page);
        await expect(page.getByText('Workout complete')).toBeVisible({ timeout: 15_000 });
        await expectNoAxeViolations(page, MODAL_AXE);
      });
    });

    test(`axe [${theme}]: Progress overview and sub-tabs (Strength, Volume, Nutrition)`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(axeTestTimeoutMs(browserName));
      await page.emulateMedia({ colorScheme: theme });
      await seedRecords(page, buildSeededAppData());

      for (const route of [
        '/progress',
        '/progress/strength',
        '/progress/volume',
        '/progress/nutrition',
      ] as const) {
        await test.step(route, async () => {
          await page.goto(route);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 });
          await expectNoAxeViolations(page);
        });
      }
    });
  }

  for (const hc of [
    { name: 'Light HC', colorScheme: 'light' as const, expectedBg: 'rgb(255, 255, 255)' },
    { name: 'Dark HC', colorScheme: 'dark' as const, expectedBg: 'rgb(7, 9, 13)' },
  ]) {
    test(`axe clean on /today and Customize dialog in ${hc.name} (prefers-contrast: more)`, async ({
      page,
    }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: hc.colorScheme, contrast: 'more' });
      await seedRecords(page, buildSeededAppData());
      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
        timeout: 15_000,
      });
      expect((await readThemeDom(page)).backgroundColor).toBe(hc.expectedBg);
      await expectNoAxeViolations(page);

      await page.getByRole('button', { name: /Customize/i }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectNoAxeViolations(page, MODAL_AXE);
      await page.keyboard.press('Escape');
    });
  }
});
