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

/** Maximum static lazy import chain depth starting at `today-cards` (K100). */
export const MAX_TODAY_CARDS_CHAIN_DEPTH = 4;

/** Maximum unique lazy JS chunks statically reachable from `today-cards` (K100). */
export const MAX_TODAY_CARDS_LAZY_CHUNKS = 8;

/** Maximum initial-route JS chunks loaded before FCP (K100). */
export const MAX_INITIAL_JS_CHUNKS = 16;

const TODAY_CARDS_CHUNK_RE = /^assets\/today-cards-[^/]+\.js$/;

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

/**
 * Analyzes the `today-cards` chunk in a static import graph: verifies whether it is isolated from
 * other routes, computes all lazy chunks statically reachable from it, finds the deepest lazy
 * static chain, and detects any static import cycle reachable from `today-cards`.
 */
export function analyzeTodayCardChunkGraph(
  edges: ReadonlyMap<string, readonly string[]>,
  initialJs: ReadonlySet<string>,
): TodayCardChunkGraph {
  const allChunks = [...edges.keys()].sort();
  const todayCardsChunk = allChunks.find((file) => TODAY_CARDS_CHUNK_RE.test(file)) ?? null;
  if (todayCardsChunk === null) {
    return {
      todayCardsChunk: null,
      inInitialRoute: false,
      staticImporters: [],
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

  const allFiles = walkFiles(DIST_DIR)
    .map((abs) => ({
      abs,
      rel: abs.slice(DIST_DIR.length + 1).replace(/\\/g, '/'),
    }))
    .filter(
      ({ rel }) =>
        rel !== 'sw.js' &&
        rel !== 'theme-init.js' &&
        !rel.startsWith('data/') &&
        (/\.(?:m?js)$/.test(rel) || rel.endsWith('.wasm')),
    )
    .sort((a, b) => a.rel.localeCompare(b.rel));

  const lazyEntries: ChunkEntry[] = [];
  const jsSources: { file: string; code: string }[] = [];
  for (const { abs, rel } of allFiles) {
    const buf = readFileSync(abs);
    if (!rel.endsWith('.wasm')) {
      jsSources.push({ file: rel, code: buf.toString('utf8') });
    }
    if (initialSet.has(rel)) continue;
    const gzipBytes = gzipSync(buf, { level: 9 }).byteLength;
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
  const todayCards = analyzeTodayCardChunkGraph(staticGraph, initialSet);
  const todayCardFailures = checkTodayCardChunkGraph(todayCards, initialSet.size);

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
      `cycles ${String(todayCards.cycles.length)}`,
  );
  if (todayCards.deepestChain.length > 0) {
    console.log(`  Deepest lazy path: ${todayCards.deepestChain.join(' -> ')}`);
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

  if (todayCardFailures.length > 0) {
    for (const line of todayCardFailures) {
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
