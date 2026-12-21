import { devices, type Browser, type BrowserContextOptions } from '@playwright/test';
import { defaultConfig } from 'lighthouse';
import { expect, test } from '../support/test';
import { percentile, readDistManifestInfo, readHostLoad, writePerfJson } from './perf-utils';

/**
 * K98 — Report-only cold `/today` cards measurement (`npm run perf:today-cards`).
 *
 * Measures when each core Today card's real content (not skeleton) reaches the end of its
 * frame's main-thread rendering work (`rAF` + `MessageChannel`, before presentation) on a fresh
 * cold profile over applied CDP throttling matching `scripts/perf/lighthouse.ts`:
 *   - Case A (`A-cold`): 412x823 DSF 1.75 mobile + Lighthouse mobile UA, slow 4G (562.5 ms RTT,
 *     1474.56 Kbps down, 675 Kbps up), 4x CPU slowdown.
 *   - Case B (`B-cold`): iPhone 15 Pro viewport/DSF/UA, same slow 4G, 1x CPU.
 *
 * Inside the page (installed via `context.addInitScript`), records:
 *   - Per-frame `rAF` + `MessageChannel` timestamp for `<h1>` and each Today card.
 *   - Every `largest-contentful-paint` candidate (`startTime`, `size`, selector, text).
 *   - Every `longtask` entry (`startTime`, `duration`, blocking > 50 ms) and FCP-to-cards blocking.
 *
 * Report-only: no pass/fail budget and no effect on the release gate verdict.
 */

const RUNS_PER_CASE = Math.max(1, Number(process.env.TODAY_CARDS_RUNS ?? '3'));

/** Mobile user agent from the installed Lighthouse default config (Case A parity). */
const LIGHTHOUSE_MOBILE_UA =
  typeof defaultConfig.settings?.emulatedUserAgent === 'string'
    ? defaultConfig.settings.emulatedUserAgent
    : undefined;

/** DevTools applied throttling matching `scripts/perf/lighthouse.ts` `buildConfig`. */
const SLOW_4G = {
  requestLatencyMs: 562.5,
  downloadThroughputKbps: 1474.56,
  uploadThroughputKbps: 675,
  downloadBytesPerSec: Math.floor((1474.56 * 1024) / 8),
  uploadBytesPerSec: Math.floor((675 * 1024) / 8),
} as const;

const CARD_SPECS = [
  { id: 'nutrition', title: 'Nutrition' },
  { id: 'water', title: 'Water' },
  { id: 'training', title: "Today's workout" },
  { id: 'weightTrend', title: 'Weight trend' },
  { id: 'progress', title: 'Progress' },
] as const;

type CardId = (typeof CARD_SPECS)[number]['id'];
type FcpSource = 'paint-entry' | 'heading-fallback' | 'none';
type LcpSource = 'lcp-entry' | 'fcp-fallback';

interface LcpCandidateRecord {
  readonly startTimeMs: number;
  readonly renderTimeMs: number;
  readonly size: number;
  readonly tagName: string;
  readonly selector: string;
  readonly text: string;
}

interface LongTaskRecord {
  readonly startTimeMs: number;
  readonly durationMs: number;
  readonly blockingMs: number;
}

interface InPageCapture {
  readonly fcpMs: number | null;
  readonly headingPaintedMs: number | null;
  readonly cards: Record<CardId, number | null>;
  readonly lcpCandidates: readonly LcpCandidateRecord[];
  readonly longTasks: readonly LongTaskRecord[];
}

