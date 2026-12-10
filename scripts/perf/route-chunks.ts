import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  findHtmlEntryScripts,
  findStaticImports,
  parseChunkModulesReport,
  type ChunkGroupSpec,
  type ChunkModulesReport,
} from '../check-bundle.ts';

/**
 * Q4 Deliverable 2 + K100 — Lazy JS chunk & WASM inventory plus Today-cards static chain guard
 * (`npm run perf:chunks`).
 *
 * Scans `apps/web/dist/assets/` (and any `.wasm` emitted in `dist/`), separates initial-route JS
 * from lazy JS chunks using the same static-import traversal as `scripts/check-bundle.ts`, computes
 * raw and gzip-level-9 sizes, labels each chunk by route/feature from Vite's `chunk-modules.json`,
 * verifies the K100 Today-cards static chunk graph budgets (chain depth, lazy fan-out, isolation
 * from non-Today routes, acyclicity, and initial chunk count), prints a summary table, and writes
 * raw JSON to `test-results/q4/chunks.json`.
 */

/** Maximum static lazy import chain depth starting at `today-cards` (K100; measured 3). */
export const MAX_TODAY_CARDS_CHAIN_DEPTH = 4;

/** Maximum unique lazy JS chunks statically reachable from `today-cards` (K100; measured 5). */
export const MAX_TODAY_CARDS_LAZY_CHUNKS = 6;

/** Maximum initial-route JS chunks loaded before FCP (K100 + PERF-CHUNKS; measured 10). */
export const MAX_INITIAL_JS_CHUNKS = 12;

const TODAY_CARDS_CHUNK_RE = /^assets\/today-cards-[^/]+\.js$/;
const NOTICE_HINTS_CHUNK_RE = /^assets\/noticeHints-[\w-]+\.js$/;
const FORBIDDEN_SHELL_WIDGET_DEP_RE =
  /^assets\/(?:today-cards|today-shared|ui-surfaces|ui-controls|schema-zod)-[^/]+\.js$/;
const FORBIDDEN_LIGHT_ROUTE_DEP_RE =
  /^assets\/(?:today-cards|today-shared|ui-controls|schema-zod)-[^/]+\.js$/;
const FORBIDDEN_DOMAIN_DEP_RE = /^assets\/(?:today-cards|today-shared)-[^/]+\.js$/;
const FORBIDDEN_ENGINE_DEP_RE =
  /^assets\/(?:today-cards|today-shared|ui-surfaces|ui-controls)-[^/]+\.js$/;
