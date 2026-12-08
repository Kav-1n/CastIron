import { randomUUID } from 'node:crypto';
import type { Browser, BrowserContext, CDPSession, Page, TestInfo } from '@playwright/test';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { lowIntakeDiary, readyUser, returningUser, weighIn } from './fixtures/checkin/data';
import { effectivePerfMode, parsePerfMode, startLoadSample } from './support/perf-budget';
import { seedRecords, type SeedRecordsInput } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

/**
 * UI-refresh Part A E2E suite:
 * - A5 Chromium CLS guard (< 0.05 median across 5 true-cold loads at 390x844 & 1440x900 in 6 states)
 * - A5 Stale notice-hint regression guard (dismiss -> Food -> Today: no empty grey box, no stacked gap)
 * - A4 Today header full title at 320/360/390/430 px + Customize button stability + 1200 px rail & 390 reorder
 * - A3 200%-text bottom tab bar at 390 & 320 px (zero label overlap/clipping, 44x44 targets) + forced-colours indicator
 * - A7/A8 TD-4 Weight sparkline & weekly training bars + data tables + Numbers-light
 * - Axe in light, dark, and forced colours on Today + Q1-BUG-1 ActiveWorkoutBar axe
 */

// Keep SW out so cold-load CLS measures real chunk loading consistently.
test.use({ serviceWorkers: 'block' });

function localDay(offset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function makeWeighIn(offset: number, kg: number) {
  const day = localDay(offset);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return {
    id: randomUUID(),
    kind: 'weight',
    day,
    loggedAt: new Date(y, m - 1, d, 7, 30).getTime(),
    measure: { value: kg, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  };
}

function makeDefaultSeed(overrides: { numbersLight?: boolean; equationSex?: 'male' | null } = {}) {
  const workoutId = randomUUID();
  const exerciseKey = randomUUID();
  const today = localDay(0);
  const now = Date.now();
  return {
    settings: [
      {
        id: SINGLETON_IDS.settings,
        ...structuredClone(SETTINGS_DEFAULTS),
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          ...structuredClone(SETTINGS_DEFAULTS.profile),
          equationSex: overrides.equationSex === undefined ? 'male' : overrides.equationSex,
          heightCm: 178,
          birthYearMonth: '1994-05',
          activity: 'moderate',
        },
        wellbeing: { numbersLight: overrides.numbersLight ?? false },
      },
    ],
    targets: [
      {
        id: SINGLETON_IDS.targets,
        mode: 'static',
        goal: 'maintain',
        rateKgPerWeek: 0,
        macroPreset: 'balanced',
        checkInWeekday: 0,
        waterMl: 2500,
        floorKcal: null,
        base: { energyKcal: 2400, proteinG: 165, carbsG: 270, fatG: 72, fiberG: 32 },
        dayOverrides: {},
      },
    ],
    bodyMetrics: [makeWeighIn(-14, 82.0), makeWeighIn(-7, 81.7), makeWeighIn(0, 81.4)],
    workouts: [
      {
        id: workoutId,
        day: today,
        name: 'Upper A',
        status: 'completed',
        startedAt: now - 3600_000,
        endedAt: now - 1200_000,
        notes: '',
        routineId: null,
        programId: null,
        programDayIndex: null,
        gymId: null,
        readiness: null,
      },
    ],
    sets: [
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 0,
        kind: 'warmup',
        loadKg: 60,
        reps: 8,
        rir: null,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 3300_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 1,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 3000_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 2,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 2,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 2700_000,
      },
      {
        id: randomUUID(),
        workoutId,
        exerciseId: 'fx:Barbell_Squat',
        exerciseKey,
        order: 3,
        kind: 'working',
        loadKg: 100,
        reps: 5,
        rir: 1,
        rpe: null,
        durationSec: null,
        distanceM: null,
        pain: false,
        completedAt: now - 2400_000,
      },
    ],
  };
}

function makeEmptySeed() {
  return {
    settings: [
      {
        id: SINGLETON_IDS.settings,
        ...structuredClone(SETTINGS_DEFAULTS),
        onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
        profile: {
          ...structuredClone(SETTINGS_DEFAULTS.profile),
          equationSex: 'male',
        },
      },
    ],
  };
}

