import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  findHtmlEntryScripts,
  findStaticImports,
  parseChunkModulesReport,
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

/** Maximum initial-route JS chunks loaded before FCP (K100; measured 11). */
export const MAX_INITIAL_JS_CHUNKS = 13;

const TODAY_CARDS_CHUNK_RE = /^assets\/today-cards-[^/]+\.js$/;
const NOTICE_HINTS_CHUNK_RE = /^assets\/noticeHints-[\w-]+\.js$/;
const FORBIDDEN_SHELL_WIDGET_DEP_RE = /^assets\/(?:today-shared|schema-zod)-[^/]+\.js$/;
const DYNAMIC_IMPORT_RE = /\bimport\(\s*[`"'](\.[^`"']+\.js)[`"']\s*\)/g;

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
  const guardFailures = [
    ...checkTodayCardChunkGraph(todayCards, initialSet.size),
    ...checkRequiredE2eAssets(allDistRelFiles.map((f) => f.rel)),
    ...checkShellWidgetClosures(shellWidgets),
    ...checkNoticeHintsIsolation(staticGraph, initialSet),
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