const DYNAMIC_IMPORT_RE = /\bimport\(\s*[`"'](\.[^`"']+\.js)[`"']\s*\)/g;

/** Lazy leaf chunks that must stay strictly below `today-shared` with zero lazy static deps. */
export const LEAF_CHUNK_GROUPS: readonly string[] = ['ui-surfaces', 'ui-controls', 'schema-zod'];

export interface RequiredE2eAssetSpec {
  readonly name: string;
  readonly pattern: RegExp;
  readonly reason: string;
}

/** Built chunks and font assets that E2E specs explicitly route, abort, or wait for (K100). */
export const REQUIRED_E2E_ASSETS: readonly RequiredE2eAssetSpec[] = [
  {
    name: 'ActiveWorkoutSlot',
    pattern: /^assets\/ActiveWorkoutSlot-[\w-]+\.js$/,
    reason: 'e2e/chunk-unload.spec.ts',
  },
  {
    name: 'ActiveWorkoutBar',
    pattern: /^assets\/ActiveWorkoutBar-[\w-]+\.js$/,
    reason: 'e2e/visual/q3-1-extra.visual.ts',
  },
  { name: 'SyncBadge', pattern: /^assets\/SyncBadge-[\w-]+\.js$/, reason: 'e2e/shell.spec.ts' },
  {
    name: 'SidebarSyncBadge',
    pattern: /^assets\/SidebarSyncBadge-[\w-]+\.js$/,
    reason: 'e2e/shell.spec.ts',
  },
  {
    name: 'TodaySyncBadge',
    pattern: /^assets\/TodaySyncBadge-[\w-]+\.js$/,
    reason: 'e2e/shell.spec.ts',
  },
  { name: 'engine', pattern: /^assets\/engine-[\w-]+\.js$/, reason: 'e2e/sync.spec.ts' },
  {
    name: 'NutritionCard',
    pattern: /^assets\/NutritionCard-[\w-]+\.js$/,
    reason: 'e2e/chunk-recover.spec.ts',
  },
  {
    name: 'CheckInDueCard',
    pattern: /^assets\/CheckInDueCard-[\w-]+\.js$/,
    reason: 'e2e/visual/q3-1-extra.visual.ts',
  },
  {
    name: 'ProfileFields',
    pattern: /^assets\/ProfileFields-[\w-]+\.js$/,
    reason: 'e2e/onboarding-flow.spec.ts',
  },
  {
    name: 'ProgramOnboardingStep',
    pattern: /^assets\/ProgramOnboardingStep-[\w-]+\.js$/,
    reason: 'e2e/visual/body-states.visual.ts',
  },
  {
    name: 'WellbeingSettings',
    pattern: /^assets\/WellbeingSettings-[\w-]+\.js$/,
    reason: 'e2e/wellbeing-wellbeing.spec.ts',
  },
  { name: 'MoreHub', pattern: /^assets\/MoreHub-[\w-]+\.js$/, reason: 'e2e/route-error.spec.ts' },
  {
    name: 'MuscleMapCanvas',
    pattern: /^assets\/MuscleMapCanvas-[\w-]+\.js$/,
    reason: 'e2e/chunk-unload.spec.ts',
  },
  {
    name: 'ReadinessPromptSheet',
    pattern: /^assets\/ReadinessPromptSheet-[\w-]+\.js$/,
    reason: 'e2e/visual/train-states.visual.ts',
  },
  {
    name: 'DiaryPage',
    pattern: /^assets\/DiaryPage-[\w-]+\.js$/,
    reason: 'e2e/visual/food-states.visual.ts',
  },
  {
    name: 'noticeHints',
    pattern: /^assets\/noticeHints-[\w-]+\.js$/,
    reason: 'e2e/ui-refresh-today.spec.ts',
  },
  {
    name: 'figtree',
    pattern: /^assets\/figtree-[^/]+\.woff2$/,
    reason: 'e2e/chunk-recover.spec.ts',
  },
  {
    name: 'catalog',
    pattern: /^assets\/catalog(?:\.worker)?-[\w-]+\.js$/,
    reason: 'idle catalog loader',
  },
];

export interface ShellWidgetBudgetSpec {
  readonly name: string;
  readonly pattern: RegExp;
  /** Cap slightly above batch 17 extra-closure gzip size (bytes, gzip -9). */
  readonly maxExtraGzipBytes: number;
}

/**
 * Shell widgets mounted across routes: must stay light, never pull `today-shared` or `schema-zod`,
 * and stay under batch-17-derived extra-closure gzip caps (K100 fix round).
 */
export const SHELL_WIDGET_SPECS: readonly ShellWidgetBudgetSpec[] = [
  {
    name: 'ActiveWorkoutSlot',
    pattern: /^assets\/ActiveWorkoutSlot-[\w-]+\.js$/,
    // Measured 752 B (0.74 KiB); cap at 2.00 KiB (K100 fix round 2, m5).
    maxExtraGzipBytes: 2 * 1024,
  },
  {
    name: 'SyncBadge',
    pattern: /^assets\/SyncBadge-[\w-]+\.js$/,
    // Measured 2,551 B (2.49 KiB); cap at ~16% above measured.
    maxExtraGzipBytes: 2_970,
  },
  {
    name: 'SidebarSyncBadge',
    pattern: /^assets\/SidebarSyncBadge-[\w-]+\.js$/,
    // Measured 2,967 B (2.90 KiB); cap at ~16% above measured.
    maxExtraGzipBytes: 3_430,
  },
  {
    name: 'TodaySyncBadge',
    pattern: /^assets\/TodaySyncBadge-[\w-]+\.js$/,
    // Measured 2,998 B (2.93 KiB); cap at ~16% above measured.
    maxExtraGzipBytes: 3_482,
  },
];

export interface ShellWidgetClosureReport {
  readonly name: string;
  readonly chunk: string | null;
  readonly extraClosure: readonly string[];
  readonly extraGzipBytes: number;
  readonly maxExtraGzipBytes: number;
  readonly forbiddenDeps: readonly string[];
}

export interface RouteClosureBudgetSpec {
  readonly name: string;
  readonly pattern: RegExp;
  /** Lazy chunks this route/entry must never reach statically (minus initial JS). */
  readonly forbiddenDepPattern: RegExp;
  /** Cap on recursive static extra-closure gzip size (bytes, gzip -9, minus initial JS). */
  readonly maxExtraGzipBytes: number;
}

/**
 * Light routes and background entries guarded against pulling Today/feature domain chunks or
 * unnecessary UI/Zod closures (PERF-CHUNKS).
 */
export const ROUTE_CLOSURE_SPECS: readonly RouteClosureBudgetSpec[] = [
  {
    name: 'MoreHub',
    pattern: /^assets\/MoreHub-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_LIGHT_ROUTE_DEP_RE,
    // Measured 7.08 KB gzip (down from 118.89 KB on 587fd104); cap at 8.50 KB.
    maxExtraGzipBytes: 8_704,
  },
  {
    name: 'SettingsHost',
    pattern: /^assets\/SettingsHost-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_LIGHT_ROUTE_DEP_RE,
    // Measured 3.78 KB gzip (down from 115.60 KB on 587fd104); cap at 4.80 KB.
    maxExtraGzipBytes: 4_915,
  },
  {
    name: 'AboutPage',
    pattern: /^assets\/AboutPage-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_LIGHT_ROUTE_DEP_RE,
    // Measured 4.71 KB gzip (down from 116.54 KB on 587fd104); cap at 6.00 KB.
    maxExtraGzipBytes: 6_144,
  },
  {
    name: 'GeneralSettingsSection',
    pattern: /^assets\/GeneralSettingsSection-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_DOMAIN_DEP_RE,
    // Measured 67.53 KB gzip (down from 121.01 KB on 587fd104); cap at 78.00 KB.
    maxExtraGzipBytes: 79_872,
  },
  {
    name: 'PrivacySettingsSection',
    pattern: /^assets\/PrivacySettingsSection-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_DOMAIN_DEP_RE,
    // Measured 62.99 KB gzip (down from 116.42 KB on 587fd104); cap at 73.00 KB.
    maxExtraGzipBytes: 74_752,
  },
  {
    name: 'StorageSettingsSection',
    pattern: /^assets\/StorageSettingsSection-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_DOMAIN_DEP_RE,
    // Measured 62.72 KB gzip (down from 116.15 KB on 587fd104); cap at 73.00 KB.
    maxExtraGzipBytes: 74_752,
  },
  {
    name: 'LicensesPage',
    pattern: /^assets\/LicensesPage-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_DOMAIN_DEP_RE,
    // Measured 73.06 KB gzip (down from 126.46 KB on 587fd104); cap at 85.00 KB.
    maxExtraGzipBytes: 87_040,
  },
  {
    name: 'DiagnosticsPage',
    pattern: /^assets\/DiagnosticsPage-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_DOMAIN_DEP_RE,
    // Measured 137.26 KB gzip (down from 191.01 KB on 587fd104); cap at 158.00 KB.
    maxExtraGzipBytes: 161_792,
  },
  {
    name: 'engine',
    pattern: /^assets\/engine-[\w-]+\.js$/,
    forbiddenDepPattern: FORBIDDEN_ENGINE_DEP_RE,
    // Measured 60.25 KB gzip (down from ~115 KB on 587fd104); cap at 70.00 KB.
    maxExtraGzipBytes: 71_680,
  },
];

export interface RouteClosureReport {
  readonly name: string;
  readonly chunk: string | null;
  readonly extraClosure: readonly string[];
  readonly extraGzipBytes: number;
  readonly maxExtraGzipBytes: number;
  readonly forbiddenDeps: readonly string[];
}

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DIST_DIR = join(REPO_ROOT, 'apps', 'web', 'dist');
const INDEX_HTML = join(DIST_DIR, 'index.html');
const CHUNK_MODULES_JSON = join(REPO_ROOT, 'apps/web/node_modules/.vite/chunk-modules.json');
const OUT_DIR = join(REPO_ROOT, 'test-results', 'q4');

interface ChunkEntry {
  readonly file: string;
  readonly kind: 'lazy-js' | 'wasm';
  readonly routeOrFeature: string;
  readonly rawBytes: number;
  readonly gzipBytes: number;
  readonly moduleCount: number;
}

export interface TodayCardChunkGraph {
  readonly todayCardsChunk: string | null;
  readonly inInitialRoute: boolean;
  readonly staticImporters: readonly string[];
  readonly initialDynamicImporters: readonly string[];
  readonly lazyDynamicImporters: readonly string[];
  readonly dynamicChecked: boolean;
  readonly lazyChunks: readonly string[];
  readonly deepestChain: readonly string[];
  readonly deepestChainDepth: number;
  readonly cycles: readonly (readonly string[])[];
}

export interface TodayCardChunkGuardOptions {
  readonly maxChainDepth?: number;
  readonly maxLazyChunks?: number;
  readonly maxInitialJsChunks?: number;
}

/** Resolves relative static imports for each JS chunk path into a directed adjacency list. */
export function buildStaticImportGraph(
  chunks: readonly { readonly file: string; readonly code: string }[],
): ReadonlyMap<string, readonly string[]> {
  const known = new Set(chunks.map((c) => c.file));
  const edges = new Map<string, readonly string[]>();
  for (const { file, code } of chunks) {
    const dir = posix.dirname(file);
    const deps: string[] = [];
    const seen = new Set<string>();
    for (const specifier of findStaticImports(code)) {
      const target = posix.normalize(posix.join(dir, specifier));
      if (!known.has(target) || seen.has(target)) continue;
      seen.add(target);
      deps.push(target);
    }
    edges.set(file, deps);
  }
  return edges;
}

/** Extracts relative dynamic `import('./chunk.js')` specifiers from a built JS chunk. */
export function findDynamicImports(code: string): readonly string[] {
  const specs: string[] = [];
  for (const match of code.matchAll(DYNAMIC_IMPORT_RE)) {
    const spec = match[1];
    if (spec) specs.push(spec);
  }
  return specs;
}

/** Resolves relative dynamic imports for each JS chunk path into a directed adjacency list. */
export function buildDynamicImportGraph(
  chunks: readonly { readonly file: string; readonly code: string }[],
): ReadonlyMap<string, readonly string[]> {
  const known = new Set(chunks.map((c) => c.file));
  const edges = new Map<string, readonly string[]>();
  for (const { file, code } of chunks) {
    const dir = posix.dirname(file);
    const deps: string[] = [];
    const seen = new Set<string>();
    for (const specifier of findDynamicImports(code)) {
      const target = posix.normalize(posix.join(dir, specifier));
      if (!known.has(target) || seen.has(target)) continue;
      seen.add(target);
      deps.push(target);
    }
    edges.set(file, deps);
  }
  return edges;
}

/**
 * Analyzes the `today-cards` chunk in the static (and optional dynamic) import graph: verifies
 * isolation from other routes, direct dynamic import from an initial chunk with zero lazy-barrel
 * dynamic hops (`m4`), reachable lazy chunks, deepest static chain, and acyclicity.
 */
export function analyzeTodayCardChunkGraph(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
  dynamicEdges?: ReadonlyMap<string, readonly string[]>,
): TodayCardChunkGraph {
  const allChunks = [...edges.keys()].sort();
  const todayCardsChunk = allChunks.find((file) => TODAY_CARDS_CHUNK_RE.test(file)) ?? null;
  const dynamicChecked = dynamicEdges !== undefined;
  if (todayCardsChunk === null) {
    return {
      todayCardsChunk: null,
      inInitialRoute: false,
      staticImporters: [],
      initialDynamicImporters: [],
      lazyDynamicImporters: [],
      dynamicChecked,
      lazyChunks: [],
      deepestChain: [],
      deepestChainDepth: 0,
      cycles: [],
    };
  }

  const inInitialRoute = initialJs.has(todayCardsChunk);
  const staticImporters = allChunks.filter((file) =>
    (edges.get(file) ?? []).includes(todayCardsChunk),
  );
  const dynamicImporters = dynamicChecked
    ? [...dynamicEdges.keys()]
        .sort()
        .filter((file) => (dynamicEdges.get(file) ?? []).includes(todayCardsChunk))
    : [];
  const initialDynamicImporters = dynamicImporters.filter((file) => initialJs.has(file));
  // `noticeHints-*.js` prewarms hinted notice cards in parallel; it is not a route-entry hop.
  const lazyDynamicImporters = dynamicImporters.filter(
    (file) => !initialJs.has(file) && !NOTICE_HINTS_CHUNK_RE.test(file),
  );

  const lazySet = new Set<string>();
  const cycles: string[][] = [];
  const cycleKeys = new Set<string>();
  let deepestChain: string[] = [];

  function walk(node: string, path: readonly string[]): void {
    if (path.length > deepestChain.length) {
      deepestChain = [...path];
    }
    for (const dep of edges.get(node) ?? []) {
      if (initialJs.has(dep)) continue;
      const cycleStart = path.indexOf(dep);
      if (cycleStart !== -1) {
        const cycle = [...path.slice(cycleStart), dep];
        const key = cycle.join(' -> ');
        if (!cycleKeys.has(key)) {
          cycleKeys.add(key);
          cycles.push(cycle);
        }
        continue;
      }
      lazySet.add(dep);
      walk(dep, [...path, dep]);
    }
  }

  if (!inInitialRoute) {
    lazySet.add(todayCardsChunk);
    walk(todayCardsChunk, [todayCardsChunk]);
  }

  return {
    todayCardsChunk,
    inInitialRoute,
    staticImporters,
    initialDynamicImporters,
    lazyDynamicImporters,
    dynamicChecked,
    lazyChunks: [...lazySet].sort(),
    deepestChain,
    deepestChainDepth: deepestChain.length,
    cycles,
  };
}

/** Returns human-readable failure lines when the Today-cards static graph regresses (K100). */
export function checkTodayCardChunkGraph(
  graph: TodayCardChunkGraph,
  initialJsCount: number,
  options: TodayCardChunkGuardOptions = {},
): readonly string[] {
  const maxDepth = options.maxChainDepth ?? MAX_TODAY_CARDS_CHAIN_DEPTH;
  const maxLazy = options.maxLazyChunks ?? MAX_TODAY_CARDS_LAZY_CHUNKS;
  const maxInitial = options.maxInitialJsChunks ?? MAX_INITIAL_JS_CHUNKS;
  const failures: string[] = [];

  if (initialJsCount > maxInitial) {
    failures.push(
      `FAIL: Initial JS chunk count is ${String(initialJsCount)} (budget: ${String(maxInitial)}; K100).`,
    );
  }
  if (graph.todayCardsChunk === null) {
    failures.push(
      'FAIL: Missing dedicated `assets/today-cards-*.js` chunk (check codeSplitting.groups in vite.config.ts).',
    );
    return failures;
  }
  if (graph.inInitialRoute) {
    failures.push(
      `FAIL: ${graph.todayCardsChunk} leaked into the initial route (Today cards must stay lazy; K100).`,
    );
  }
  if (graph.staticImporters.length > 0) {
    failures.push(
      `FAIL: ${graph.todayCardsChunk} is statically imported by other chunk(s): ` +
        `${graph.staticImporters.join(', ')} (Today cards must only be loaded by /today; K100).`,
    );
  }
  if (graph.dynamicChecked && graph.initialDynamicImporters.length === 0) {
    failures.push(
      `FAIL: ${graph.todayCardsChunk} is not a direct dynamic import of any initial chunk ` +
        '(dynamic hop before today-cards; K100).',
    );
  }
  if (graph.dynamicChecked && graph.lazyDynamicImporters.length > 0) {
    failures.push(
      `FAIL: ${graph.todayCardsChunk} is dynamically imported via lazy hop chunk(s): ` +
        `${graph.lazyDynamicImporters.join(', ')} ` +
        '(Today cards must be imported directly from the initial route; K100).',
    );
  }
  if (graph.cycles.length > 0) {
    const formatted = graph.cycles.map((c) => c.join(' -> ')).join('; ');
    failures.push(`FAIL: Today-cards static import graph has cycle(s): ${formatted} (K100).`);
  }
  if (graph.deepestChainDepth > maxDepth) {
    failures.push(
      `FAIL: Today-cards lazy static chain depth is ${String(graph.deepestChainDepth)} ` +
        `(budget: ${String(maxDepth)}; chain: ${graph.deepestChain.join(' -> ')}; K100).`,
    );
  }
  if (graph.lazyChunks.length > maxLazy) {
    failures.push(
      `FAIL: Today-cards reaches ${String(graph.lazyChunks.length)} lazy JS chunks ` +
        `(budget: ${String(maxLazy)}; K100).`,
    );
  }
  return failures;
}

/** Checks that every E2E-routed/waited chunk or font asset exists in `dist/assets/`. */
export function checkRequiredE2eAssets(
  distRelFiles: readonly string[],
  specs: readonly RequiredE2eAssetSpec[] = REQUIRED_E2E_ASSETS,
): readonly string[] {
  const failures: string[] = [];
  for (const spec of specs) {
    if (!distRelFiles.some((file) => spec.pattern.test(file))) {
      failures.push(`FAIL: Missing E2E-referenced asset ${spec.name} (${spec.reason}; K100).`);
    }
  }
  return failures;
}

/** Computes the recursive static extra closure (minus initial JS) of each shell widget chunk. */
export function analyzeShellWidgetClosures(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
  gzipBytesByFile: ReadonlyMap<string, number>,
  specs: readonly ShellWidgetBudgetSpec[] = SHELL_WIDGET_SPECS,
): readonly ShellWidgetClosureReport[] {
  const allChunks = [...edges.keys()].sort();
  return specs.map((spec) => {
    const chunk = allChunks.find((file) => spec.pattern.test(file)) ?? null;
    if (chunk === null) {
      return {
        name: spec.name,
        chunk: null,
        extraClosure: [],
        extraGzipBytes: 0,
        maxExtraGzipBytes: spec.maxExtraGzipBytes,
        forbiddenDeps: [],
      };
    }
    const visited = new Set<string>();
    const queue: string[] = [chunk];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur || visited.has(cur) || initialJs.has(cur)) continue;
      visited.add(cur);
      for (const dep of edges.get(cur) ?? []) {
        if (!visited.has(dep) && !initialJs.has(dep)) queue.push(dep);
      }
    }
    const extraClosure = [...visited].sort();
    const extraGzipBytes = extraClosure.reduce(
      (sum, file) => sum + (gzipBytesByFile.get(file) ?? 0),
      0,
    );
    const forbiddenDeps = extraClosure.filter((file) => FORBIDDEN_SHELL_WIDGET_DEP_RE.test(file));
    return {
      name: spec.name,
      chunk,
      extraClosure,
      extraGzipBytes,
      maxExtraGzipBytes: spec.maxExtraGzipBytes,
      forbiddenDeps,
    };
  });
}

