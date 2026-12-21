import { writeFileSync } from 'node:fs';
import { summarizeSamples } from './perf-utils';
import type { Page } from '@playwright/test';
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


const K = process.env.K96C_OUT ?? '/tmp';
async function installEvtLog(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __evtLog?: unknown[]; __evtLogOn?: boolean };
    if (w.__evtLogOn) return;
    w.__evtLogOn = true;
    w.__evtLog = [];
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      window.addEventListener(type, (ev) => {
        w.__evtLog?.push({ type, ts: performance.timeOrigin + ev.timeStamp, at: performance.timeOrigin + performance.now() });
      }, { capture: true });
    }
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as PerformanceEventTiming[]) {
          if (!['pointerdown', 'pointerup', 'click'].includes(e.name)) continue;
          w.__evtLog?.push({ type: 'et:' + e.name, ts: performance.timeOrigin + e.startTime, ps: performance.timeOrigin + e.processingStart, pe: performance.timeOrigin + e.processingEnd, dur: e.duration });
        }
      }).observe({ type: 'event', buffered: false, durationThreshold: 0 } as PerformanceObserverInit);
    } catch { /* none */ }
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n instanceof HTMLElement && (n.matches('[data-ui="toast"]') || n.querySelector('[data-ui="toast"]'))) {
          w.__evtLog?.push({ type: 'toast-mounted', ts: performance.timeOrigin + performance.now() });
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}

async function runInteractionSuite(
  page: Page,
  browserName: string,
  today: string,
  tag: string,
): Promise<unknown> {
  const probe = createTimingProbe(page, browserName);
  const navAt = Date.now();
  await page.goto(`/train/workout/${A11Y_IDS.activeWorkout}`, { waitUntil: 'domcontentloaded' });
  const firstSwitch = page.locator('[data-ui="set-row"]').first().locator('input[type="checkbox"]').first();
  await firstSwitch.waitFor({ state: 'visible', timeout: 20_000 });
  const visibleAt = Date.now();
  if (await firstSwitch.isChecked()) {
    await firstSwitch.click();
    await expect(firstSwitch).not.toBeChecked();
  }
  const ticks: unknown[] = [];
  await openSecondIdbConnection(page);
  try {
    for (let i = 0; i < RUNS; i += 1) {
      const wantChecked = i % 2 === 0;
      await probe.start({ kind: 'set-checkbox', checked: wantChecked });
      const clickPromise = firstSwitch.click();
      const persistPromise = pollSetPersistenceMs(page, A11Y_IDS.activeSet1, wantChecked, IDB_POLL_INTERVAL_MS);
      await clickPromise;
      if (wantChecked) await expect(firstSwitch).toBeChecked({ timeout: 20_000 });
      else await expect(firstSwitch).not.toBeChecked({ timeout: 20_000 });
      const ev = await page.evaluate(() => {
        const p = (window as unknown as { __q4Probe?: { eventTs: number | null } }).__q4Probe;
        return p?.eventTs == null ? null : performance.timeOrigin + p.eventTs;
      });
      const uiSample = requireInPageSample('tickSet', await probe.finish());
      const persistMs = await persistPromise;
      ticks.push({ i, eventAbs: ev, persistMs, uiMs: uiSample.inPageMs, et: uiSample.eventTimingMs });
    }
  } finally {
    await closeSecondIdbConnection(page);
  }
  await page.goto(`/food/${today}/add?tab=recent`, { waitUntil: 'domcontentloaded' });
  const addFoodTabs = page.getByRole('tablist', { name: 'Ways to add food' });
  const recentTab = addFoodTabs.getByRole('tab', { name: 'Recent' });
  await expect(recentTab).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
  const recentPanel = page.getByRole('tabpanel', { name: 'Recent' });
  const plusBtn = recentPanel.getByRole('list', { name: 'Recent foods' }).getByRole('button', { name: /^Log .+ to /i }).first();
  await plusBtn.waitFor({ state: 'visible', timeout: 20_000 });
  const toasts = page.locator('[data-ui="toast"]');
  while ((await toasts.count()) > 0) {
    await toasts.first().getByRole('button', { name: 'Dismiss notification' }).click();
  }
  await installEvtLog(page);
  const logs: unknown[] = [];
  for (let i = 0; i < RUNS; i += 1) {
    await probe.start({ kind: 'added-toast' });
    await plusBtn.click();
    await toasts.first().waitFor({ state: 'visible', timeout: 5_000 });
    const ev = await page.evaluate(() => {
      const p = (window as unknown as { __q4Probe?: { eventTs: number | null } }).__q4Probe;
      return p?.eventTs == null ? null : performance.timeOrigin + p.eventTs;
    });
    const s = requireInPageSample('logRecentFood', await probe.finish());
    logs.push({ i, eventAbs: ev, inPageMs: s.inPageMs, et: s.eventTimingMs });
    await expect(toasts.first()).toContainText(/^Added .+ to /i, { timeout: 5_000 });
    await toasts.first().getByRole('button', { name: 'Dismiss notification' }).click();
    await expect(toasts).toHaveCount(0, { timeout: 5_000 });
  }
  await page.waitForTimeout(500);
  const dump = await page.evaluate(() => {
    const w = window as unknown as { __idbTrace?: unknown[]; __longTasks?: unknown[]; __evtLog?: unknown[] };
    return { idb: w.__idbTrace ?? [], longTasks: w.__longTasks ?? [], evt: w.__evtLog ?? [], timeOrigin: performance.timeOrigin };
  });
  const consoleCatalog = catalogLogs.splice(0);
  const out = { tag, browserName, navAt, visibleAt, ticks, logs, consoleCatalog, ...dump };
  writeFileSync(`${K}/trace-${tag}.json`, JSON.stringify(out));
  return out;
}
const catalogLogs: string[] = [];


test.describe('K96c probe', () => {
  test('1x', async ({ page, browserName }, testInfo) => {
    test.setTimeout(360_000);
    page.on('console', (m) => { const t = m.text(); if (/catalog/.test(t)) catalogLogs.push(Date.now() + ' ' + t); });
    const today = localDay();
    await seedHeavyPlusActive(page, today);
    await runInteractionSuite(page, browserName, today, `${testInfo.project.name}-1x-${process.env.K96C_TAG ?? ''}`);
  });
  test('4x', async ({ page, context, browserName }, testInfo) => {
    test.skip(browserName !== 'chromium', 'chromium only');
    test.setTimeout(420_000);
    const today = localDay();
    await seedHeavyPlusActive(page, today);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    try {
      await runInteractionSuite(page, browserName, today, `${testInfo.project.name}-4x-${process.env.K96C_TAG ?? ''}`);
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => undefined);
    }
  });
});
