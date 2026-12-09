import type { Locator, Page } from '@playwright/test';
import { A11Y_IDS } from '../a11y/helpers';
import {
  FIXTURE_OATS,
  SECTION_IDS,
  atLocalHour,
  localDay,
  makeDiaryEntry,
  returningSettings,
  seedJourney,
} from '../support/records';
import { expect, test } from '../support/test';
import { createTimingProbe, type ProbeSample } from './in-page-probe';
import { readDistManifestInfo, readHostLoad, summarizeSamples, writePerfJson } from './perf-utils';
import { bundleQ4QueriesEntry } from './queries-bundle';

/**
 * Q4 Deliverable 5 — Interaction latency on the heavy profile (`npm run perf:interactions`).
 *
 * Seeds B4a's two-year heavy profile (~15k diary entries, ~20k sets) plus an active workout and
 * recent food entries, then measures 20 runs each per project (`desktop-chromium`, `iphone-webkit`,
 * `desktop-webkit`) against the PRD §9 < 100 ms budget:
 *   1. Tick a set (+ IndexedDB persistence polled on a second IDB connection at 5 ms intervals)
 *   2. Log a recent food with `+`
 *   3. Switch tabs
 *   4. Open Add Food
 *   5. Open the WorkoutNumberPad (mobile viewport 390x844)
 *
 * Timing method (K97):
 * - In-page probe: capture-phase `pointerdown`/`click` `event.timeStamp` to the end of the first
 *   matching frame's main-thread rendering work (`rAF` + `MessageChannel` task), before off-thread
 *   presentation on screen, excluding Playwright IPC and `expect` polling. Fails loudly if the
 *   predicate never matches (no silent fallback to `legacyMs`).
 * - Every engine reports the in-page number as the verdict (top-level `p50Ms`/`p95Ms`; PERF-HARNESS
 *   m5). A slow interaction gives a slow sample: the probe waits as long as the spec's own waits.
 * - WebKit: records `legacyMs` (2nd rAF after Playwright `expect` resolves) alongside it.
 * - Chromium: records `inPageMs` (same numbers as the verdict) and, as a companion only, Event
 *   Timing `duration` (`PerformanceObserver({ type: 'event' })`) in `eventTimingMs`.
 *
 * Also runs on Chromium with 4x CPU throttling via CDP (informational, report-only).
 */

test.use({ serviceWorkers: 'block' });

const SEED_PAGE_URL = '/__e2e/q4-heavy-seed.html';
const SEED_SCRIPT_URL = '/__e2e/q4-heavy-seed.js';
const RUNS = 20;
const BUDGET_P95_MS = 100;
const IDB_POLL_INTERVAL_MS = 5;

async function seedHeavyPlusActive(page: Page, today: string): Promise<void> {
  const script = await bundleQ4QueriesEntry();

  await page.route(`**${SEED_SCRIPT_URL}`, (route) =>
    route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: script }),
  );
  await page.route(`**${SEED_PAGE_URL}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Heavy Seed</title></head><body><script src="${SEED_SCRIPT_URL}"></script></body></html>`,
    }),
  );
  await page.goto(SEED_PAGE_URL);
  await page.waitForFunction(() => 'castironQ4Queries' in window);
  await page.evaluate(() =>
    (
      window as unknown as { castironQ4Queries: { seedHeavyOnly: () => Promise<unknown> } }
    ).castironQ4Queries.seedHeavyOnly(),
  );

  // Overlay returning settings, a recent food logged today, and an active workout with an unchecked set.
  await seedJourney(page, {
    settings: [
      returningSettings({
        training: {
          effort: 'rir',
          autoStartRest: false,
          wakeLock: false,
          haptics: false,
          sound: false,
          weekStart: 1,
          readinessPrompt: false,
        },
      }),
    ],
    diaryEntries: [
      makeDiaryEntry(FIXTURE_OATS, {
        day: today,
        grams: 80,
        sectionId: SECTION_IDS.breakfast,
        loggedAt: atLocalHour(today, 8, 0),
      }),
    ],
    workouts: [
      {
        id: A11Y_IDS.activeWorkout,
        day: today,
        startedAt: atLocalHour(today, 9, 0),
        endedAt: null,
        status: 'active',
        name: 'Perf Heavy Session',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: { value: 80, unit: 'kg' },
        exercises: [
          {
            key: A11Y_IDS.activeSlot,
            exerciseId: A11Y_IDS.exerciseId,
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
      {
        id: A11Y_IDS.activeSet1,
        workoutId: A11Y_IDS.activeWorkout,
        exerciseKey: A11Y_IDS.activeSlot,
        exerciseId: A11Y_IDS.exerciseId,
        order: 1000,
        kind: 'working',
        weight: { value: 100, unit: 'kg' },
        reps: 8,
        rir: 2,
        rpe: null,
        durationSec: null,
        distance: null,
        side: null,
        completedAt: null,
        pain: false,
        note: '',
      },
    ],
  });
}

/** Opens a persistent second IndexedDB connection for set-persistence polling, then closes it after the loop. */
async function openSecondIdbConnection(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const w = window as unknown as { __q4Idb2?: IDBDatabase };
        w.__q4Idb2?.close();
        const openReq = indexedDB.open('castiron');
        openReq.onerror = () => {
          reject(openReq.error ?? new Error('idb open failed'));
        };
        openReq.onsuccess = () => {
          w.__q4Idb2 = openReq.result;
          resolve();
        };
      }),
  );
}