interface SingleColdRun {
  readonly run: number;
  readonly visitWallMs: number;
  readonly finalUrl: string;
  readonly fcpMs: number;
  readonly fcpSource: FcpSource;
  readonly lcpMs: number;
  readonly lcpSource: LcpSource;
  readonly lcpElement: string;
  readonly lcpIsHeading: boolean;
  readonly headingPaintedMs: number;
  readonly firstCardPaintedMs: number;
  readonly allCardsPaintedMs: number;
  readonly cardsPaintedMs: Record<CardId, number>;
  readonly blockingFcpToCardsMs: number;
  readonly totalLongTaskBlockingMs: number;
  readonly longTaskCount: number;
  readonly lcpCandidates: readonly LcpCandidateRecord[];
  readonly longTasks: readonly LongTaskRecord[];
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Number((sorted[mid] ?? 0).toFixed(2));
  return Number((((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2).toFixed(2));
}

function computeBlocking(
  longTasks: readonly LongTaskRecord[],
  fcpMs: number,
  endMs: number,
): { readonly blockingFcpToCardsMs: number; readonly totalBlockingMs: number } {
  let windowBlocking = 0;
  let total = 0;
  for (const t of longTasks) {
    total += t.blockingMs;
    const taskEnd = t.startTimeMs + t.durationMs;
    if (taskEnd > fcpMs && t.startTimeMs < endMs) {
      windowBlocking += t.blockingMs;
    }
  }
  return {
    blockingFcpToCardsMs: Number(windowBlocking.toFixed(2)),
    totalBlockingMs: Number(total.toFixed(2)),
  };
}

async function runSingleColdVisit(
  browser: Browser,
  baseURL: string | undefined,
  variant: 'A' | 'B',
  runIndex: number,
): Promise<SingleColdRun> {
  const visitStart = Date.now();
  const iphone = devices['iPhone 15 Pro'];
  const cpuRate = variant === 'A' ? 4 : 1;
  const contextOptions: BrowserContextOptions =
    variant === 'A'
      ? {
          ...(baseURL !== undefined ? { baseURL } : {}),
          viewport: { width: 412, height: 823 },
          deviceScaleFactor: 1.75,
          isMobile: true,
          hasTouch: true,
          ...(LIGHTHOUSE_MOBILE_UA !== undefined ? { userAgent: LIGHTHOUSE_MOBILE_UA } : {}),
          serviceWorkers: 'block',
        }
      : {
          ...(baseURL !== undefined ? { baseURL } : {}),
          viewport: iphone.viewport,
          deviceScaleFactor: iphone.deviceScaleFactor,
          isMobile: true,
          hasTouch: true,
          userAgent: iphone.userAgent,
          serviceWorkers: 'block',
        };

  const context = await browser.newContext(contextOptions);
  try {
    await context.addInitScript(
      (specs: readonly { readonly id: string; readonly title: string }[]) => {
        const w = window as unknown as {
          __k98?: {
            fcpMs: number | null;
            headingPaintedMs: number | null;
            cards: Record<string, number | null>;
            lcpCandidates: LcpCandidateRecord[];
            longTasks: LongTaskRecord[];
            allDone: boolean;
          };
        };

        const cards: Record<string, number | null> = {};
        const pendingRender: Record<string, boolean> = {};
        for (const s of specs) {
          cards[s.id] = null;
          pendingRender[s.id] = false;
        }
        let headingPending = false;

        const state = {
          fcpMs: null as number | null,
          headingPaintedMs: null as number | null,
          cards,
          lcpCandidates: [] as LcpCandidateRecord[],
          longTasks: [] as LongTaskRecord[],
          allDone: false,
        };
        w.__k98 = state;

        const describeElement = (el: Element | null): string => {
          if (!el) return '(detached)';
          const tag = el.tagName.toLowerCase();
          const cls =
            typeof el.className === 'string'
              ? el.className
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((c) => `.${c}`)
                  .join('')
              : '';
          const parent = el.parentElement ? `${el.parentElement.tagName.toLowerCase()} > ` : '';
          return `${parent}${tag}${cls}`;
        };

        const scheduleAfterFrame = (onRendered: (ms: number) => void) => {
          const ch = new MessageChannel();
          ch.port1.onmessage = () => {
            onRendered(Number(performance.now().toFixed(2)));
          };
          ch.port2.postMessage(null);
        };

        if (typeof PerformanceObserver !== 'undefined') {
          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                if (entry.name === 'first-contentful-paint' && state.fcpMs === null) {
                  state.fcpMs = Number(entry.startTime.toFixed(2));
                }
              }
            }).observe({ type: 'paint', buffered: true });
          } catch {
            // Paint observer unsupported
          }

          try {
            new PerformanceObserver((list) => {
              for (const raw of list.getEntries()) {
                const entry = raw as PerformanceEntry & {
                  renderTime?: number;
                  size?: number;
                  element?: Element | null;
                };
                const el = entry.element ?? null;
                state.lcpCandidates.push({
                  startTimeMs: Number(entry.startTime.toFixed(2)),
                  renderTimeMs: Number((entry.renderTime ?? entry.startTime).toFixed(2)),
                  size: Math.round(entry.size ?? 0),
                  tagName: el ? el.tagName.toLowerCase() : '(none)',
                  selector: describeElement(el),
                  text: (el?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60),
                });
              }
            }).observe({ type: 'largest-contentful-paint', buffered: true });
          } catch {
            // LCP observer unsupported
          }

          try {
            new PerformanceObserver((list) => {
              for (const entry of list.getEntries()) {
                const dur = Number(entry.duration.toFixed(2));
                state.longTasks.push({
                  startTimeMs: Number(entry.startTime.toFixed(2)),
                  durationMs: dur,
                  blockingMs: Number(Math.max(0, dur - 50).toFixed(2)),
                });
              }
            }).observe({ type: 'longtask', buffered: true });
          } catch {
            // Longtask observer unsupported
          }
        }

        const isVisible = (el: Element | null): el is Element => {
          if (!el) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        };

        const isCardReady = (title: string): boolean => {
          const sections = document.querySelectorAll('section[data-ui="card"]');
          for (const sec of sections) {
            if (!isVisible(sec)) continue;
            const h2 = sec.querySelector('h2');
            if (!h2 || h2.textContent.trim() !== title) continue;
            if (sec.querySelector('[role="status"]') !== null) return false;
            const bodies = sec.querySelectorAll('p, [role="meter"], button');
            for (const bodyEl of bodies) {
              if (isVisible(bodyEl)) return true;
            }
          }
          return false;
        };

        const tick = () => {
          if (state.headingPaintedMs === null && !headingPending) {
            const h1 = document.querySelector('h1');
            if (h1 && isVisible(h1) && h1.textContent.trim().length > 0) {
              headingPending = true;
              scheduleAfterFrame((ms) => {
                state.headingPaintedMs = ms;
              });
            }
          }

          let remaining = 0;
          for (const spec of specs) {
            if (state.cards[spec.id] !== null) continue;
            remaining += 1;
            if (!pendingRender[spec.id] && isCardReady(spec.title)) {
              pendingRender[spec.id] = true;
              scheduleAfterFrame((ms) => {
                state.cards[spec.id] = ms;
                if (specs.every((s) => state.cards[s.id] !== null)) {
                  state.allDone = true;
                }
              });
            }
          }

          if (remaining > 0 || state.headingPaintedMs === null) {
            requestAnimationFrame(tick);
          }
        };
        requestAnimationFrame(tick);
      },
      CARD_SPECS,
    );

    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: SLOW_4G.requestLatencyMs,
      downloadThroughput: SLOW_4G.downloadBytesPerSec,
      uploadThroughput: SLOW_4G.uploadBytesPerSec,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });

    await page.goto('/today', { waitUntil: 'domcontentloaded', timeout: 60_000 });
    try {
      await page.waitForFunction(
        () => {
          const w = window as unknown as {
            __k98?: { allDone: boolean; headingPaintedMs: number | null };
          };
          return Boolean(w.__k98?.allDone && w.__k98.headingPaintedMs !== null);
        },
        undefined,
        { timeout: 60_000 },
      );
    } catch (err) {
      const diag = await page
        .evaluate(() => {
          const w = window as unknown as {
            __k98?: { cards: Record<string, number | null>; headingPaintedMs: number | null };
          };
          return w.__k98
            ? { cards: { ...w.__k98.cards }, headingPaintedMs: w.__k98.headingPaintedMs }
            : null;
        })
        .catch(() => null);
      if (diag) {
        const missing = CARD_SPECS.filter((s) => diag.cards[s.id] === null).map((s) => s.id);
        if (missing.length > 0) {
          throw new Error(`K98: cards never ready: ${missing.join(', ')}`, { cause: err });
        }
        if (diag.headingPaintedMs === null) {
          throw new Error('K98: heading never ready', { cause: err });
        }
      }
      throw err;
    }
    // Allow any trailing paint/LCP/longtask entries after the last card renders to flush.
    await page.waitForTimeout(500);

    const capture = await page.evaluate(() => {
      const w = window as unknown as { __k98?: InPageCapture };
      if (!w.__k98) throw new Error('K98 init script state missing');
      return {
        fcpMs: w.__k98.fcpMs,
        headingPaintedMs: w.__k98.headingPaintedMs,
        cards: { ...w.__k98.cards },
        lcpCandidates: [...w.__k98.lcpCandidates],
        longTasks: [...w.__k98.longTasks],
      };
    });

    const missingAfter = CARD_SPECS.filter((s) => capture.cards[s.id] === null).map((s) => s.id);
    if (missingAfter.length > 0) {
      throw new Error(`K98: cards never ready: ${missingAfter.join(', ')}`);
    }

    const cardsPaintedMs = {} as Record<CardId, number>;
    for (const spec of CARD_SPECS) {
      cardsPaintedMs[spec.id] = capture.cards[spec.id] ?? 0;
    }
    const cardTimes = Object.values(cardsPaintedMs);
    const firstCardPaintedMs = Number(Math.min(...cardTimes).toFixed(2));
    const allCardsPaintedMs = Number(Math.max(...cardTimes).toFixed(2));

    let fcpMs: number;
    let fcpSource: FcpSource;
    if (capture.fcpMs !== null) {
      fcpMs = capture.fcpMs;
      fcpSource = 'paint-entry';
    } else if (capture.headingPaintedMs !== null) {
      fcpMs = capture.headingPaintedMs;
      fcpSource = 'heading-fallback';
    } else {
      fcpMs = 0;
      fcpSource = 'none';
    }

    const lastLcp = capture.lcpCandidates.at(-1);
    const lcpMs = lastLcp ? lastLcp.startTimeMs : fcpMs;
    const lcpSource: LcpSource = lastLcp ? 'lcp-entry' : 'fcp-fallback';
    const lcpElement = lastLcp ? `${lastLcp.selector} (${lastLcp.text})` : '(none)';
    const lcpIsHeading = lastLcp?.tagName === 'h1';
    const { blockingFcpToCardsMs, totalBlockingMs } = computeBlocking(
      capture.longTasks,
      fcpMs,
      allCardsPaintedMs,
    );

    return {
      run: runIndex,
      visitWallMs: Date.now() - visitStart,
      finalUrl: page.url(),
      fcpMs,
      fcpSource,
      lcpMs,
      lcpSource,
      lcpElement,
      lcpIsHeading,
      headingPaintedMs: capture.headingPaintedMs ?? fcpMs,
      firstCardPaintedMs,
      allCardsPaintedMs,
      cardsPaintedMs,
      blockingFcpToCardsMs,
      totalLongTaskBlockingMs: totalBlockingMs,
      longTaskCount: capture.longTasks.length,
      lcpCandidates: capture.lcpCandidates,
      longTasks: capture.longTasks,
    };
  } finally {
    await context.close();
  }
}