function makeLowIntakeSeed(): SeedRecordsInput {
  return returningUser(
    { sex: 'female', targets: { mode: 'static' } },
    {
      bodyMetrics: [weighIn(localDay(-14), 70.0), weighIn(localDay(0), 69.5)],
      diaryEntries: [...lowIntakeDiary()],
    },
  );
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

type EffectivePerfMode = 'strict' | 'relaxed';

type FallbackKind = 'hints' | 'safety' | false;

interface ClsRunRecord {
  readonly cls: number;
  readonly fallback: FallbackKind;
}

interface GuardCellSummary {
  readonly mode: EffectivePerfMode;
  readonly loadPerCore: number;
  readonly status: 'evaluated' | 'skipped';
  readonly median: number | null;
  readonly validCount: number;
  readonly fallbackCount: number;
  readonly fallbackKinds: readonly Exclude<FallbackKind, false>[];
  readonly runs: readonly ClsRunRecord[];
  readonly worstShifts?: unknown;
}

const GUARD_STATES: readonly {
  readonly name: string;
  readonly seed: () => SeedRecordsInput;
  readonly expectNoticeText?: string;
}[] = [
  { name: 'default', seed: () => makeDefaultSeed() },
  {
    name: 'check-in-due',
    seed: () => readyUser(),
    expectNoticeText: 'Your weekly check-in is ready',
  },
  {
    name: 'low-intake',
    seed: () => makeLowIntakeSeed(),
    expectNoticeText: 'Checking in on your intake',
  },
];

const GUARD_VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '1440x900', width: 1440, height: 900 },
] as const;

async function runGuardedClsMatrix(options: {
  readonly browser: Browser;
  readonly baseURL: string | undefined;
  readonly testInfo: TestInfo;
  readonly label: string;
  readonly attachmentName: string;
  readonly logPrefix: string;
  readonly configureCdp: (cdp: CDPSession) => Promise<void>;
  readonly gotoTimeoutMs: number;
  readonly noticeTimeoutMs: number;
}): Promise<void> {
  const requested = parsePerfMode();
  const summary: Record<string, GuardCellSummary> = {};

  for (const vp of GUARD_VIEWPORTS) {
    for (const state of GUARD_STATES) {
      const key = `${vp.name}:${state.name}`;
      const sample = startLoadSample();
      const allRuns: ClsRunRecord[] = [];
      const validCls: number[] = [];
      let worstCls = -1;
      let worstShifts: unknown = undefined;
      const seeded = state.seed();

      while (validCls.length < 5 && allRuns.length < 10) {
        const context = await options.browser.newContext({
          ...(options.baseURL !== undefined ? { baseURL: options.baseURL } : {}),
          viewport: { width: vp.width, height: vp.height },
          serviceWorkers: 'block',
        });
        try {
          await installClsObserver(context);
          const page = await context.newPage();
          await seedRecords(page, seeded);
          const cdp = await context.newCDPSession(page);
          await cdp.send('Network.clearBrowserCache');
          await options.configureCdp(cdp);

          await page.goto('/today', { waitUntil: 'load', timeout: options.gotoTimeoutMs });
          await waitForTodaySettled(page, true);
          if (state.expectNoticeText) {
            await expect(page.getByText(state.expectNoticeText).first()).toBeVisible({
              timeout: options.noticeTimeoutMs,
            });
            await page.waitForTimeout(300);
          }
          const { cls, entries, fallback } = await page.evaluate(() => {
            const win = window as unknown as {
              __clsValue: number;
              __clsEntries: unknown[];
            };
            const hints = performance.getEntriesByName('castiron:hints-timeout').length > 0;
            const safety =
              performance.getEntriesByName('castiron:notice-safety-timeout').length > 0;
            const kind: FallbackKind = hints ? 'hints' : safety ? 'safety' : false;
            return {
              cls: win.__clsValue,
              entries: win.__clsEntries,
              fallback: kind,
            };
          });
          const rounded = Number(cls.toFixed(4));
          allRuns.push({ cls: rounded, fallback });
          if (fallback === false) {
            validCls.push(rounded);
            if (rounded > worstCls) {
              worstCls = rounded;
              worstShifts = entries;
            }
          } else if (worstCls < 0) {
            worstShifts = entries;
          }
        } finally {
          await context.close();
        }

        // In strict mode (requested or auto while host stays quiet), stop at 5 runs so any
        // fallback fails deterministically rather than retrying away a regression.
        const currentMode = effectivePerfMode(requested, sample.stop());
        if (currentMode === 'strict' && allRuns.length >= 5) break;
      }

      const peakLoad = Number(sample.stop().toFixed(2));
      const mode = effectivePerfMode(requested, peakLoad);
      const fallbackCount = allRuns.length - validCls.length;
      const fallbackKinds = [
        ...new Set(
          allRuns
            .map((r) => r.fallback)
            .filter((f): f is Exclude<FallbackKind, false> => f !== false),
        ),
      ];
      const kindsLabel = fallbackKinds.join(',');
      const skipped = mode === 'relaxed' && validCls.length < 3;
      const med = validCls.length > 0 ? Number(median(validCls).toFixed(4)) : null;

      if (mode === 'relaxed' && fallbackCount > 0) {
        options.testInfo.annotations.push({
          type: 'perf-fallback',
          description: `${options.label} ${key}: excluded ${String(fallbackCount)}/${String(allRuns.length)} fallback run(s) [${kindsLabel}] (load/core ${String(peakLoad)})`,
        });
      }
      if (skipped) {
        options.testInfo.annotations.push({
          type: 'perf-skipped',
          description: `${options.label} ${key}: skipped with only ${String(validCls.length)}/${String(allRuns.length)} valid run(s) [fallbacks: ${kindsLabel}] (load/core ${String(peakLoad)})`,
        });
      }

      summary[key] = {
        mode,
        loadPerCore: peakLoad,
        status: skipped ? 'skipped' : 'evaluated',
        median: med,
        validCount: validCls.length,
        fallbackCount,
        fallbackKinds,
        runs: allRuns,
        ...(worstCls > 0.05 || fallbackCount > 0 ? { worstShifts } : {}),
      };
    }
  }

  await options.testInfo.attach(options.attachmentName, {
    body: JSON.stringify(summary, null, 2),
    contentType: 'application/json',
  });
  console.log(options.logPrefix, JSON.stringify(summary));

  const entries = Object.entries(summary);
  for (const [key, result] of entries) {
    if (result.mode === 'strict') {
      expect(
        result.fallbackCount,
        `${options.label} strict mode had ${String(result.fallbackCount)} fallback run(s) [${result.fallbackKinds.join(',')}] for ${key} (load/core ${String(result.loadPerCore)}, runs: ${JSON.stringify(result.runs)})`,
      ).toBe(0);
    }
  }
  const allSkipped =
    entries.length > 0 && entries.every(([, result]) => result.status === 'skipped');
  const hintedEntries = entries.filter(([key]) => !key.endsWith(':default'));
  const allHintedSkipped =
    hintedEntries.length > 0 && hintedEntries.every(([, result]) => result.status === 'skipped');
  test.skip(
    allSkipped || allHintedSkipped,
    `${options.label}: ${allSkipped ? 'every cell' : 'every hinted cell'} was skipped (< 3 valid non-fallback runs each under host load); re-run on a quieter host or with E2E_PERF_MODE=strict`,
  );

  for (const [key, result] of entries) {
    if (result.status === 'skipped') continue;
    const valid = result.runs.filter((r) => r.fallback === false).map((r) => r.cls);
    expect(
      result.median ?? 1,
      `${options.label} CLS median for ${key} (mode=${result.mode}, load/core=${String(result.loadPerCore)}, valid=${valid.join(', ')})`,
    ).toBeLessThan(0.05);
    if (!key.endsWith(':default')) {
      for (const run of valid) {
        expect(
          run,
          `${options.label} CLS run for ${key} exceeded 0.1 (mode=${result.mode}, valid=${valid.join(', ')}, shifts=${JSON.stringify(result.worstShifts)})`,
        ).toBeLessThanOrEqual(0.1);
      }
    }
  }
}