async function closeSecondIdbConnection(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __q4Idb2?: IDBDatabase };
    w.__q4Idb2?.close();
    delete w.__q4Idb2;
  });
}

/** Polls the second IndexedDB connection every `pollMs` until `sets[setId].completedAt` matches `expectCompleted`. */
async function pollSetPersistenceMs(
  page: Page,
  setId: string,
  expectCompleted: boolean,
  pollMs: number,
): Promise<number> {
  return page.evaluate(
    ({ id, wantCompleted, interval }) =>
      new Promise<number>((resolve, reject) => {
        const w = window as unknown as {
          __q4Idb2?: IDBDatabase;
          __q4Probe?: { eventTs: number | null };
        };
        const db = w.__q4Idb2;
        if (!db) {
          reject(new Error('Second IDB connection not open'));
          return;
        }
        const fallbackStart = performance.now();
        const deadline = fallbackStart + 25_000;
        const check = () => {
          const tx = db.transaction('sets', 'readonly');
          const getReq = tx.objectStore('sets').get(id);
          getReq.onsuccess = () => {
            const row = getReq.result as { completedAt?: number | null } | undefined;
            const isCompleted = row?.completedAt !== null && row?.completedAt !== undefined;
            if (isCompleted === wantCompleted) {
              const anchor = w.__q4Probe?.eventTs ?? fallbackStart;
              resolve(Number(Math.max(0, performance.now() - anchor).toFixed(2)));
              return;
            }
            if (performance.now() > deadline) {
              reject(
                new Error(`Timed out waiting for set ${id} completed=${String(wantCompleted)}`),
              );
              return;
            }
            window.setTimeout(check, interval);
          };
          getReq.onerror = () => {
            reject(getReq.error ?? new Error('idb get failed'));
          };
        };
        check();
      }),
    { id: setId, wantCompleted: expectCompleted, interval: pollMs },
  );
}

/** Counts non-deleted diary entries for `day` directly from IndexedDB. */
async function countDiaryEntriesForDay(page: Page, day: string): Promise<number> {
  return page.evaluate(
    (targetDay) =>
      new Promise<number>((resolve, reject) => {
        const openReq = indexedDB.open('castiron');
        openReq.onerror = () => {
          reject(openReq.error ?? new Error('idb open failed'));
        };
        openReq.onsuccess = () => {
          const db = openReq.result;
          const tx = db.transaction('diaryEntries', 'readonly');
          const req = tx.objectStore('diaryEntries').index('day').getAll(targetDay);
          req.onsuccess = () => {
            const rows = req.result as { deletedAt?: number | null }[];
            db.close();
            const active = rows.filter(
              (row) => row.deletedAt === null || row.deletedAt === undefined,
            );
            resolve(active.length);
          };
          req.onerror = () => {
            db.close();
            reject(req.error ?? new Error('idb getAll failed'));
          };
        };
      }),
    day,
  );
}