interface LcpRunFlag {
  readonly run: number;
  readonly lcpMs: number;
  readonly size: number;
  readonly lcpElement: string;
}

/**
 * Splits runs whose LCP was not the h1 into two groups: runs with an LCP entry naming another
 * element (`nonHeading`), and runs with no LCP entry at all (`noLcpEntry`, `lcpSource` is
 * `fcp-fallback`), which say nothing about which element painted largest (PERF-HARNESS N3).
 */
function partitionLcpRuns(runs: readonly SingleColdRun[]): {
  readonly nonHeading: readonly LcpRunFlag[];
  readonly noLcpEntry: readonly LcpRunFlag[];
} {
  const toFlag = (r: SingleColdRun): LcpRunFlag => ({
    run: r.run,
    lcpMs: r.lcpMs,
    size: r.lcpCandidates.at(-1)?.size ?? 0,
    lcpElement: r.lcpElement,
  });
  return {
    nonHeading: runs.filter((r) => r.lcpSource === 'lcp-entry' && !r.lcpIsHeading).map(toFlag),
    noLcpEntry: runs.filter((r) => r.lcpSource === 'fcp-fallback').map(toFlag),
  };
}

function summarizeCase(variant: 'A' | 'B', runs: readonly SingleColdRun[]) {
  const perCardMedian = {} as Record<CardId, number>;
  const perCardP95 = {} as Record<CardId, number>;
  for (const spec of CARD_SPECS) {
    const vals = runs.map((r) => r.cardsPaintedMs[spec.id]);
    perCardMedian[spec.id] = median(vals);
    perCardP95[spec.id] = percentile(vals, 95);
  }
  const mid = runs[Math.floor(runs.length / 2)] ?? runs[0];
  const { nonHeading: nonHeadingLcpRuns, noLcpEntry: noLcpEntryRuns } = partitionLcpRuns(runs);
  return {
    id: `${variant}-cold`,
    label:
      variant === 'A'
        ? 'Case A (412x823 mobile, applied CDP slow 4G, 4x CPU) — cold'
        : 'Case B (iPhone 15 Pro, applied CDP slow 4G, 1x CPU) — cold',
    cpuSlowdownMultiplier: variant === 'A' ? 4 : 1,
    runs,
    median: {
      visitWallMs: Math.round(median(runs.map((r) => r.visitWallMs))),
      fcpMs: median(runs.map((r) => r.fcpMs)),
      lcpMs: median(runs.map((r) => r.lcpMs)),
      headingPaintedMs: median(runs.map((r) => r.headingPaintedMs)),
      firstCardPaintedMs: median(runs.map((r) => r.firstCardPaintedMs)),
      allCardsPaintedMs: median(runs.map((r) => r.allCardsPaintedMs)),
      cardsPaintedMs: perCardMedian,
      blockingFcpToCardsMs: median(runs.map((r) => r.blockingFcpToCardsMs)),
      totalLongTaskBlockingMs: median(runs.map((r) => r.totalLongTaskBlockingMs)),
    },
    p95: {
      firstCardPaintedMs: percentile(
        runs.map((r) => r.firstCardPaintedMs),
        95,
      ),
      allCardsPaintedMs: percentile(
        runs.map((r) => r.allCardsPaintedMs),
        95,
      ),
      cardsPaintedMs: perCardP95,
    },
    lcpElement: mid?.lcpElement ?? '(none)',
    nonHeadingLcpCount: nonHeadingLcpRuns.length,
    nonHeadingLcpRuns,
    noLcpEntryCount: noLcpEntryRuns.length,
    noLcpEntryRuns,
  };
}