/** Fails if any shell widget chunk is missing, pulls `today-shared`/`schema-zod`, or exceeds cap. */
export function checkShellWidgetClosures(
  reports: readonly ShellWidgetClosureReport[],
): readonly string[] {
  const failures: string[] = [];
  for (const r of reports) {
    if (r.chunk === null) {
      failures.push(
        `FAIL: Shell widget ${r.name} has no dedicated chunk (was it merged into today-shared?; K100).`,
      );
      continue;
    }
    if (r.forbiddenDeps.length > 0) {
      failures.push(
        `FAIL: Shell widget ${r.name} (${r.chunk}) pulls forbidden chunk(s): ` +
          `${r.forbiddenDeps.join(', ')} (K100).`,
      );
    }
    if (r.extraGzipBytes > r.maxExtraGzipBytes) {
      failures.push(
        `FAIL: Shell widget ${r.name} extra closure is ${formatKb(r.extraGzipBytes)} gzip ` +
          `(cap: ${formatKb(r.maxExtraGzipBytes)}; chunks: ${r.extraClosure.join(', ')}; K100).`,
      );
    }
  }
  return failures;
}

/** Fails if `noticeHints-*.js` has any lazy static dependency (breaks 300 ms boot CLS race). */
export function checkNoticeHintsIsolation(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
): readonly string[] {
  const chunk = [...edges.keys()].find((file) => /^assets\/noticeHints-[\w-]+\.js$/.test(file));
  if (!chunk) return [];
  const lazyDeps = (edges.get(chunk) ?? []).filter((dep) => !initialJs.has(dep));
  if (lazyDeps.length === 0) return [];
  return [
    `FAIL: ${chunk} has lazy static import(s): ${lazyDeps.join(', ')} ` +
      '(noticeHints must stay zero-lazy-dep for the 300 ms boot CLS race; K100).',
  ];
}