type SampleBlock = ReturnType<typeof summarizeSamples> & {
  readonly samplesMs: readonly number[];
};

type InteractionMetricResult = SampleBlock & {
  readonly inPageMs?: SampleBlock;
  readonly legacyMs?: SampleBlock;
  /** Chromium companion; `missingCount` = samples without an Event Timing entry. */
  readonly eventTimingMs?: SampleBlock & { readonly missingCount: number };
};

interface InteractionSuiteResult {
  readonly tickSet: InteractionMetricResult;
  readonly tickSetPersistIdb: SampleBlock & { readonly pollIntervalMs: number };
  readonly logRecentFood: InteractionMetricResult;
  readonly switchTabs: InteractionMetricResult;
  readonly openAddFood: InteractionMetricResult;
  readonly openNumberPad: InteractionMetricResult;
}

interface ResolvedProbeSample {
  readonly reportedMs: number;
  readonly inPageMs: number;
  readonly legacyMs: number;
  readonly eventTimingMs: number | null;
}

function requireInPageSample(interaction: string, sample: ProbeSample): ResolvedProbeSample {
  if (sample.inPageMs === null) {
    throw new Error(`in-page predicate ${sample.conditionKind} never matched for ${interaction}`);
  }
  return {
    reportedMs: sample.inPageMs,
    inPageMs: sample.inPageMs,
    legacyMs: sample.legacyMs,
    eventTimingMs: sample.eventTimingMs,
  };
}

function summarizeProbeSamples(
  samples: readonly ResolvedProbeSample[],
  browserName: string,
): InteractionMetricResult {
  const reported = samples.map((s) => s.reportedMs);
  if (browserName === 'chromium') {
    const inPage = samples.map((s) => s.inPageMs);
    const eventTiming = samples.flatMap((s) => (s.eventTimingMs === null ? [] : [s.eventTimingMs]));
    return {
      ...summarizeSamples(reported),
      samplesMs: reported,
      inPageMs: { ...summarizeSamples(inPage), samplesMs: inPage },
      eventTimingMs: {
        ...summarizeSamples(eventTiming),
        samplesMs: eventTiming,
        missingCount: samples.length - eventTiming.length,
      },
    };
  }
  const legacy = samples.map((s) => s.legacyMs);
  return {
    ...summarizeSamples(reported),
    samplesMs: reported,
    legacyMs: { ...summarizeSamples(legacy), samplesMs: legacy },
  };
}