async function installClsObserver(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const win = window as unknown as {
      __clsValue: number;
      __clsEntries: { value: number; startTime: number; nodes: string[] }[];
    };
    win.__clsValue = 0;
    win.__clsEntries = [];
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value?: number;
            hadRecentInput?: boolean;
            sources?: {
              node?: Node;
              previousRect: DOMRectReadOnly;
              currentRect: DOMRectReadOnly;
            }[];
          };
          if (!shift.hadRecentInput && typeof shift.value === 'number') {
            win.__clsValue += shift.value;
            win.__clsEntries.push({
              value: Number(shift.value.toFixed(4)),
              startTime: Math.round(shift.startTime),
              nodes: (shift.sources ?? []).map((s) => {
                const n = s.node;
                const label =
                  n instanceof Element
                    ? `${n.tagName}.${(n.getAttribute('class') ?? '').slice(0, 40)}|${n.textContent.slice(0, 30)}`
                    : String(n?.nodeName);
                return `${label} y${String(Math.round(s.previousRect.y))}->${String(Math.round(s.currentRect.y))}`;
              }),
            });
          }
        }
      });
      obs.observe({ type: 'layout-shift', buffered: true });
    } catch {
      // Non-Chromium engines do not support layout-shift.
    }
  });
}

async function waitForTodaySettled(page: Page, expectWeightCard: boolean): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId('nutrition-card')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'Water', exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    page.getByRole('heading', { level: 2, name: "Today's workout", exact: true }),
  ).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('today-progress')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('today-week-training-bars')).toBeVisible({ timeout: 15_000 });
  if (expectWeightCard) {
    await expect(
      page.getByRole('heading', { level: 2, name: 'Weight trend', exact: true }),
    ).toBeVisible({ timeout: 15_000 });
  }
  // Wait for two animation frames + font swap settlement.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void document.fonts.ready.then(() => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              setTimeout(resolve, 250);
            });
          });
        });
      }),
  );
}