/** Computes the recursive static extra closure (minus initial JS) of each guarded route/entry. */
export function analyzeRouteClosures(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
  gzipBytesByFile: ReadonlyMap<string, number>,
  specs: readonly RouteClosureBudgetSpec[] = ROUTE_CLOSURE_SPECS,
): readonly RouteClosureReport[] {
  const allChunks = [...edges.keys()].sort();
  return specs.map((spec) => {
    const chunk = allChunks.find((file) => spec.pattern.test(file)) ?? null;
    if (chunk === null) {
      return {
        name: spec.name,
        chunk: null,
        extraClosure: [],
        extraGzipBytes: 0,
        maxExtraGzipBytes: spec.maxExtraGzipBytes,
        forbiddenDeps: [],
      };
    }
    const visited = new Set<string>();
    const queue: string[] = [chunk];
    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur || visited.has(cur) || initialJs.has(cur)) continue;
      visited.add(cur);
      for (const dep of edges.get(cur) ?? []) {
        if (!visited.has(dep) && !initialJs.has(dep)) queue.push(dep);
      }
    }
    const extraClosure = [...visited].sort();
    const extraGzipBytes = extraClosure.reduce(
      (sum, file) => sum + (gzipBytesByFile.get(file) ?? 0),
      0,
    );
    const forbiddenDeps = extraClosure.filter((file) => spec.forbiddenDepPattern.test(file));
    return {
      name: spec.name,
      chunk,
      extraClosure,
      extraGzipBytes,
      maxExtraGzipBytes: spec.maxExtraGzipBytes,
      forbiddenDeps,
    };
  });
}