async function runInteractionSuite(
  page: Page,
  browserName: string,
  today: string,
): Promise<InteractionSuiteResult> {
  const probe = createTimingProbe(page, browserName);

  // 1. Tick a set (+ IndexedDB persistence on a second connection) — 20 runs
  await page.goto(`/train/workout/${A11Y_IDS.activeWorkout}`, { waitUntil: 'domcontentloaded' });
  const firstSwitch = page
    .locator('[data-ui="set-row"]')
    .first()
    .locator('input[type="checkbox"]')
    .first();
  await firstSwitch.waitFor({ state: 'visible', timeout: 20_000 });
  // Ensure the switch starts unchecked before the 20 measured toggles
  if (await firstSwitch.isChecked()) {
    await firstSwitch.click();
    await expect(firstSwitch).not.toBeChecked();
  }

  const tickSetSamples: ResolvedProbeSample[] = [];
  const tickPersistSamples: number[] = [];
  await openSecondIdbConnection(page);
  try {
    for (let i = 0; i < RUNS; i += 1) {
      const wantChecked = i % 2 === 0;
      await probe.start({ kind: 'set-checkbox', checked: wantChecked });
      const clickPromise = firstSwitch.click();
      const persistPromise = pollSetPersistenceMs(
        page,
        A11Y_IDS.activeSet1,
        wantChecked,
        IDB_POLL_INTERVAL_MS,
      );
      await clickPromise;
      if (wantChecked) {
        await expect(firstSwitch).toBeChecked({ timeout: 20_000 });
      } else {
        await expect(firstSwitch).not.toBeChecked({ timeout: 20_000 });
      }
      const uiSample = requireInPageSample('tickSet', await probe.finish());
      const persistMs = await persistPromise;
      tickSetSamples.push(uiSample);
      tickPersistSamples.push(persistMs);
    }
  } finally {
    await closeSecondIdbConnection(page);
  }

  // 2. Log a recent food with `+` — 20 runs
  await page.goto(`/food/${today}/add?tab=recent`, { waitUntil: 'domcontentloaded' });
  const addFoodTabs = page.getByRole('tablist', { name: 'Ways to add food' });
  const recentTab = addFoodTabs.getByRole('tab', { name: 'Recent' });
  await expect(recentTab).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
  const recentPanel = page.getByRole('tabpanel', { name: 'Recent' });
  const plusBtn = recentPanel
    .getByRole('list', { name: 'Recent foods' })
    .getByRole('button', { name: /^Log .+ to /i })
    .first();
  await plusBtn.waitFor({ state: 'visible', timeout: 20_000 });
  const toasts = page.locator('[data-ui="toast"]');
  while ((await toasts.count()) > 0) {
    await toasts.first().getByRole('button', { name: 'Dismiss notification' }).click();
  }
  await expect(toasts).toHaveCount(0, { timeout: 5_000 });
  const entriesBefore = await countDiaryEntriesForDay(page, today);
  const logRecentSamples: ResolvedProbeSample[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    await probe.start({ kind: 'added-toast' });
    await plusBtn.click();
    await toasts.first().waitFor({ state: 'visible', timeout: 5_000 });
    logRecentSamples.push(requireInPageSample('logRecentFood', await probe.finish()));
    await expect(toasts.first()).toContainText(/^Added .+ to /i, { timeout: 5_000 });
    await toasts.first().getByRole('button', { name: 'Dismiss notification' }).click();
    await expect(toasts).toHaveCount(0, { timeout: 5_000 });
  }
  expect(await countDiaryEntriesForDay(page, today)).toBe(entriesBefore + RUNS);

  // 3. Switch tabs (Today <-> Train via primary navigation links) — 20 runs
  await page.goto('/today', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible', timeout: 20_000 });
  // Prime the /train lazy chunk once so we measure tab switching, not first-ever chunk download
  const primaryNav = page.getByRole('navigation', { name: /^(Primary|Bottom) navigation$/ });
  const navTrain = primaryNav.getByRole('link', { name: /^Train$/i }).first();
  const navToday = primaryNav.getByRole('link', { name: /^Today$/i }).first();
  await navTrain.click();
  await expect(page.locator('h1').first()).toContainText(/Train/i, { timeout: 15_000 });
  await navToday.click();
  await expect(page.locator('h1').first()).toContainText(/Today/i, { timeout: 15_000 });

  const switchTabSamples: ResolvedProbeSample[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const goTrain = i % 2 === 0;
    const link: Locator = goTrain ? navTrain : navToday;
    await probe.start({ kind: 'tab-heading', target: goTrain ? 'train' : 'today' });
    await link.click();
    await expect(page.locator('h1').first()).toContainText(goTrain ? /Train/i : /Today/i, {
      timeout: 10_000,
    });
    switchTabSamples.push(requireInPageSample('switchTabs', await probe.finish()));
  }

  // 4. Open Add Food (from /today -> Log food) — 20 runs (after priming lazy route once)
  await page.goto('/today', { waitUntil: 'domcontentloaded' });
  await page.locator('h1').first().waitFor({ state: 'visible', timeout: 15_000 });
  const openAddSamples: ResolvedProbeSample[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    const logFoodBtn = page
      .locator('main')
      .getByRole('button', { name: /^Log food$/i })
      .first();
    await logFoodBtn.waitFor({ state: 'visible', timeout: 15_000 });
    await probe.start({ kind: 'add-food-panel' });
    await logFoodBtn.click();
    await addFoodTabs.waitFor({ state: 'visible', timeout: 15_000 });
    openAddSamples.push(requireInPageSample('openAddFood', await probe.finish()));
    // Return to /today via nav link for the next run
    await navToday.click();
    await expect(page.locator('h1').first()).toContainText(/Today/i, { timeout: 10_000 });
    await expect(addFoodTabs).toBeHidden({ timeout: 5_000 });
  }

  // 5. Open the WorkoutNumberPad (mobile width 390x844 + coarse pointer so tapping weight cell opens the keypad) — 20 runs
  const origViewport = page.viewportSize();
  if (!origViewport || origViewport.width >= 1024) {
    await page.setViewportSize({ width: 390, height: 844 });
  }
  const alreadyCoarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  if (!alreadyCoarse) {
    // Desktop projects have pointer: fine; shim only `(pointer: coarse)` so WorkoutLoggerPage mounts
    // the docked WorkoutNumberPad on the same seeded heavy-profile IndexedDB database.
    await page.addInitScript(() => {
      const origMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = (query: string): MediaQueryList => {
        const res = origMatchMedia(query);
        if (query.replace(/\s+/g, '') !== '(pointer:coarse)') {
          return res;
        }
        return new Proxy(res, {
          get(target, prop) {
            if (prop === 'matches') return true;
            const value: unknown = Reflect.get(target, prop, target);
            return typeof value === 'function' ? (value.bind(target) as unknown) : value;
          },
        });
      };
    });
  }
  await page.goto(`/train/workout/${A11Y_IDS.activeWorkout}`, { waitUntil: 'domcontentloaded' });
  const weightCellBtn = page
    .locator('[data-ui="set-row"]')
    .first()
    .getByRole('button', { name: /weight/i })
    .first();
  await weightCellBtn.waitFor({ state: 'visible', timeout: 20_000 });
  const keypad = page.getByRole('group', { name: 'Set value keypad' });
  const hideKeypad = keypad.getByRole('button', { name: 'Hide keypad' });

  const openPadSamples: ResolvedProbeSample[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    await probe.start({ kind: 'number-pad' });
    await weightCellBtn.click();
    await keypad.waitFor({ state: 'visible', timeout: 10_000 });
    openPadSamples.push(requireInPageSample('openNumberPad', await probe.finish()));
    await hideKeypad.click();
    await keypad.waitFor({ state: 'hidden', timeout: 5_000 });
  }
  if (origViewport) {
    await page.setViewportSize(origViewport);
  }

  return {
    tickSet: summarizeProbeSamples(tickSetSamples, browserName),
    tickSetPersistIdb: {
      ...summarizeSamples(tickPersistSamples),
      pollIntervalMs: IDB_POLL_INTERVAL_MS,
      samplesMs: tickPersistSamples,
    },
    logRecentFood: summarizeProbeSamples(logRecentSamples, browserName),
    switchTabs: summarizeProbeSamples(switchTabSamples, browserName),
    openAddFood: summarizeProbeSamples(openAddSamples, browserName),
    openNumberPad: summarizeProbeSamples(openPadSamples, browserName),
  };
}

function logSummary(
  label: string,
  res: InteractionSuiteResult,
  load1m: number,
  loadLabel: string,
): void {
  console.log(`[perf:interactions ${label}] load=${String(load1m)} (${loadLabel})`);
  const rows: readonly [string, InteractionMetricResult | SampleBlock][] = [
    ['tickSet (UI)', res.tickSet],
    [`tickSet (IDB persist, poll ${String(IDB_POLL_INTERVAL_MS)}ms)`, res.tickSetPersistIdb],
    ['logRecentFood (+)', res.logRecentFood],
    ['switchTabs', res.switchTabs],
    ['openAddFood', res.openAddFood],
    ['openNumberPad', res.openNumberPad],
  ];
  for (const [name, stats] of rows) {
    const tag = stats.p95Ms < BUDGET_P95_MS ? 'PASS' : 'OVER';
    const eventTiming = 'eventTimingMs' in stats ? stats.eventTimingMs : undefined;
    const legacy = 'legacyMs' in stats ? stats.legacyMs : undefined;
    const alt = eventTiming
      ? ` | eventTiming p50=${eventTiming.p50Ms.toFixed(2)} p95=${eventTiming.p95Ms.toFixed(2)}` +
        (eventTiming.missingCount > 0 ? ` (${String(eventTiming.missingCount)} missing)` : '')
      : legacy
        ? ` | legacy p50=${legacy.p50Ms.toFixed(2)} p95=${legacy.p95Ms.toFixed(2)}`
        : '';
    console.log(
      `  [${tag}] ${name.padEnd(36)} p50=${stats.p50Ms.toFixed(2).padStart(6)}ms | ` +
        `p95=${stats.p95Ms.toFixed(2).padStart(6)}ms | max=${stats.maxMs.toFixed(2).padStart(6)}ms` +
        `${alt} (budget < ${String(BUDGET_P95_MS)}ms)`,
    );
  }
}

test.describe('Q4 Interaction latencies on heavy profile', () => {
  test('measures 5 interactions + set persistence (20 runs each) at 1x CPU', async ({
    page,
    browserName,
  }, testInfo) => {
    const project = testInfo.project.name;
    test.setTimeout(360_000);
    const today = localDay();
    await seedHeavyPlusActive(page, today);

    const loadStart = readHostLoad();
    const results = await runInteractionSuite(page, browserName, today);
    const loadEnd = readHostLoad();

    const p95s = [
      results.tickSet.p95Ms,
      results.tickSetPersistIdb.p95Ms,
      results.logRecentFood.p95Ms,
      results.switchTabs.p95Ms,
      results.openAddFood.p95Ms,
      results.openNumberPad.p95Ms,
    ];
    const allPass = p95s.every((v) => v < BUDGET_P95_MS);
    const verdict = loadStart.counted
      ? allPass
        ? 'PASS'
        : 'FAIL'
      : `loaded, report only (${allPass ? 'all within budget' : 'over budget'})`;

    const outPath = writePerfJson(`interactions-${project}.json`, {
      measuredAt: new Date().toISOString(),
      project,
      cpuThrottleRate: 1,
      timingMethod:
        browserName === 'chromium'
          ? 'end of matching frame main-thread rendering work (rAF + MessageChannel), before ' +
            'presentation (inPageMs = same; eventTimingMs = Event Timing duration, companion only)'
          : 'end of matching frame main-thread rendering work (rAF + MessageChannel), ' +
            'before presentation (legacyMs = event.timeStamp to 2nd rAF after Playwright expect)',
      manifest: readDistManifestInfo(),
      runsPerInteraction: RUNS,
      budgetP95Ms: BUDGET_P95_MS,
      idbPollIntervalMs: IDB_POLL_INTERVAL_MS,
      loadStart,
      loadEnd,
      verdict,
      results,
    });
    logSummary(project, results, loadStart.load1m, loadStart.statusLabel);
    console.log(`  raw JSON: ${outPath}`);

    expect(results.tickSet.count).toBe(RUNS);
  });

  test('measures 5 interactions + set persistence on Chromium at 4x CPU throttling (informational)', async ({
    page,
    context,
    browserName,
  }, testInfo) => {
    test.skip(browserName !== 'chromium', 'CDP 4x CPU throttling runs on Chromium only (Q4 spec).');
    test.setTimeout(420_000);
    const project = testInfo.project.name;
    const today = localDay();
    await seedHeavyPlusActive(page, today);

    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const loadStart = readHostLoad();
    let results: InteractionSuiteResult;
    try {
      results = await runInteractionSuite(page, browserName, today);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => undefined);
    }
    const loadEnd = readHostLoad();

    const outPath = writePerfJson(`interactions-${project}-4x.json`, {
      measuredAt: new Date().toISOString(),
      project,
      cpuThrottleRate: 4,
      reportOnly: true,
      timingMethod:
        'end of matching frame main-thread rendering work (rAF + MessageChannel), before ' +
        'presentation @ CDP 4x CPU throttle (inPageMs = same; eventTimingMs = Event Timing ' +
        'duration, companion only)',
      manifest: readDistManifestInfo(),
      runsPerInteraction: RUNS,
      budgetP95Ms: BUDGET_P95_MS,
      idbPollIntervalMs: IDB_POLL_INTERVAL_MS,
      loadStart,
      loadEnd,
      results,
    });
    logSummary(`${project} (4x CPU, info)`, results, loadStart.load1m, loadStart.statusLabel);
    console.log(`  raw JSON: ${outPath}`);

    expect(results.tickSet.count).toBe(RUNS);
  });
});
