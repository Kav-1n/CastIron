import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from '@playwright/test';
import { launch as launchChrome } from 'chrome-launcher';
import lighthouse, { type Config, type Flags } from 'lighthouse';

/**
 * Q4 Deliverable 1a — Lighthouse LCP & load metrics (`npm run perf:lcp`).
 *
 * Drives Playwright's Chromium via `chrome-launcher` against the production build served by the
 * Node server (`apps/server/src/node.ts`, identical env to `playwright.config.ts`). Runs two
 * configurations (A: Lighthouse default mobile slow-4G 4x CPU; B: iPhone 15 Pro viewport/DSF/UA
 * slow-4G 1x CPU), both cold (fresh profile) and warm (persistent profile seeded with Q1 helpers,
 * service worker active, `disableStorageReset: true`), 5 runs each, reporting medians and writing
 * raw JSON to `test-results/q4/lcp.json`.
 */

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = join(REPO_ROOT, 'test-results', 'q4');
const BUDGET_LCP_MS = 2_000;
const MAX_COUNTED_LOAD = 12;
const RUNS_PER_CASE = Math.max(1, Number(process.env.LH_RUNS ?? '5'));
function resolvePort(): number {
  const raw = process.env.LH_PORT ?? process.env.E2E_PORT;
  if (raw !== undefined && raw !== '') {
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
      throw new Error(`E2E_PORT/LH_PORT must be an integer from 1024 to 65535, got "${raw}"`);
    }
    return parsed;
  }
  return 4310 + (createHash('sha256').update(process.cwd()).digest().readUInt16BE(0) % 500);
}

const PORT = resolvePort();
const BASE_URL = `http://localhost:${String(PORT)}`;
const TARGET_URL = `${BASE_URL}/today`;

interface SingleRunMetrics {
  readonly run: number;
  readonly finalDisplayedUrl: string;
  readonly lcpMs: number;
  readonly fcpMs: number;
  readonly tbtMs: number;
  readonly cls: number;
  readonly lcpElement: string;
  readonly jsTransferBytes: number;
  readonly jsResourceBytes: number;
}

interface CaseSummary {
  readonly id: string;
  readonly label: string;
  readonly mode: 'cold' | 'warm';
  readonly cpuSlowdownMultiplier: number;
  readonly runs: readonly SingleRunMetrics[];
  readonly median: {
    readonly lcpMs: number;
    readonly fcpMs: number;
    readonly tbtMs: number;
    readonly cls: number;
    readonly jsTransferBytes: number;
    readonly jsResourceBytes: number;
  };
  readonly p95LcpMs: number;
  readonly lcpElement: string;
  readonly finalDisplayedUrl: string;
  readonly budgetLcpMs: number;
  readonly pass: boolean;
}

function readHostLoad() {
  const l1 = existsSync('/proc/loadavg')
    ? Number(readFileSync('/proc/loadavg', 'utf8').trim().split(/\s+/)[0] ?? 0)
    : (loadavg()[0] ?? 0);
  const cores = Math.max(1, availableParallelism());
  const counted = l1 <= MAX_COUNTED_LOAD;
  return {
    load1m: Number(l1.toFixed(2)),
    cores,
    loadPerCore: Number((l1 / cores).toFixed(2)),
    counted,
    statusLabel: counted ? ('counted' as const) : ('loaded, report only' as const),
  };
}

function readManifestSource(): { source: string; foodsCount: number; exercisesCount: number } {
  const p = join(REPO_ROOT, 'apps', 'web', 'dist', 'data', 'manifest.json');
  if (!existsSync(p)) return { source: 'missing', foodsCount: 0, exercisesCount: 0 };
  const parsed = JSON.parse(readFileSync(p, 'utf8')) as {
    source?: string;
    foods?: { count?: number };
    exercises?: { count?: number };
  };
  return {
    source: parsed.source ?? 'unknown',
    foodsCount: parsed.foods?.count ?? 0,
    exercisesCount: parsed.exercises?.count ?? 0,
  };
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return Number((sorted[rank - 1] ?? 0).toFixed(2));
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Number((sorted[mid] ?? 0).toFixed(2));
  return Number((((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2).toFixed(2));
}

async function startProductionServer(): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['apps/server/src/node.ts'], {
    cwd: REPO_ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(PORT),
      DB_PATH: ':memory:',
      PEPPER: 'ZTJlLXRlc3QtcGVwcGVyLW5vdC1hLXJlYWwta2V5ISE',
      WRAP_KEY: 'ZTJlLXRlc3Qtd3JhcC1rZXktbm90LWEtcmVhbC1rZXk',
      ORIGIN: BASE_URL,
      ENVIRONMENT: 'development',
      TRUSTED_PROXIES: '127.0.0.1,::1',
    },
  });

  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8');
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Node server exited early (${String(child.exitCode)}): ${stderr}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return child;
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill('SIGTERM');
  throw new Error(`Timed out waiting for ${BASE_URL}/api/health: ${stderr}`);
}