/** Fails if any guarded route/entry is missing, pulls a forbidden chunk, or exceeds its cap. */
export function checkRouteClosures(reports: readonly RouteClosureReport[]): readonly string[] {
  const failures: string[] = [];
  for (const r of reports) {
    if (r.chunk === null) {
      failures.push(
        `FAIL: Guarded route chunk ${r.name} is missing from dist/assets/ (PERF-CHUNKS).`,
      );
      continue;
    }
    if (r.forbiddenDeps.length > 0) {
      failures.push(
        `FAIL: Route ${r.name} (${r.chunk}) pulls forbidden chunk(s): ` +
          `${r.forbiddenDeps.join(', ')} (PERF-CHUNKS).`,
      );
    }
    if (r.extraGzipBytes > r.maxExtraGzipBytes) {
      failures.push(
        `FAIL: Route ${r.name} lazy closure is ${formatKb(r.extraGzipBytes)} gzip ` +
          `(cap: ${formatKb(r.maxExtraGzipBytes)}; chunks: ${r.extraClosure.join(', ')}; PERF-CHUNKS).`,
      );
    }
  }
  return failures;
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Fails if any declared lazy leaf chunk (`ui-surfaces`, `ui-controls`, `schema-zod`) is missing or
 * has a static import on another lazy chunk (keeps the lazy chunk DAG strictly acyclic).
 */
export function checkLeafGroupIsolation(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
  leafNames: readonly string[] = LEAF_CHUNK_GROUPS,
): readonly string[] {
  const allChunks = [...edges.keys()].sort();
  const failures: string[] = [];
  for (const name of leafNames) {
    const re = new RegExp(`^assets/${escapeRegexLiteral(name)}-[^/]+\\.m?js$`);
    const chunk = allChunks.find((file) => re.test(file)) ?? null;
    if (chunk === null) {
      failures.push(`FAIL: Missing leaf chunk assets/${name}-*.js (PERF-CHUNKS).`);
      continue;
    }
    if (initialJs.has(chunk)) {
      failures.push(`FAIL: Leaf lazy chunk ${chunk} leaked into the initial route (PERF-CHUNKS).`);
      continue;
    }
    const lazyDeps = (edges.get(chunk) ?? []).filter((dep) => !initialJs.has(dep));
    if (lazyDeps.length > 0) {
      failures.push(
        `FAIL: Leaf chunk ${chunk} has lazy static import(s): ${lazyDeps.join(', ')} ` +
          '(leaf groups must sit strictly at the bottom of the lazy DAG; PERF-CHUNKS).',
      );
    }
  }
  return failures;
}

/**
 * Expands top-level `|` alternations and unquantified non-capturing `(?:a|b)` groups into concrete
 * regex alternatives so every branch of a `codeSplitting.groups` pattern can be checked for dead
 * paths after a file rename or delete (PERF-CHUNKS).
 */
export function expandRegexAlternatives(pattern: string): readonly string[] {
  function readQuantifier(src: string, idx: number): [string, number] {
    const ch = src[idx];
    if (ch === '?' || ch === '*' || ch === '+') {
      const next = src[idx + 1] === '?' ? 2 : 1;
      return [src.slice(idx, idx + next), idx + next];
    }
    if (ch === '{') {
      const match = /^\{[0-9]+(?:,[0-9]*)?\}\??/.exec(src.slice(idx));
      if (match) return [match[0], idx + match[0].length];
    }
    return ['', idx];
  }

  function skipBalancedGroup(src: string, start: number): [string, number] {
    let depth = 1;
    let i = start + 1;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '[') {
        i += 1;
        if (src[i] === '^') i += 1;
        if (src[i] === ']') i += 1;
        while (i < src.length && src[i] !== ']') {
          i += src[i] === '\\' ? 2 : 1;
        }
        if (i >= src.length) throw new Error(`Unclosed character class in pattern: ${pattern}`);
        i += 1;
        continue;
      }
      if (c === '(') depth += 1;
      else if (c === ')') depth -= 1;
      i += 1;
    }
    if (depth !== 0) throw new Error(`Unclosed group in pattern: ${pattern}`);
    const [q, afterQ] = readQuantifier(src, i);
    return [src.slice(start, i) + q, afterQ];
  }

  function parseExpr(src: string, start: number): [string[], number] {
    const alts: string[] = [];
    let [seq, i] = parseSeq(src, start);
    alts.push(...seq);
    while (i < src.length && src[i] === '|') {
      [seq, i] = parseSeq(src, i + 1);
      alts.push(...seq);
    }
    return [alts, i];
  }

  function parseSeq(src: string, start: number): [string[], number] {
    let parts = [''];
    let i = start;
    while (i < src.length && src[i] !== '|' && src[i] !== ')') {
      const c = src[i];
      if (c === '\\') {
        if (i + 1 >= src.length) throw new Error(`Trailing backslash in pattern: ${pattern}`);
        const [q, afterQ] = readQuantifier(src, i + 2);
        const tok = src.slice(i, i + 2) + q;
        parts = parts.map((p) => p + tok);
        i = afterQ;
      } else if (c === '[') {
        let j = i + 1;
        if (src[j] === '^') j += 1;
        if (src[j] === ']') j += 1;
        while (j < src.length && src[j] !== ']') {
          j += src[j] === '\\' ? 2 : 1;
        }
        if (j >= src.length) throw new Error(`Unclosed character class in pattern: ${pattern}`);
        const [q, afterQ] = readQuantifier(src, j + 1);
        const tok = src.slice(i, j + 1) + q;
        parts = parts.map((p) => p + tok);
        i = afterQ;
      } else if (src.startsWith('(?:', i)) {
        const [sub, endIdx] = parseExpr(src, i + 3);
        if (src[endIdx] !== ')') throw new Error(`Unclosed (?:...) group in pattern: ${pattern}`);
        const [q, afterQ] = readQuantifier(src, endIdx + 1);
        if (q.length > 0) {
          const wrapped = `(?:${sub.join('|')})${q}`;
          parts = parts.map((p) => p + wrapped);
        } else {
          const next: string[] = [];
          for (const p of parts) {
            for (const s of sub) next.push(p + s);
          }
          parts = next;
        }
        i = afterQ;
      } else if (c === '(') {
        const [tok, nextIdx] = skipBalancedGroup(src, i);
        parts = parts.map((p) => p + tok);
        i = nextIdx;
      } else {
        const [q, afterQ] = readQuantifier(src, i + 1);
        const tok = src.slice(i, i + 1) + q;
        parts = parts.map((p) => p + tok);
        i = afterQ;
      }
    }
    return [parts, i];
  }

  const [alts, idx] = parseExpr(pattern, 0);
  if (idx !== pattern.length) {
    throw new Error(`Unexpected closing ")" at index ${String(idx)} in pattern: ${pattern}`);
  }
  return alts;
}