test.describe('UI-refresh Part A — Today & Shell', () => {
  test('[A5] Today CLS stays under 0.05 (median of 5 true-cold loads) across 6 states at 390 and 1440', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(
      browser.browserType().name() !== 'chromium',
      'Layout Instability API (CLS) is Chromium-only',
    );
    test.setTimeout(360_000);

    const states: readonly {
      readonly name: string;
      readonly seed: SeedRecordsInput;
      readonly expectWeight: boolean;
      readonly expectNoticeText?: string;
    }[] = [
      { name: 'default', seed: makeDefaultSeed(), expectWeight: true },
      {
        name: 'numbers-light',
        seed: makeDefaultSeed({ numbersLight: true }),
        expectWeight: false,
      },
      {
        name: 'notice-due',
        seed: makeDefaultSeed({ equationSex: null }),
        expectWeight: true,
        expectNoticeText: 'Finish setting up targets',
      },
      {
        name: 'check-in-due',
        seed: readyUser(),
        expectWeight: true,
        expectNoticeText: 'Your weekly check-in is ready',
      },
      {
        name: 'low-intake',
        seed: makeLowIntakeSeed(),
        expectWeight: true,
        expectNoticeText: 'Checking in on your intake',
      },
      { name: 'empty', seed: makeEmptySeed(), expectWeight: true },
    ];

    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '1440x900', width: 1440, height: 900 },
    ] as const;

    const summary: Record<string, { median: number; fallbackCount: number; runs: ClsRunRecord[] }> =
      {};

    for (const vp of viewports) {
      for (const state of states) {
        const runs: ClsRunRecord[] = [];
        for (let i = 0; i < 5; i += 1) {
          const context = await browser.newContext({
            ...(baseURL !== undefined ? { baseURL } : {}),
            viewport: { width: vp.width, height: vp.height },
            serviceWorkers: 'block',
          });
          try {
            await installClsObserver(context);
            const page = await context.newPage();
            await seedRecords(page, state.seed);
            const cdp = await context.newCDPSession(page);
            await cdp.send('Network.clearBrowserCache');

            await page.goto('/today', { waitUntil: 'load' });
            await waitForTodaySettled(page, state.expectWeight);
            if (state.expectNoticeText) {
              await expect(page.getByText(state.expectNoticeText).first()).toBeVisible({
                timeout: 15_000,
              });
              await page.waitForTimeout(250);
            }
            const { cls, fallback } = await page.evaluate(() => {
              const hints = performance.getEntriesByName('castiron:hints-timeout').length > 0;
              const safety =
                performance.getEntriesByName('castiron:notice-safety-timeout').length > 0;
              const kind: FallbackKind = hints ? 'hints' : safety ? 'safety' : false;
              return {
                cls: (window as unknown as { __clsValue: number }).__clsValue,
                fallback: kind,
              };
            });
            runs.push({ cls: Number(cls.toFixed(4)), fallback });
          } finally {
            await context.close();
          }
        }

        const med = Number(median(runs.map((r) => r.cls)).toFixed(4));
        const fallbackCount = runs.filter((r) => r.fallback !== false).length;
        summary[`${vp.name}:${state.name}`] = { median: med, fallbackCount, runs };
      }
    }

    // Attach & log medians so the author note and reviewer have exact measurements.
    await testInfo.attach('cls-medians.json', {
      body: JSON.stringify(summary, null, 2),
      contentType: 'application/json',
    });
    console.log('CLS_MEDIANS:', JSON.stringify(summary));

    for (const [key, result] of Object.entries(summary)) {
      expect(
        result.median,
        `CLS median for ${key} (runs: ${JSON.stringify(result.runs)})`,
      ).toBeLessThan(0.05);
    }
  });

  test('[A5-throttled] Today CLS stays under 0.05 under 4x CPU throttling (median of 5 true-cold loads) for default, check-in due, and low intake', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(
      browser.browserType().name() !== 'chromium',
      'CDP Emulation.setCPUThrottlingRate and Layout Instability API are Chromium-only',
    );
    test.setTimeout(600_000);

    await runGuardedClsMatrix({
      browser,
      baseURL,
      testInfo,
      label: 'CPU 4x',
      attachmentName: 'cls-throttled-medians.json',
      logPrefix: 'CLS_THROTTLED_MEDIANS:',
      configureCdp: async (cdp) => {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      },
      gotoTimeoutMs: 60_000,
      noticeTimeoutMs: 30_000,
    });
  });

  test('[A5-network] Today CLS stays under 0.05 on slow network (150 ms RTT, 1.6 Mbps, true-cold) for default, check-in due, and low intake', async ({
    browser,
    baseURL,
  }, testInfo) => {
    test.skip(
      browser.browserType().name() !== 'chromium',
      'CDP Network.emulateNetworkConditions and Layout Instability API are Chromium-only',
    );
    test.setTimeout(600_000);

    await runGuardedClsMatrix({
      browser,
      baseURL,
      testInfo,
      label: 'r2slow',
      attachmentName: 'cls-network-medians.json',
      logPrefix: 'CLS_NETWORK_MEDIANS:',
      configureCdp: async (cdp) => {
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 150,
          downloadThroughput: (1.6 * 1024 * 1024) / 8,
          uploadThroughput: (750 * 1024) / 8,
        });
      },
      gotoTimeoutMs: 120_000,
      noticeTimeoutMs: 60_000,
    });
  });

  test('[A5] dismissing a hinted notice leaves no stale empty box or stacked gap on return to Today', async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(120_000);
    for (const vp of [
      { name: '390', width: 390, height: 844 },
      { name: '1440', width: 1440, height: 900 },
    ]) {
      const context = await browser.newContext({
        ...(baseURL !== undefined ? { baseURL } : {}),
        viewport: { width: vp.width, height: vp.height },
        serviceWorkers: 'block',
      });
      try {
        // Dismiss the iOS Safari install card so iphone-webkit isolates targets.setup cleanly.
        await context.addInitScript(() => {
          window.localStorage.setItem('castiron.install.dismissedUntil', '2099-12-31');
        });
        const page = await context.newPage();
        await seedRecords(page, makeDefaultSeed({ equationSex: null }));
        await page.goto('/today', { waitUntil: 'load' });
        await waitForTodaySettled(page, true);

        const banner = page.getByText('Finish setting up targets').first();
        await expect(banner).toBeVisible();
        await page.getByRole('button', { name: 'Dismiss' }).first().click();
        await expect(banner).toBeHidden();

        // Immediately after dismissal on the first mount: zero empty grey placeholders.
        const afterDismiss = await page.evaluate(() =>
          [...document.querySelectorAll('main div')]
            .filter(
              (d) =>
                !d.closest('[data-testid="today-week-training-bars"]') &&
                d.childElementCount === 0 &&
                d.textContent === '' &&
                d.getBoundingClientRect().height >= 100,
            )
            .map((d) => ({ cls: d.className, h: Math.round(d.getBoundingClientRect().height) })),
        );
        expect(afterDismiss, `empty placeholder after dismiss at ${vp.name}`).toEqual([]);

        // Navigate to Food, then back to Today in the same session: still zero stale empty boxes.
        const foodLink =
          vp.width < 1024
            ? page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('link', {
                name: 'Food',
                exact: true,
              })
            : page.getByRole('complementary', { name: 'Sidebar navigation' }).getByRole('link', {
                name: 'Food',
                exact: true,
              });
        await foodLink.first().click();
        await expect(page).toHaveURL(/\/food/);

        const todayLink =
          vp.width < 1024
            ? page.getByRole('navigation', { name: 'Bottom navigation' }).getByRole('link', {
                name: 'Today',
                exact: true,
              })
            : page.getByRole('complementary', { name: 'Sidebar navigation' }).getByRole('link', {
                name: 'Today',
                exact: true,
              });
        await todayLink.first().click();
        await waitForTodaySettled(page, true);

        const afterReturn = await page.evaluate(() =>
          [...document.querySelectorAll('main div')]
            .filter(
              (d) =>
                !d.closest('[data-testid="today-week-training-bars"]') &&
                d.childElementCount === 0 &&
                d.textContent === '' &&
                d.getBoundingClientRect().height >= 100,
            )
            .map((d) => ({ cls: d.className, h: Math.round(d.getBoundingClientRect().height) })),
        );
        expect(afterReturn, `stale empty box after Food -> Today at ${vp.name}`).toEqual([]);

        // Non-reserved empty notice wrappers must collapse (no 48 px stacked gap above Nutrition).
        const gapAboveNutrition = await page.evaluate(() => {
          const actions = document.querySelector('[aria-label="Quick actions"]');
          const nutritionCard = document
            .querySelector('[data-testid="nutrition-card"]')
            ?.closest('[data-ui="card"]');
          if (!actions || !nutritionCard) return -1;
          return Math.round(
            nutritionCard.getBoundingClientRect().top - actions.getBoundingClientRect().bottom,
          );
        });
        expect(
          gapAboveNutrition,
          `unexpected gap above Nutrition at ${vp.name}`,
        ).toBeGreaterThanOrEqual(12);
        expect(
          gapAboveNutrition,
          `stacked empty notice gap above Nutrition at ${vp.name}`,
        ).toBeLessThanOrEqual(28);
      } finally {
        await context.close();
      }
    }
  });

  test('[A4] desktop 1200 px rail layout, 1199 px & 390 px single user-ordered list, Customize reorder, and tab order', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedRecords(page, makeDefaultSeed());

    const visibleCardHeadings = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('main h2')]
          .filter(
            (h) => (h as HTMLElement).offsetParent !== null && !h.classList.contains('sr-only'),
          )
          .map((h) => ({
            text: h.textContent.trim(),
            y: Math.round(h.getBoundingClientRect().y + window.scrollY),
            x: Math.round(h.getBoundingClientRect().x),
          })),
      );

    // 1. Phone (390x844): no rail partition; Customize moves Weight trend above Nutrition visually & in DOM order.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await waitForTodaySettled(page, true);
    await expect(page.getByRole('complementary', { name: 'Body and progress' })).toHaveCount(0);

    await page.getByRole('button', { name: 'Customize', exact: true }).click();
    const sheet390 = page.getByRole('dialog', { name: 'Customize Today' });
    await expect(sheet390).toBeVisible();
    for (let i = 0; i < 6; i += 1) {
      const up = sheet390.getByRole('button', { name: 'Move Weight trend up' });
      if (await up.isDisabled()) break;
      await up.click();
    }
    await sheet390.getByRole('button', { name: 'Done' }).click();
    await expect(sheet390).toBeHidden();

    const phoneAfter = await visibleCardHeadings();
    const phoneNames = phoneAfter.map((h) => h.text);
    // Weight trend moved ahead of all main summary cards (any pinned iOS install notice stays above regular cards).
    expect(phoneNames.indexOf('Weight trend')).toBeGreaterThanOrEqual(0);
    expect(phoneNames.indexOf('Weight trend')).toBeLessThan(phoneNames.indexOf('Nutrition'));
    expect(phoneNames.indexOf('Weight trend')).toBeLessThan(phoneNames.indexOf('Water'));
    expect(phoneNames.indexOf('Weight trend')).toBeLessThan(phoneNames.indexOf("Today's workout"));
    // DOM/tab order matches top-to-bottom visual order on phone.
    for (let i = 1; i < phoneAfter.length; i += 1) {
      const prev = phoneAfter[i - 1];
      const curr = phoneAfter[i];
      if (!prev || !curr) continue;
      expect(curr.y).toBeGreaterThanOrEqual(prev.y);
    }

    // Reset Today card order before desktop checks.
    await page.getByRole('button', { name: 'Customize', exact: true }).click();
    const resetSheet = page.getByRole('dialog', { name: 'Customize Today' });
    await resetSheet.getByRole('button', { name: 'Reset default' }).click();
    await resetSheet.getByRole('button', { name: 'Done' }).click();
    await expect(resetSheet).toBeHidden();

    // 2. Desktop (1440x900): 2-column grid with <aside> right rail holding Weight trend & Progress.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole('complementary', { name: 'Body and progress' })).toBeVisible();

    const rail = page.getByRole('complementary', { name: 'Body and progress' });
    await expect(
      rail.getByRole('heading', { level: 2, name: 'Weight trend', exact: true }),
    ).toBeVisible();
    await expect(
      rail.getByRole('heading', { level: 2, name: 'Progress', exact: true }),
    ).toBeVisible();

    const nutritionBox = await page.getByTestId('nutrition-card').boundingBox();
    const railBox = await rail.boundingBox();
    if (!nutritionBox || !railBox) throw new Error('Missing nutrition or rail bounding box');
    expect(railBox.x).toBeGreaterThan(nutritionBox.x + 200);
    expect(railBox.width).toBeGreaterThanOrEqual(320);
    expect(railBox.width).toBeLessThanOrEqual(360);

    // 3. 1199x900: drops below 75rem rail breakpoint -> single column, no <aside> rail.
    await page.setViewportSize({ width: 1199, height: 900 });
    await expect(rail).toHaveCount(0);
    await expect
      .poll(async () => {
        const nb = await page.getByTestId('nutrition-card').boundingBox();
        const wb = await page.getByRole('region', { name: 'Weight trend' }).boundingBox();
        return nb && wb ? wb.y > nb.y + nb.height - 20 : false;
      })
      .toBe(true);

    // 4. Back at 1440x900: Customize reorders both main and rail regions, and tab order follows visual order.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(rail).toBeVisible();
    await page.getByRole('button', { name: 'Customize', exact: true }).click();
    const sheet1440 = page.getByRole('dialog', { name: 'Customize Today' });
    await expect(sheet1440).toBeVisible();
    await sheet1440.getByRole('button', { name: 'Move Water up' }).click();
    await sheet1440.getByRole('button', { name: 'Move Progress up' }).click();
    await sheet1440.getByRole('button', { name: 'Done' }).click();
    await expect(sheet1440).toBeHidden();

    const desktopAfter = await visibleCardHeadings();
    // Main column: Water moved ahead of Nutrition; Rail column: Progress moved ahead of Weight trend.
    const desktopNames = desktopAfter.map((h) => h.text);
    expect(desktopNames.indexOf('Water')).toBeLessThan(desktopNames.indexOf('Nutrition'));
    expect(desktopNames.indexOf('Progress')).toBeLessThan(desktopNames.indexOf('Weight trend'));
    // DOM/tab order visits main column first, then right rail.
    expect(desktopNames.indexOf("Today's workout")).toBeLessThan(desktopNames.indexOf('Progress'));
  });

  test('[A4] full Today h1 at 320/360/390/430 px and Customize button stays put across sync label changes', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());

    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/today');
      await waitForTodaySettled(page, true);

      const h1 = page.getByRole('heading', { level: 1, name: /^Today/ });
      const metrics = await h1.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        textOverflow: getComputedStyle(el).textOverflow,
        docOverflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(metrics.scrollWidth, `h1 clipped at ${width}px`).toBeLessThanOrEqual(
        metrics.clientWidth + 1,
      );
      expect(metrics.textOverflow).not.toBe('ellipsis');
      expect(metrics.docOverflow, `page horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }

    // At 390px, changing the SyncBadge label must not move the Customize button.
    await page.setViewportSize({ width: 390, height: 844 });
    const customize = page.getByRole('button', { name: 'Customize', exact: true });
    const syncBadge = page.getByRole('button', { name: /^Sync status:/ });
    await expect(syncBadge).toBeVisible();

    const before = await customize.boundingBox();
    if (!before) throw new Error('Missing Customize bounding box');

    // Simulate switching through longer sync labels directly on the badge text node.
    for (const label of ['Offline · 12 saved', 'Syncing…', 'Needs attention', 'Local only']) {
      await syncBadge.evaluate((btn, nextLabel) => {
        const span = btn.querySelector('span');
        if (span) span.textContent = nextLabel;
      }, label);
      const after = await customize.boundingBox();
      if (!after) throw new Error(`Missing Customize bounding box for ${label}`);
      expect(Math.abs(after.x - before.x), `Customize X moved for "${label}"`).toBeLessThanOrEqual(
        1,
      );
      expect(Math.abs(after.y - before.y), `Customize Y moved for "${label}"`).toBeLessThanOrEqual(
        1,
      );
    }
  });

  test('[A3] 200%-text bottom tab bar at 390 and 320 px has zero overlap, zero clipping, and 44x44 targets', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await seedRecords(page, makeEmptySeed());

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/today');
      await waitForTodaySettled(page, true);

      // Set root font size to 200% (32px).
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });

      const nav = page.getByRole('navigation', { name: 'Bottom navigation' });
      await expect(nav).toBeVisible();

      const tabNames = ['Today', 'Food', 'Train', 'Progress', 'More'];
      const boxes: { name: string; x: number; width: number; height: number }[] = [];

      for (const name of tabNames) {
        const tab = nav.getByRole('link', { name, exact: true });
        await expect(tab).toBeVisible();
        const info = await tab.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          const span = el.querySelector('span');
          const spanRect = span?.getBoundingClientRect();
          return {
            x: rect.x,
            width: rect.width,
            height: rect.height,
            labelClipped: span ? span.scrollWidth > span.clientWidth + 1 : false,
            spanWidth: spanRect?.width ?? 0,
          };
        });
        expect(info.width, `${name} target width at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(info.height, `${name} target height at ${width}px`).toBeGreaterThanOrEqual(44);
        expect(info.labelClipped, `${name} label clipped at ${width}px`).toBe(false);
        boxes.push({ name, x: info.x, width: info.width, height: info.height });
      }

      // Adjacent tabs must not overlap horizontally.
      for (let i = 1; i < boxes.length; i += 1) {
        const prev = boxes[i - 1];
        const curr = boxes[i];
        if (!prev || !curr) continue;
        expect(curr.x, `${prev.name} overlaps ${curr.name} at ${width}px`).toBeGreaterThanOrEqual(
          prev.x + prev.width - 1,
        );
      }

      // Page itself must not horizontally overflow (overflow stays contained inside the tab bar).
      const overflowInfo = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const wide =
          overflow > 0
            ? [...document.querySelectorAll('*')]
                .filter((el) => {
                  if (el.closest('nav[aria-label="Bottom navigation"]')) return false;
                  const r = el.getBoundingClientRect();
                  return r.right > window.innerWidth + 1 && r.width > 0;
                })
                .slice(0, 8)
                .map((el) => ({
                  tag: el.tagName,
                  cls: (el.getAttribute('class') ?? '').slice(0, 60),
                  txt: el.textContent.trim().slice(0, 30),
                  right: Math.round(el.getBoundingClientRect().right),
                }))
            : [];
        return { overflow, wide };
      });
      expect(
        overflowInfo.overflow,
        `page overflow at 200% text (${width}px): ${JSON.stringify(overflowInfo.wide)}`,
      ).toBeLessThanOrEqual(0);
    }
  });

  test('[A7/A8] TD-4 weight sparkline and weekly training bars render with tables, and Numbers-light hides weight', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');
    await waitForTodaySettled(page, true);

    // A7: Weight trend 30-day sparkline & disclosed data table (constant label + aria-pressed).
    const weightCard = page.getByRole('region', { name: 'Weight trend' });
    await expect(
      weightCard.getByRole('img', { name: /^Trend 81\.\d kg, down \d\.\d kg in 30 days$/ }),
    ).toBeVisible();
    const weightTableBtn = weightCard.getByRole('button', { name: 'Data table' });
    await expect(weightTableBtn).toHaveAttribute('aria-pressed', 'false');
    await weightTableBtn.click();
    await expect(weightTableBtn).toHaveAttribute('aria-pressed', 'true');
    const weightTable = weightCard.getByRole('table', { name: /weight trend data table/i });
    await expect(weightTable).toBeVisible();
    await expect(weightTable.getByRole('row')).toHaveCount(4); // header + 3 points

    // A8: Progress weekly training bars (3 working sets, warm-up excluded) & disclosed data table.
    const bars = page.getByTestId('today-week-training-bars');
    await expect(bars).toContainText('3 sets over 1 day this week');
    await bars.getByRole('button', { name: /show data table/i }).click();
    const barsTable = bars.getByRole('table', { name: /this week's training data table/i });
    await expect(barsTable).toBeVisible();
    await expect(barsTable.getByRole('row')).toHaveCount(8); // header + 7 days
    await expect(barsTable).toContainText('3 sets');

    // Numbers-light hides Weight trend completely while keeping training bars visible.
    await seedRecords(page, makeDefaultSeed({ numbersLight: true }));
    await page.goto('/today');
    await waitForTodaySettled(page, false);
    await expect(page.getByRole('heading', { level: 2, name: 'Weight trend' })).toHaveCount(0);
    await expect(page.getByTestId('today-week-training-bars')).toBeVisible();
  });

  test('[Axe] Today passes axe in light, dark, and forced colours', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeDefaultSeed());
    await page.setViewportSize({ width: 1440, height: 900 });

    // Light
    await page.emulateMedia({ colorScheme: 'light', forcedColors: 'none' });
    await page.goto('/today');
    await waitForTodaySettled(page, true);
    await expectNoAxeViolations(page);

    // Dark
    await page.emulateMedia({ colorScheme: 'dark', forcedColors: 'none' });
    await page.reload();
    await waitForTodaySettled(page, true);
    await expectNoAxeViolations(page);

    // Forced colours (Windows High Contrast emulation is Chromium-only; WebKit lacks dark ButtonFace).
    if (browserName === 'chromium') {
      await page.emulateMedia({ colorScheme: 'dark', forcedColors: 'active' });
      await page.reload();
      await waitForTodaySettled(page, true);
      await expectNoAxeViolations(page);

      // Phone bottom tab bar in forced colours: top 3 px indicator marks only the current tab.
      await page.setViewportSize({ width: 390, height: 844 });
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme, forcedColors: 'active' });
        await page.goto('/today');
        await waitForTodaySettled(page, true);
        await expectNoAxeViolations(page);

        const nav = page.getByRole('navigation', { name: 'Bottom navigation' });
        const tabBorders = await nav.getByRole('link').evaluateAll((els) =>
          els.map((el) => {
            const cs = getComputedStyle(el);
            return {
              current: el.getAttribute('aria-current') === 'page',
              borderTopColor: cs.borderTopColor,
              color: cs.color,
              bg: cs.backgroundColor,
            };
          }),
        );
        const currentTab = tabBorders.find((t) => t.current);
        const otherTabs = tabBorders.filter((t) => !t.current);
        expect(currentTab).toBeDefined();
        expect(otherTabs.length).toBeGreaterThan(0);
        for (const other of otherTabs) {
          expect(other.borderTopColor).not.toBe(currentTab?.borderTopColor);
          expect(other.borderTopColor).not.toBe(other.color);
        }
      }
    }
  });

  test('[Q1-BUG-1] ActiveWorkoutBar with running rest timer passes axe (WCAG 2.5.3 Label in Name)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, makeEmptySeed());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).first().click();
    await expect(page).toHaveURL(/\/train\/workout\/[0-9a-f-]+$/);

    // On the workout's own logger route with no rest timer, the floating bar is hidden at phone width too.
    await expect(page.getByRole('region', { name: 'Active workout and rest timer' })).toHaveCount(
      0,
    );

    // Add an exercise and complete Set 1 so the rest timer starts in ActiveWorkoutBar.
    await page.getByRole('button', { name: 'Add exercise' }).first().click();
    const picker = page.getByRole('dialog', { name: 'Add exercise' });
    await picker.getByRole('searchbox', { name: /Search exercises/i }).fill('Barbell Bench Press');
    await picker
      .getByRole('button', { name: /Barbell Bench Press/i })
      .first()
      .click();
    await page.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }).click();

    await expect(
      page.getByRole('button', { name: '−15s — Subtract 15 seconds from rest timer' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // Navigate to Today while the rest timer runs: the bar shows +15s and also passes axe.
    await page.goto('/today');
    await expect(
      page.getByRole('button', { name: '+15s — Add 15 seconds to rest timer' }),
    ).toBeVisible({ timeout: 15_000 });
    await expectNoAxeViolations(page);
  });
});