/**
 * Seeds an already-launched `chrome-launcher` Chromium instance over CDP using Q1's `seedJourney`
 * helper (`e2e/perf/seed-warm-profile.ts`) and loads `/today` so the Workbox service worker
 * installs, activates, and caches the app shell before Lighthouse's warm runs.
 */
function prepareWarmProfileOverCdp(cdpPort: number): void {
  const helperPath = join(REPO_ROOT, 'e2e', 'perf', 'seed-warm-profile.ts');
  execFileSync(process.execPath, [helperPath, BASE_URL, String(cdpPort)], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
}

function extractLcpElement(lhr: { audits: Record<string, { details?: unknown }> }): string {
  // Lighthouse 13+: `lcp-breakdown-insight` holds the LCP node in `details.items` (`type: 'node'`).
  // Earlier versions used `largest-contentful-paint-element`.
  const candidates = [
    lhr.audits['lcp-breakdown-insight']?.details,
    lhr.audits['largest-contentful-paint-element']?.details,
  ];
  for (const raw of candidates) {
    const details = raw as
      | {
          items?: readonly {
            type?: string;
            selector?: string;
            snippet?: string;
            nodeLabel?: string;
            items?: readonly {
              node?: { selector?: string; snippet?: string; nodeLabel?: string };
            }[];
            node?: { selector?: string; snippet?: string; nodeLabel?: string };
          }[];
        }
      | undefined;
    for (const item of details?.items ?? []) {
      const node = item.type === 'node' ? item : (item.node ?? item.items?.[0]?.node);
      if (node && (node.selector || node.nodeLabel || node.snippet)) {
        const label = (node.nodeLabel ?? node.snippet ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 60);
        return node.selector ? `${node.selector} (${label})` : label;
      }
    }
  }
  return '(unknown)';
}

function extractJsBytes(lhr: { audits: Record<string, { details?: unknown }> }): {
  transferBytes: number;
  resourceBytes: number;
} {
  const net = lhr.audits['network-requests']?.details as
    | {
        items?: readonly {
          resourceType?: string;
          transferSize?: number;
          resourceSize?: number;
        }[];
      }
    | undefined;
  let transferBytes = 0;
  let resourceBytes = 0;
  for (const item of net?.items ?? []) {
    if (item.resourceType === 'Script') {
      transferBytes += item.transferSize ?? 0;
      resourceBytes += item.resourceSize ?? 0;
    }
  }
  return { transferBytes, resourceBytes };
}

function buildConfig(variant: 'A' | 'B', mode: 'cold' | 'warm'): Config {
  const iphone = devices['iPhone 15 Pro'];
  const baseSettings =
    variant === 'A'
      ? {
          formFactor: 'mobile' as const,
          // Lighthouse default mobile profile: simulated slow 4G + 4x CPU slowdown (ARCH §16)
          throttlingMethod: 'simulate' as const,
          throttling: {
            rttMs: 150,
            throughputKbps: 1638.4,
            requestLatencyMs: 562.5,
            downloadThroughputKbps: 1474.56,
            uploadThroughputKbps: 675,
            cpuSlowdownMultiplier: 4,
          },
          screenEmulation: {
            mobile: true,
            width: 412,
            height: 823,
            deviceScaleFactor: 1.75,
            disabled: false,
          },
        }
      : {
          formFactor: 'mobile' as const,
          // PRD §9 wording: iPhone 15 Pro descriptor viewport/DSF/UA, same slow 4G, 1x CPU
          throttlingMethod: 'simulate' as const,
          throttling: {
            rttMs: 150,
            throughputKbps: 1638.4,
            requestLatencyMs: 562.5,
            downloadThroughputKbps: 1474.56,
            uploadThroughputKbps: 675,
            cpuSlowdownMultiplier: 1,
          },
          screenEmulation: {
            mobile: true,
            width: iphone.viewport.width,
            height: iphone.viewport.height,
            deviceScaleFactor: iphone.deviceScaleFactor,
            disabled: false,
          },
          emulatedUserAgent: iphone.userAgent,
        };

  return {
    extends: 'lighthouse:default',
    settings: {
      ...baseSettings,
      onlyCategories: ['performance'],
      disableStorageReset: mode === 'warm',
      skipAudits: ['bf-cache'],
    },
  };
}

async function waitForPidExit(pid: number, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function runCase(
  variant: 'A' | 'B',
  mode: 'cold' | 'warm',
  chromePath: string,
  warmChromePort: number,
): Promise<{
  summary: CaseSummary;
  lighthouseVersion: string;
  userAgent: string;
}> {
  const runs: SingleRunMetrics[] = [];
  let lhVersion = 'unknown';
  let hostUa = 'unknown';
  const config = buildConfig(variant, mode);
  const chromeFlags = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
  ];

  if (mode === 'warm') {
    for (let i = 1; i <= RUNS_PER_CASE; i += 1) {
      const flags: Flags = { port: warmChromePort, output: 'json', logLevel: 'error' };
      const runnerResult = await lighthouse(TARGET_URL, flags, config);
      if (!runnerResult?.lhr) {
        throw new Error(`Lighthouse returned empty LHR for ${variant}-warm run ${String(i)}`);
      }
      const { lhr } = runnerResult;
      lhVersion = lhr.lighthouseVersion;
      hostUa = lhr.environment.hostUserAgent;
      const js = extractJsBytes(lhr);
      runs.push({
        run: i,
        finalDisplayedUrl: lhr.finalDisplayedUrl,
        lcpMs: Number((lhr.audits['largest-contentful-paint']?.numericValue ?? 0).toFixed(2)),
        fcpMs: Number((lhr.audits['first-contentful-paint']?.numericValue ?? 0).toFixed(2)),
        tbtMs: Number((lhr.audits['total-blocking-time']?.numericValue ?? 0).toFixed(2)),
        cls: Number((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4)),
        lcpElement: extractLcpElement(lhr),
        jsTransferBytes: js.transferBytes,
        jsResourceBytes: js.resourceBytes,
      });
    }
  } else {
    for (let i = 1; i <= RUNS_PER_CASE; i += 1) {
      const tempColdDir = mkdtempSync(join(tmpdir(), 'castiron-lh-cold-'));
      const chrome = await launchChrome({
        chromePath,
        userDataDir: tempColdDir,
        chromeFlags,
      });
      try {
        const flags: Flags = { port: chrome.port, output: 'json', logLevel: 'error' };
        const runnerResult = await lighthouse(TARGET_URL, flags, config);
        if (!runnerResult?.lhr) {
          throw new Error(`Lighthouse returned empty LHR for ${variant}-cold run ${String(i)}`);
        }
        const { lhr } = runnerResult;
        lhVersion = lhr.lighthouseVersion;
        hostUa = lhr.environment.hostUserAgent;
        const js = extractJsBytes(lhr);
        runs.push({
          run: i,
          finalDisplayedUrl: lhr.finalDisplayedUrl,
          lcpMs: Number((lhr.audits['largest-contentful-paint']?.numericValue ?? 0).toFixed(2)),
          fcpMs: Number((lhr.audits['first-contentful-paint']?.numericValue ?? 0).toFixed(2)),
          tbtMs: Number((lhr.audits['total-blocking-time']?.numericValue ?? 0).toFixed(2)),
          cls: Number((lhr.audits['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4)),
          lcpElement: extractLcpElement(lhr),
          jsTransferBytes: js.transferBytes,
          jsResourceBytes: js.resourceBytes,
        });
      } finally {
        const pid = chrome.pid;
        chrome.kill();
        if (pid) await waitForPidExit(pid);
        rmSync(tempColdDir, { recursive: true, force: true });
      }
    }
  }

  const lcpValues = runs.map((r) => r.lcpMs);
  const med = {
    lcpMs: median(lcpValues),
    fcpMs: median(runs.map((r) => r.fcpMs)),
    tbtMs: median(runs.map((r) => r.tbtMs)),
    cls: median(runs.map((r) => r.cls)),
    jsTransferBytes: Math.round(median(runs.map((r) => r.jsTransferBytes))),
    jsResourceBytes: Math.round(median(runs.map((r) => r.jsResourceBytes))),
  };
  const midRun = runs[Math.floor(runs.length / 2)] ?? runs[0];

  const label =
    variant === 'A'
      ? `Config A (ARCH §16 mobile, slow 4G, 4x CPU) — ${mode}`
      : `Config B (PRD §9 iPhone 15 Pro, slow 4G, 1x CPU) — ${mode}`;

  return {
    lighthouseVersion: lhVersion,
    userAgent: hostUa,
    summary: {
      id: `${variant}-${mode}`,
      label,
      mode,
      cpuSlowdownMultiplier: variant === 'A' ? 4 : 1,
      runs,
      median: med,
      p95LcpMs: percentile(lcpValues, 95),
      lcpElement: midRun?.lcpElement ?? '(unknown)',
      finalDisplayedUrl: midRun?.finalDisplayedUrl ?? TARGET_URL,
      budgetLcpMs: BUDGET_LCP_MS,
      pass: med.lcpMs < BUDGET_LCP_MS,
    },
  };
}

async function main(): Promise<void> {
  const chromePath = chromium.executablePath();
  if (!existsSync(chromePath)) {
    throw new Error(`Playwright Chromium not found at ${chromePath}`);
  }
  const warmProfileDir = mkdtempSync(join(tmpdir(), 'castiron-lh-warm-'));
  let server: ChildProcess | null = null;
  let warmChrome: Awaited<ReturnType<typeof launchChrome>> | null = null;

  try {
    server = await startProductionServer();
    warmChrome = await launchChrome({
      chromePath,
      userDataDir: warmProfileDir,
      chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
    });
    prepareWarmProfileOverCdp(warmChrome.port);
    const loadStart = readHostLoad();
    const manifest = readManifestSource();

    const cases: CaseSummary[] = [];
    let lhVersion = 'unknown';
    let hostUa = 'unknown';

    for (const [variant, mode] of [
      ['A', 'cold'],
      ['A', 'warm'],
      ['B', 'cold'],
      ['B', 'warm'],
    ] as const) {
      const res = await runCase(variant, mode, chromePath, warmChrome.port);
      cases.push(res.summary);
      lhVersion = res.lighthouseVersion;
      hostUa = res.userAgent;
    }

    const loadEnd = readHostLoad();
    const peakLoad1m = Math.max(loadStart.load1m, loadEnd.load1m);
    const counted = peakLoad1m <= MAX_COUNTED_LOAD;
    const statusLabel = counted ? 'counted' : 'loaded, report only';
    const outName = process.env.LH_OUT_NAME ?? 'lcp.json';
    mkdirSync(OUT_DIR, { recursive: true });
    const outPath = join(OUT_DIR, outName);

    const payload = {
      measuredAt: new Date().toISOString(),
      targetUrl: TARGET_URL,
      runsPerCase: RUNS_PER_CASE,
      budgetLcpMs: BUDGET_LCP_MS,
      lighthouseVersion: lhVersion,
      chromeUserAgent: hostUa,
      chromePath,
      manifest,
      compressionNote:
        'Served by local Node entry (apps/server/src/node.ts) without HTTP gzip/Brotli transfer ' +
        'compression; Cloudflare Workers Static Assets compresses responses on the wire, so JS ' +
        'transfer bytes here reflect uncompressed payload sizes.',
      loadStart,
      loadEnd,
      loadPeak1m: peakLoad1m,
      counted,
      statusLabel,
      cases,
    };
    writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

    console.log(
      `Lighthouse LCP summary (Lighthouse ${lhVersion}, data source=${manifest.source}, ` +
        `${String(RUNS_PER_CASE)} runs/case, load=${String(loadStart.load1m)}->` +
        `${String(loadEnd.load1m)} peak=${String(peakLoad1m)} [${statusLabel}]):`,
    );
    for (const c of cases) {
      const status = counted ? (c.pass ? 'PASS' : 'FAIL') : c.pass ? 'LOADED/UNDER' : 'LOADED/OVER';
      const xferKb = (c.median.jsTransferBytes / 1024).toFixed(1);
      console.log(
        `  [${status}] ${c.id.padEnd(7)} | LCP med=${String(c.median.lcpMs).padStart(7)}ms ` +
          `(p95=${String(c.p95LcpMs)}ms) | FCP=${String(c.median.fcpMs)}ms | ` +
          `TBT=${String(c.median.tbtMs)}ms | CLS=${String(c.median.cls)} | ` +
          `JS=${xferKb}KB xfer | url=${c.finalDisplayedUrl} | el=${c.lcpElement}`,
      );
    }
    console.log(`Raw JSON written to ${outPath}`);
  } finally {
    if (warmChrome) {
      const pid = warmChrome.pid;
      warmChrome.kill();
      if (pid) await waitForPidExit(pid);
    }
    if (server) {
      server.kill('SIGTERM');
    }
    rmSync(warmProfileDir, { recursive: true, force: true });
  }
}

await main();