/**
 * Verifies that every expanded regex alternative in `codeSplitting.groups` still matches at least
 * one module inside its target `assets/<name>-*.js` chunk (catches silent file renames, deletes,
 * wrong extensions, and patterns shadowed by an earlier group; PERF-CHUNKS).
 */
export function checkChunkGroupPatterns(
  report: ChunkModulesReport | null,
  groupsOverride?: readonly ChunkGroupSpec[],
): readonly string[] {
  if (report === null) {
    return [
      'FAIL: chunk-modules.json is missing; rebuild with "npm run build" so chunk-group ' +
        'patterns can be verified (PERF-CHUNKS).',
    ];
  }
  const groups = groupsOverride ?? report.groups;
  if (!groups || groups.length === 0) {
    return [
      'FAIL: chunk-modules.json has no codeSplitting groups; rebuild with the updated ' +
        'castiron:chunk-modules plugin (PERF-CHUNKS).',
    ];
  }
  const chunkEntries = Object.entries(report.chunks);
  const allModules = [...new Set(chunkEntries.flatMap(([, mods]) => Object.keys(mods)))];
  const failures: string[] = [];

  for (const group of groups) {
    const chunkRe = new RegExp(`^assets/${escapeRegexLiteral(group.name)}-[^/]+\\.m?js$`);
    const groupChunks = chunkEntries.filter(([file]) => chunkRe.test(file));
    if (groupChunks.length === 0) {
      failures.push(
        `FAIL: Chunk group "${group.name}" emitted no assets/${group.name}-*.js chunk (PERF-CHUNKS).`,
      );
      continue;
    }
    const groupModules = [...new Set(groupChunks.flatMap(([, mods]) => Object.keys(mods)))];
    for (const pattern of group.patterns) {
      let alternatives: readonly string[];
      try {
        alternatives = expandRegexAlternatives(pattern);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        failures.push(`FAIL: Chunk group "${group.name}" has unparseable pattern: ${msg}`);
        continue;
      }
      for (const alt of alternatives) {
        let re: RegExp;
        try {
          re = new RegExp(alt);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          failures.push(`FAIL: Chunk group "${group.name}" invalid regex "${alt}": ${msg}`);
          continue;
        }
        if (groupModules.some((id) => re.test(id))) continue;
        if (allModules.some((id) => re.test(id))) {
          failures.push(
            `FAIL: Chunk group "${group.name}" alternative "${alt}" matched no module in ` +
              `assets/${group.name}-*.js (matched in another chunk — shadowed or split; PERF-CHUNKS).`,
          );
        } else {
          failures.push(
            `FAIL: Chunk group "${group.name}" alternative "${alt}" matched no module in the ` +
              'build (dead pattern after rename/delete?; PERF-CHUNKS).',
          );
        }
      }
    }
  }
  return failures;
}