test.describe('K98 Cold /today cards paint (report-only)', () => {
  test('measures cold Today cards paint, LCP candidates, and long tasks on Case A and Case B', async ({
    browser,
    baseURL,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'CDP network/CPU throttling runs on Chromium only.');
    test.setTimeout(360_000);

    const loadStart = readHostLoad();
    const cases = [];

    for (const variant of ['A', 'B'] as const) {
      const runs: SingleColdRun[] = [];
      for (let i = 1; i <= RUNS_PER_CASE; i += 1) {
        runs.push(await runSingleColdVisit(browser, baseURL, variant, i));
      }
      cases.push(summarizeCase(variant, runs));
    }

    const loadEnd = readHostLoad();
    const outPath = writePerfJson('today-cards.json', {
      measuredAt: new Date().toISOString(),
      reportOnly: true,
      runsPerCase: RUNS_PER_CASE,
      throttling: {
        method: 'CDP Network.emulateNetworkConditions + Emulation.setCPUThrottlingRate',
        ...SLOW_4G,
        caseAUserAgent: LIGHTHOUSE_MOBILE_UA ?? '(chromium default)',
      },
      cardPaintMethod:
        'In-page init script: per-frame rAF check for card heading + body without ' +
        '[role="status"] skeleton, then MessageChannel task marking the end of that frame\'s ' +
        'main-thread rendering work, before presentation',
      blockingMetricNote:
        'blockingFcpToCardsMs sums long-task blocking (> 50 ms) overlapping [fcpMs, ' +
        'allCardsPaintedMs] (distinct from Lighthouse FCP-to-TTI TBT); totalLongTaskBlockingMs ' +
        'includes pre-FCP long tasks.',
      manifest: readDistManifestInfo(),
      loadStart,
      loadEnd,
      cases,
    });

    console.log(
      `[perf:today-cards] report-only, ${String(RUNS_PER_CASE)} runs/case, ` +
        `load=${String(loadStart.load1m)}->${String(loadEnd.load1m)} (${loadStart.statusLabel})`,
    );
    for (const c of cases) {
      const m = c.median;
      console.log(
        `  [${c.id}] FCP=${String(m.fcpMs)}ms | LCP=${String(m.lcpMs)}ms (${c.lcpElement}) | ` +
          `h1=${String(m.headingPaintedMs)}ms | firstCard=${String(m.firstCardPaintedMs)}ms | ` +
          `allCards=${String(m.allCardsPaintedMs)}ms | blocking=${String(m.blockingFcpToCardsMs)}ms ` +
          `(total=${String(m.totalLongTaskBlockingMs)}ms) | wall=${String(m.visitWallMs)}ms/visit`,
      );
      console.log(
        `    cards med (ms): nutrition=${String(m.cardsPaintedMs.nutrition)} ` +
          `water=${String(m.cardsPaintedMs.water)} training=${String(m.cardsPaintedMs.training)} ` +
          `weightTrend=${String(m.cardsPaintedMs.weightTrend)} progress=${String(m.cardsPaintedMs.progress)}`,
      );
      if (c.nonHeadingLcpCount > 0) {
        const desc = c.nonHeadingLcpRuns
          .map(
            (r) =>
              `run#${String(r.run)} ${String(r.lcpMs)}ms (${String(r.size)}px2) ${r.lcpElement}`,
          )
          .join('; ');
        console.log(
          `    FLAG [${c.id}]: ${String(c.nonHeadingLcpCount)}/${String(c.runs.length)} ` +
            `run(s) had non-h1 LCP: ${desc}`,
        );
      }
      if (c.noLcpEntryCount > 0) {
        const runList = c.noLcpEntryRuns.map((r) => `run#${String(r.run)}`).join(', ');
        console.log(
          `    NOTE [${c.id}]: ${String(c.noLcpEntryCount)}/${String(c.runs.length)} ` +
            `run(s) had no LCP entry (FCP fallback, not counted as non-h1): ${runList}`,
        );
      }
    }
    console.log(`  raw JSON: ${outPath}`);

    expect(cases).toHaveLength(2);
    for (const c of cases) {
      expect(c.runs).toHaveLength(RUNS_PER_CASE);
      expect(c.median.allCardsPaintedMs).toBeGreaterThan(0);
    }
  });
});