function toDistPath(webPath: string): string {
  const clean = webPath.split(/[?#]/)[0] ?? webPath;
  const relative = clean.startsWith('/') ? clean.slice(1) : clean;
  return resolve(DIST_DIR, relative);
}

function collectInitialJsSet(): Set<string> {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const entryPaths = findHtmlEntryScripts(html);
  const visited = new Set<string>();
  const queue = entryPaths.map(toDistPath);

  while (queue.length > 0) {
    const filePath = queue.shift();
    if (!filePath || visited.has(filePath)) continue;
    visited.add(filePath);
    if (!existsSync(filePath)) continue;
    const code = readFileSync(filePath, 'utf8');
    const dir = dirname(filePath);
    for (const specifier of findStaticImports(code)) {
      const target = resolve(dir, specifier);
      if (!visited.has(target)) queue.push(target);
    }
  }
  return new Set([...visited].map((abs) => abs.slice(DIST_DIR.length + 1).replace(/\\/g, '/')));
}

function inferRouteOrFeature(
  relFile: string,
  modules: Readonly<Record<string, number>> | undefined,
): string {
  if (relFile.endsWith('.wasm')) {
    if (relFile.includes('zxing')) return '/food/$day/scan (barcode.worker WASM)';
    if (relFile.includes('argon2')) return '/account/* (crypto.worker Argon2id WASM)';
    return 'wasm asset';
  }
  if (!modules) {
    if (relFile.includes('search.worker')) return '/food/$day/add (search.worker)';
    if (relFile.includes('crypto.worker')) return '/account/* (crypto.worker)';
    if (relFile.includes('barcode.worker')) return '/food/$day/scan (barcode.worker)';
    return 'unmapped chunk';
  }

  const ids = Object.keys(modules).sort((a, b) => (modules[b] ?? 0) - (modules[a] ?? 0));
  const primary = ids.find((id) => id.startsWith('apps/web/src/')) ?? ids[0] ?? '';

  const patterns: readonly [RegExp, string][] = [
    [/features\/nutrition\/diary\//, '/food/$day (diary)'],
    [/features\/nutrition\/add\//, '/food/$day/add (add food)'],
    [/features\/nutrition\/scan\//, '/food/$day/scan (barcode scan)'],
    [/features\/nutrition\/ask-ai\//, '/food/$day/ask-ai (Ask AI)'],
    [/features\/nutrition\/library\//, '/food/library/* (custom/recipes/meals)'],
    [/features\/nutrition\//, '/food/* (nutrition shared)'],
    [/features\/training\/logger\//, '/train/workout/$id (logger)'],
    [/features\/training\/routines\//, '/train/routines/*'],
    [/features\/training\/programs\//, '/train/programs/*'],
    [/features\/training\/exercises\//, '/train/exercises/*'],
    [/features\/training\/history\//, '/train/history'],
    [
      /features\/training\/components\/muscle-map\//,
      '/train/exercises & /progress/volume (MuscleMap)',
    ],
    [/features\/training\//, '/train/* (training shared)'],
    [/features\/progress\//, '/progress/*'],
    [/features\/body\//, '/body & /body/photos'],
    [/features\/onboarding\//, '/welcome & /onboarding/$step'],
    [/features\/targets\/checkin\//, '/check-in'],
    [/features\/targets\//, '/targets & wellbeing'],
    [/features\/account\//, '/account & /account/$flow'],
    [/features\/settings\/data\//, '/data (export/import)'],
    [/features\/settings\//, '/settings, /about, /diagnostics'],
    [/features\/today\//, '/today (lazy sheet)'],
    [/app\/MoreHub/, '/more'],
    [/app\/SettingsHost/, '/settings'],
    [/app\/CommandOverlays/, 'Global Command Palette & ? dialog'],
    [/workers\/search\.worker/, '/food/$day/add (search.worker)'],
    [/workers\/crypto\.worker/, '/account/* (crypto.worker)'],
    [/workers\/barcode\.worker/, '/food/$day/scan (barcode.worker)'],
    [/sync\//, 'Sync engine (lazy)'],
    [/db\/catalog/, 'Catalog loader (idle)'],
    [/db\/transfer/, '/data (export/import)'],
    [/node_modules\/uplot/, 'Charts (uPlot, lazy)'],
    [/node_modules\/zod/, 'Validation (Zod, lazy)'],
    [/node_modules\/fflate/, '/data & /body/photos (ZIP, lazy)'],
    [/node_modules\/minisearch/, 'Food search (MiniSearch, lazy)'],
    [/node_modules\/hash-wasm/, 'Crypto (Argon2id, lazy)'],
    [/node_modules\/zxing-wasm|barcode-detector/, '/food/$day/scan (ZXing, lazy)'],
  ];

  for (const [re, label] of patterns) {
    if (ids.some((id) => re.test(id))) return label;
  }
  return primary ? primary.replace(/^apps\/web\/src\//, '') : 'shared lazy chunk';
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function main(): void {
  if (!existsSync(INDEX_HTML)) {
    throw new Error(`${INDEX_HTML} missing; run "npm run build" first.`);
  }
  const initialSet = collectInitialJsSet();
  const report: ChunkModulesReport | null = existsSync(CHUNK_MODULES_JSON)
    ? parseChunkModulesReport(JSON.parse(readFileSync(CHUNK_MODULES_JSON, 'utf8')))
    : null;

  const allDistRelFiles = walkFiles(DIST_DIR)
    .map((abs) => ({
      abs,
      rel: abs.slice(DIST_DIR.length + 1).replace(/\\/g, '/'),
    }))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const allFiles = allDistRelFiles.filter(
    ({ rel }) =>
      rel !== 'sw.js' &&
      rel !== 'theme-init.js' &&
      !rel.startsWith('data/') &&
      (/\.(?:m?js)$/.test(rel) || rel.endsWith('.wasm')),
  );

  const lazyEntries: ChunkEntry[] = [];
  const jsSources: { file: string; code: string }[] = [];
  const gzipBytesByFile = new Map<string, number>();
  for (const { abs, rel } of allFiles) {
    const buf = readFileSync(abs);
    const gzipBytes = gzipSync(buf, { level: 9 }).byteLength;
    gzipBytesByFile.set(rel, gzipBytes);
    if (!rel.endsWith('.wasm')) {
      jsSources.push({ file: rel, code: buf.toString('utf8') });
    }
    if (initialSet.has(rel)) continue;
    const modules = report?.chunks[rel];
    lazyEntries.push({
      file: rel,
      kind: rel.endsWith('.wasm') ? 'wasm' : 'lazy-js',
      routeOrFeature: inferRouteOrFeature(rel, modules),
      rawBytes: buf.byteLength,
      gzipBytes,
      moduleCount: modules ? Object.keys(modules).length : 0,
    });
  }

  const staticGraph = buildStaticImportGraph(jsSources);
  const dynamicGraph = buildDynamicImportGraph(jsSources);
  const todayCards = analyzeTodayCardChunkGraph(staticGraph, initialSet, dynamicGraph);
  const shellWidgets = analyzeShellWidgetClosures(staticGraph, initialSet, gzipBytesByFile);
  const routeClosures = analyzeRouteClosures(staticGraph, initialSet, gzipBytesByFile);
  const guardFailures = [
    ...checkTodayCardChunkGraph(todayCards, initialSet.size),
    ...checkRequiredE2eAssets(allDistRelFiles.map((f) => f.rel)),
    ...checkShellWidgetClosures(shellWidgets),
    ...checkNoticeHintsIsolation(staticGraph, initialSet),
    ...checkRouteClosures(routeClosures),
    ...checkLeafGroupIsolation(staticGraph, initialSet),
    ...checkChunkGroupPatterns(report),
  ];

  lazyEntries.sort((a, b) => b.gzipBytes - a.gzipBytes || a.file.localeCompare(b.file));

  const lazyJs = lazyEntries.filter((e) => e.kind === 'lazy-js');
  const wasm = lazyEntries.filter((e) => e.kind === 'wasm');
  const totalLazyJsRaw = lazyJs.reduce((s, e) => s + e.rawBytes, 0);
  const totalLazyJsGzip = lazyJs.reduce((s, e) => s + e.gzipBytes, 0);
  const totalWasmRaw = wasm.reduce((s, e) => s + e.rawBytes, 0);
  const totalWasmGzip = wasm.reduce((s, e) => s + e.gzipBytes, 0);

  const manifestPath = join(DIST_DIR, 'data', 'manifest.json');
  const dataSource = existsSync(manifestPath)
    ? ((JSON.parse(readFileSync(manifestPath, 'utf8')) as { source?: string }).source ?? 'unknown')
    : 'missing';

  mkdirSync(OUT_DIR, { recursive: true });
  const payload = {
    measuredAt: new Date().toISOString(),
    dataSource,
    initialChunkCount: initialSet.size,
    lazyJsCount: lazyJs.length,
    lazyJsTotalRawBytes: totalLazyJsRaw,
    lazyJsTotalGzipBytes: totalLazyJsGzip,
    wasmCount: wasm.length,
    wasmTotalRawBytes: totalWasmRaw,
    wasmTotalGzipBytes: totalWasmGzip,
    todayCards,
    shellWidgets,
    routeClosures,
    chunks: lazyEntries,
  };
  const outPath = join(OUT_DIR, 'chunks.json');
  writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log(
    `Lazy JS chunks & WASM inventory (data source: ${dataSource}; report-only, no budget):`,
  );
  console.log(
    `  Initial JS chunks: ${String(initialSet.size)} ` +
      `(budget <= ${String(MAX_INITIAL_JS_CHUNKS)}; also checked by npm run check:bundle)`,
  );
  console.log(
    `  Lazy JS chunks:    ${String(lazyJs.length)} | raw ${formatKb(totalLazyJsRaw)} | gzip ${formatKb(totalLazyJsGzip)}`,
  );
  console.log(
    `  WASM assets:       ${String(wasm.length)} | raw ${formatKb(totalWasmRaw)} | gzip ${formatKb(totalWasmGzip)}`,
  );
  console.log(
    `  Today-cards graph: ${todayCards.todayCardsChunk ?? 'missing'} | ` +
      `lazy reachable ${String(todayCards.lazyChunks.length)}/${String(MAX_TODAY_CARDS_LAZY_CHUNKS)} | ` +
      `depth ${String(todayCards.deepestChainDepth)}/${String(MAX_TODAY_CARDS_CHAIN_DEPTH)} | ` +
      `static importers ${String(todayCards.staticImporters.length)} | ` +
      `initial dyn ${String(todayCards.initialDynamicImporters.length)} | ` +
      `lazy dyn hops ${String(todayCards.lazyDynamicImporters.length)} | ` +
      `cycles ${String(todayCards.cycles.length)}`,
  );
  if (todayCards.deepestChain.length > 0) {
    console.log(`  Deepest lazy path: ${todayCards.deepestChain.join(' -> ')}`);
  }
  console.log('  Shell widgets (extra-closure gzip):');
  for (const w of shellWidgets) {
    console.log(
      `    ${w.name.padEnd(18)} ${formatKb(w.extraGzipBytes).padStart(8)} / ` +
        `${formatKb(w.maxExtraGzipBytes)} (${String(w.extraClosure.length)} chunk(s))`,
    );
  }
  console.log('  Guarded routes & entries (lazy-closure gzip):');
  for (const r of routeClosures) {
    console.log(
      `    ${r.name.padEnd(24)} ${formatKb(r.extraGzipBytes).padStart(8)} / ` +
        `${formatKb(r.maxExtraGzipBytes)} (${String(r.extraClosure.length)} chunk(s))`,
    );
  }
  console.log('');
  console.log('Top 25 lazy JS chunks & all WASM assets by gzip size:');
  const shown = [...lazyEntries.filter((e) => e.kind === 'wasm'), ...lazyJs.slice(0, 25)].sort(
    (a, b) => b.gzipBytes - a.gzipBytes,
  );
  for (const entry of shown) {
    console.log(
      `  ${entry.file.padEnd(46)} ${formatKb(entry.rawBytes).padStart(10)} raw | ${formatKb(entry.gzipBytes).padStart(9)} gz | ${entry.routeOrFeature}`,
    );
  }
  console.log(`\nWrote full inventory (${String(lazyEntries.length)} entries) to ${outPath}`);

  if (guardFailures.length > 0) {
    for (const line of guardFailures) {
      console.error(line);
    }
    process.exit(1);
  }
}

// Run only as a script (`node scripts/perf/route-chunks.ts`), not when tests import helpers.
const invokedPath = process.argv[1];
if (invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  main();
}
