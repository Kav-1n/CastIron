import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const MAX_INITIAL_GZIP_BYTES = 200 * 1024;
/**
 * Maximum gzip bytes that Vite's `__vite__mapDeps` / `m.f=[...]` lazy-import preload lists may occupy across all
 * initial-route JS chunks (BND-preload). `apps/web/vite.config.ts` drops `hostType === 'js'` preload lists while
 * keeping `index.html` `<link rel="modulepreload">` tags (`hostType === 'html'`), so JS preload lists cost 0 B.
 * The budget is 1 KB (1024 B) rather than 0 B to leave headroom for the handful of lazy-route `.css` filenames Vite's
 * `vite:build-import-analysis` intentionally re-appends to `m.f=[...]` (e.g. `WorkoutLoggerPage-*.css`, ~0.08 KB
 * gzip) so lazy routes never FOUC, while still failing loudly if JS preload lists regress (5.54 KB gzip before
 * BND-preload, growing by ~1 KB per lazy route).
 */
export const MAX_INITIAL_PRELOAD_GZIP_BYTES = 1024;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = join(REPO_ROOT, 'apps', 'web', 'dist');
const INDEX_HTML = join(DIST_DIR, 'index.html');
/**
 * Written by the `castiron:chunk-modules` plugin in `apps/web/vite.config.ts`, outside `dist/` (Vite's cache folder) so
 * it is never served.
 */
const CHUNK_MODULES_JSON = join(REPO_ROOT, 'apps/web/node_modules/.vite/chunk-modules.json');
/** How many of the largest initial-route modules to print. */
export const LARGEST_COUNT = 15;

/**
 * Modules that must never be in an initial-route chunk (B4c): Zod and the synced-table schemas, which only validation
 * needs (local writes, sync, import, the idle settings check), never the first render. Ids are repo-relative.
 */
export const FORBIDDEN_INITIAL_MODULES: readonly { readonly what: string; readonly re: RegExp }[] =
  [
    { what: 'Zod', re: /(^|\/)node_modules\/zod\// },
    {
      what: 'a table schema',
      re: /(^|\/)(packages\/core|node_modules\/@castiron\/core)\/src\/schema\/tables\//,
    },
  ];

/**
 * Lazy-only stylesheets that must stay out of `index.html` and out of initial-route `__vite__mapDeps` lists, while
 * remaining referenced by their lazy chunk's `__vite__mapDeps` list so Vite still preloads them before execution
 * (no FOUC; BND-preload review issue 2).
 */
export const LAZY_ONLY_CSS: readonly { readonly what: string; readonly re: RegExp }[] = [
  { what: "BodyPage's uPlot CSS", re: /^assets\/uPlot-.*\.css$/ },
];

/** Matches the K32 shared initial-route chunk(s) emitted by `codeSplitting.groups`. */
export const SHELL_SHARED_CHUNK_RE = /^assets\/shell-shared-[^/]+\.m?js$/;

/** Extracts `<link rel="stylesheet" href="...">` paths from index.html, normalized without a leading `/`. */
export function findHtmlStylesheets(html: string): string[] {
  const paths = new Set<string>();
  const linkRe = /<link\b[^>]*\brel\s*=\s*["']stylesheet["'][^>]*>/gi;
  for (const match of html.matchAll(linkRe)) {
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(match[0]);
    const href = hrefMatch?.[1];
    if (href && !href.startsWith('http://') && !href.startsWith('https://')) {
      const clean = (href.split(/[?#]/)[0] ?? href).replace(/^\/+/, '');
      paths.add(clean);
    }
  }
  return [...paths].sort();
}

/** Extracts `<script ... src="...">` and `<link rel="modulepreload" ... href="...">` paths from index.html. */
export function findHtmlEntryScripts(html: string): string[] {
  const paths = new Set<string>();
  const scriptTagRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  for (const match of html.matchAll(scriptTagRe)) {
    const src = match[1];
    if (src && !src.startsWith('http://') && !src.startsWith('https://')) {
      paths.add(src);
    }
  }

  const preloadRe = /<link\b[^>]*\brel\s*=\s*["']modulepreload["'][^>]*>/gi;
  for (const match of html.matchAll(preloadRe)) {
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(match[0]);
    const href = hrefMatch?.[1];
    if (href && /\.(?:m?js)$/.test(href)) {
      paths.add(href);
    }
  }

  return [...paths];
}

/**
 * Extracts static ES module import/re-export relative specifiers from bundled JS.
 * Strictly ignores dynamic `import(...)` so lazy route chunks and workers are excluded.
 */
export function findStaticImports(code: string): string[] {
  const specifiers = new Set<string>();
  // Matches: import ... from "./chunk.js" | export ... from "./chunk.js"
  const fromRe =
    /\b(?:import|export)\b[^;{}]*?(?:\{[^}]*\})?[^;]*?\bfrom\s*["'](\.[^"']+\.m?js)["']/g;
  for (const match of code.matchAll(fromRe)) {
    if (match[1]) specifiers.add(match[1]);
  }
  // Matches side-effect static import: import "./chunk.js"
  const sideEffectRe = /\bimport\s*["'](\.[^"']+\.m?js)["']/g;
  for (const match of code.matchAll(sideEffectRe)) {
    if (match[1]) specifiers.add(match[1]);
  }
  return [...specifiers];
}

function toDistPath(webPath: string): string {
  const clean = webPath.split(/[?#]/)[0] ?? webPath;
  const relative = clean.startsWith('/') ? clean.slice(1) : clean;
  return resolve(DIST_DIR, relative);
}

function collectInitialJsFiles(): string[] {
  const html = readFileSync(INDEX_HTML, 'utf8');
  const entryPaths = findHtmlEntryScripts(html);
  if (entryPaths.length === 0) {
    throw new Error(`No initial <script src> entries found in ${INDEX_HTML}`);
  }

  const visited = new Set<string>();
  const queue: string[] = entryPaths.map(toDistPath);

  while (queue.length > 0) {
    const filePath = queue.shift();
    if (!filePath || visited.has(filePath)) continue;
    visited.add(filePath);

    const code = readFileSync(filePath, 'utf8');
    const dir = dirname(filePath);
    for (const specifier of findStaticImports(code)) {
      const target = resolve(dir, specifier);
      if (!visited.has(target)) {
        queue.push(target);
      }
    }
  }

  return [...visited].sort();
}

/** One Rolldown `codeSplitting.groups` entry recorded in `chunk-modules.json` (PERF-CHUNKS). */
export interface ChunkGroupSpec {
  readonly name: string;
  readonly patterns: readonly string[];
}

/** `chunk-modules.json`: chunk file name (relative to `dist/`) → module id → rendered length. */
export interface ChunkModulesReport {
  readonly chunks: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly groups?: readonly ChunkGroupSpec[];
}

/** One module of an initial-route chunk. */
export interface InitialModule {
  readonly chunk: string;
  readonly id: string;
  readonly renderedLength: number;
}

/** Checks the shape of a parsed `chunk-modules.json`. Throws on anything else. */
export function parseChunkModulesReport(value: unknown): ChunkModulesReport {
  const obj = value as { chunks?: unknown; groups?: unknown } | null;
  const chunks = obj?.chunks;
  if (typeof chunks !== 'object' || chunks === null || Array.isArray(chunks)) {
    throw new Error('chunk-modules.json has no "chunks" object');
  }
  for (const [file, modules] of Object.entries(chunks as Record<string, unknown>)) {
    if (typeof modules !== 'object' || modules === null || Array.isArray(modules)) {
      throw new Error(`chunk-modules.json: "${file}" is not a module map`);
    }
    for (const [id, length] of Object.entries(modules)) {
      if (typeof length !== 'number' || !Number.isFinite(length) || length < 0) {
        throw new Error(`chunk-modules.json: "${file}" → "${id}" has no valid length`);
      }
    }
  }
  const rawGroups = obj?.groups;
  if (rawGroups === undefined) {
    return { chunks: chunks as ChunkModulesReport['chunks'] };
  }
  if (!Array.isArray(rawGroups)) {
    throw new Error('chunk-modules.json: "groups" is not an array');
  }
  const groups: ChunkGroupSpec[] = [];
  for (const entry of rawGroups) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new Error('chunk-modules.json: invalid group entry');
    }
    const { name, patterns } = entry as { name?: unknown; patterns?: unknown };
    if (typeof name !== 'string' || name.length === 0) {
      throw new Error('chunk-modules.json: group entry has no valid name');
    }
    if (
      !Array.isArray(patterns) ||
      patterns.length === 0 ||
      !patterns.every((p) => typeof p === 'string' && p.length > 0)
    ) {
      throw new Error(`chunk-modules.json: group "${name}" has no valid patterns array`);
    }
    groups.push({ name, patterns: patterns as string[] });
  }
  return { chunks: chunks as ChunkModulesReport['chunks'], groups };
}

/**
 * The modules of the given initial-route chunks (file names relative to `dist/`, `/` separators). Throws when a chunk
 * is missing from the report, which means the report is stale or the plugin did not run.
 */
export function initialModules(
  report: ChunkModulesReport,
  files: readonly string[],
): InitialModule[] {
  const out: InitialModule[] = [];
  for (const chunk of files) {
    const modules = report.chunks[chunk];
    if (modules === undefined) {
      throw new Error(
        `${chunk} is not in chunk-modules.json; rebuild with "npm run build" (castiron:chunk-modules plugin).`,
      );
    }
    for (const [id, renderedLength] of Object.entries(modules)) {
      out.push({ chunk, id, renderedLength });
    }
  }
  return out;
}

/** The initial-route modules that {@link FORBIDDEN_INITIAL_MODULES} bans, each with what it is. */
export function forbiddenModules(
  modules: readonly InitialModule[],
): { readonly module: InitialModule; readonly what: string }[] {
  const out: { module: InitialModule; what: string }[] = [];
  for (const module of modules) {
    const rule = FORBIDDEN_INITIAL_MODULES.find(({ re }) => re.test(module.id));
    if (rule !== undefined) out.push({ module, what: rule.what });
  }
  return out;
}

/** The `count` largest modules by rendered length, largest first (ties by id). */
export function largestModules(modules: readonly InitialModule[], count: number): InitialModule[] {
  return [...modules]
    .sort((a, b) => b.renderedLength - a.renderedLength || a.id.localeCompare(b.id))
    .slice(0, count);
}

const VITE_MAP_DEPS_DECL_RE =
  /const __vite__mapDeps=\(i,m=__vite__mapDeps,d=\(m\.f\|\|\(m\.f=(\[[^\n]*?\])\)\)\)=>i\.map\(i=>d\[i\]\);\n?/g;
const VITE_MAP_DEPS_CALL_RE = /__vite__mapDeps\(\[[0-9,\s]*\]\)/g;

/**
 * Removes Vite's `vite:build-import-analysis` preload-dependency table (`const __vite__mapDeps=...m.f=[...]`) and
 * replaces each `__vite__mapDeps([...])` call with `[]` (the exact form Vite emits when `resolveDependencies` returns
 * `[]`). Throws if `__vite__mapDeps` remains so a Vite output-format change fails loudly instead of silently passing.
 */
export function stripPreloadLists(code: string, chunkName = 'chunk'): string {
  if (!code.includes('__vite__mapDeps')) return code;
  const stripped = code.replace(VITE_MAP_DEPS_DECL_RE, '').replace(VITE_MAP_DEPS_CALL_RE, '[]');
  if (stripped.includes('__vite__mapDeps')) {
    throw new Error(
      `Unrecognized __vite__mapDeps format in ${chunkName}; update stripPreloadLists in scripts/check-bundle.ts.`,
    );
  }
  return stripped;
}

/**
 * Extracts every asset path listed in Vite's `__vite__mapDeps` (`m.f=[...]`) table(s) for one chunk.
 * Validates the declaration shape through {@link stripPreloadLists} so any Vite output-format change fails loudly.
 */
export function extractPreloadDeps(code: string, chunkName = 'chunk'): string[] {
  if (!code.includes('__vite__mapDeps')) return [];
  stripPreloadLists(code, chunkName);
  const deps: string[] = [];
  for (const match of code.matchAll(VITE_MAP_DEPS_DECL_RE)) {
    const rawArray = match[1] ?? '';
    const inner = rawArray.slice(1, -1).trim();
    if (inner === '') continue;
    for (const part of inner.split(',')) {
      const token = part.trim();
      const strMatch = /^["'`]([^"'`]+)["'`]$/.exec(token);
      if (!strMatch?.[1]) {
        throw new Error(
          `Unrecognized __vite__mapDeps entry "${token}" in ${chunkName}; update extractPreloadDeps in scripts/check-bundle.ts.`,
        );
      }
      deps.push(strMatch[1]);
    }
  }
  return deps;
}

/** Gzip bytes attributable to Vite's preload-dependency lists in one bundled JS chunk. */
export function preloadListGzipBytes(
  code: string,
  chunkName = 'chunk',
  fullGzipBytes?: number,
): number {
  const stripped = stripPreloadLists(code, chunkName);
  if (stripped === code) return 0;
  const before = fullGzipBytes ?? gzipSync(Buffer.from(code, 'utf8'), { level: 9 }).byteLength;
  const after = gzipSync(Buffer.from(stripped, 'utf8'), { level: 9 }).byteLength;
  return Math.max(0, before - after);
}

export interface InitialChunkSource {
  readonly chunk: string;
  readonly code: string;
  readonly gzipBytes?: number;
}

export interface InitialPreloadListReport {
  readonly totalGzipBytes: number;
  readonly perChunk: readonly { readonly chunk: string; readonly gzipBytes: number }[];
  readonly exceeded: boolean;
}

/** Measures preload-dependency list gzip cost across initial-route chunks against {@link MAX_INITIAL_PRELOAD_GZIP_BYTES}. */
export function checkInitialPreloadLists(
  chunks: readonly InitialChunkSource[],
  maxBytes = MAX_INITIAL_PRELOAD_GZIP_BYTES,
): InitialPreloadListReport {
  let totalGzipBytes = 0;
  const perChunk: { chunk: string; gzipBytes: number }[] = [];
  for (const { chunk, code, gzipBytes } of chunks) {
    const bytes = preloadListGzipBytes(code, chunk, gzipBytes);
    if (bytes > 0) {
      totalGzipBytes += bytes;
      perChunk.push({ chunk, gzipBytes: bytes });
    }
  }
  return {
    totalGzipBytes,
    perChunk,
    exceeded: totalGzipBytes > maxBytes,
  };
}

export interface LazyCssPreloadInput {
  readonly htmlStylesheets: readonly string[];
  readonly initialChunks: readonly InitialChunkSource[];
  readonly allChunks: readonly InitialChunkSource[];
  readonly emittedCssFiles: readonly string[];
}

export interface LazyCssPreloadReport {
  readonly lazyCssFiles: readonly string[];
  readonly initialJsPreloadDeps: readonly { readonly chunk: string; readonly dep: string }[];
  readonly leakedHtmlCss: readonly { readonly css: string; readonly what: string }[];
  readonly leakedInitialCss: readonly {
    readonly chunk: string;
    readonly css: string;
    readonly what: string;
  }[];
  readonly unreferencedLazyCss: readonly string[];
}

/**
 * Verifies the CSS preload invariants after `build.modulePreload.resolveDependencies` drops `'js'` deps:
 * 1. Initial-route `__vite__mapDeps` tables contain only `.css` deps (zero `.js` deps).
 * 2. {@link LAZY_ONLY_CSS} stylesheets (e.g. BodyPage's uPlot CSS) stay out of `index.html` and initial preload lists.
 * 3. Every emitted non-initial `.css` asset stays referenced in at least one chunk's `__vite__mapDeps` list so Vite
 *    still preloads CSS before executing lazy chunks (preventing FOUC).
 */
export function checkLazyCssPreloads({
  htmlStylesheets,
  initialChunks,
  allChunks,
  emittedCssFiles,
}: LazyCssPreloadInput): LazyCssPreloadReport {
  const htmlSet = new Set(htmlStylesheets);
  const lazyCssFiles = emittedCssFiles.filter((file) => !htmlSet.has(file)).sort();

  const leakedHtmlCss: { css: string; what: string }[] = [];
  for (const css of htmlStylesheets) {
    const rule = LAZY_ONLY_CSS.find(({ re }) => re.test(css));
    if (rule !== undefined) leakedHtmlCss.push({ css, what: rule.what });
  }

  const initialJsPreloadDeps: { chunk: string; dep: string }[] = [];
  const leakedInitialCss: { chunk: string; css: string; what: string }[] = [];
  for (const { chunk, code } of initialChunks) {
    for (const dep of extractPreloadDeps(code, chunk)) {
      if (!dep.endsWith('.css')) {
        initialJsPreloadDeps.push({ chunk, dep });
      }
      const rule = LAZY_ONLY_CSS.find(({ re }) => re.test(dep));
      if (rule !== undefined) leakedInitialCss.push({ chunk, css: dep, what: rule.what });
    }
  }

  const referencedDeps = new Set<string>();
  for (const { chunk, code } of allChunks) {
    for (const dep of extractPreloadDeps(code, chunk)) {
      referencedDeps.add(dep);
    }
  }
  const unreferencedLazyCss = lazyCssFiles.filter((css) => !referencedDeps.has(css));

  return {
    lazyCssFiles,
    initialJsPreloadDeps,
    leakedHtmlCss,
    leakedInitialCss,
    unreferencedLazyCss,
  };
}

/**
 * Formats one summary FAIL line for non-CSS initial-route preload deps so losing
 * `resolveDependencies` prints one line instead of hundreds.
 */
export function formatInitialJsPreloadFailure(
  deps: readonly { readonly chunk: string; readonly dep: string }[],
): string {
  const counts = new Map<string, number>();
  for (const { chunk } of deps) {
    counts.set(chunk, (counts.get(chunk) ?? 0) + 1);
  }
  const summary = [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([chunk, count]) => `${chunk} (${String(count)})`)
    .join(', ');
  return `FAIL: ${String(deps.length)} non-CSS preload dep(s) across ${String(counts.size)} initial-route chunk(s): ${summary} (BND-preload; only lazy CSS deps should remain in __vite__mapDeps).`;
}

export interface ChunkImportCycle {
  /** The `shell-shared` chunk that participates in a circular static import. */
  readonly chunk: string;
  /** Shortest static-import cycle starting and ending at `chunk`. */
  readonly path: readonly string[];
}

/**
 * Checks that no `shell-shared` chunk has a static import cycle (direct or transitive): none of the
 * chunks it statically imports may statically import it back (K32 / Rolldown `includeDependenciesRecursively: false`).
 */
export function checkShellSharedCycles(
  allChunks: readonly InitialChunkSource[],
): ChunkImportCycle[] {
  const graph = new Map<string, readonly string[]>();
  for (const { chunk, code } of allChunks) {
    const dir = posix.dirname(chunk);
    const deps = new Set<string>();
    for (const specifier of findStaticImports(code)) {
      deps.add(posix.normalize(posix.join(dir, specifier)));
    }
    graph.set(chunk, [...deps].sort());
  }

  const targets = allChunks
    .map((entry) => entry.chunk)
    .filter((chunk) => SHELL_SHARED_CHUNK_RE.test(chunk))
    .sort();

  const cycles: ChunkImportCycle[] = [];
  for (const start of targets) {
    const visited = new Set<string>();
    const parent = new Map<string, string>();
    const queue: string[] = [];
    let foundPath: string[] | null = null;

    for (const next of graph.get(start) ?? []) {
      if (next === start) {
        foundPath = [start, start];
        break;
      }
      if (!visited.has(next)) {
        visited.add(next);
        parent.set(next, start);
        queue.push(next);
      }
    }

    while (foundPath === null && queue.length > 0) {
      const curr = queue.shift();
      if (curr === undefined) break;
      for (const next of graph.get(curr) ?? []) {
        if (next === start) {
          const chain: string[] = [start];
          let cursor: string | undefined = curr;
          while (cursor !== undefined && cursor !== start) {
            chain.push(cursor);
            cursor = parent.get(cursor);
          }
          chain.push(start);
          chain.reverse();
          foundPath = chain;
          break;
        }
        if (!visited.has(next)) {
          visited.add(next);
          parent.set(next, curr);
          queue.push(next);
        }
      }
    }

    if (foundPath !== null) {
      cycles.push({ chunk: start, path: foundPath });
    }
  }

  return cycles;
}

/** Formats any `shell-shared` static import cycle(s) into one concise FAIL line. */
export function formatShellSharedCycleFailure(cycles: readonly ChunkImportCycle[]): string {
  const chains = cycles.map((cycle) => cycle.path.join(' -> ')).join('; ');
  return `FAIL: shell-shared chunk has a circular static import: ${chains} (K32; check build.rolldownOptions.output.codeSplitting in apps/web/vite.config.ts).`;
}

/** The lazy sync chunks whose loaders must list their files (`importDepsFirst`, apps/web/src/sync/shared.ts). */
export const SYNC_DEP_CHUNKS = ['lifecycle', 'engine', 'account'] as const;

/**
 * The build's `syncChunkDeps` plugin (apps/web/vite.config.ts) must have filled every `__SYNC_DEPS_…__` placeholder,
 * and each sync chunk needs a list that ends in that chunk, names at least one file it imports, and names only emitted
 * files. Without the lists the app still works, so nothing else would notice. Returns the failures.
 */
export function checkSyncDepLists(
  chunks: readonly { readonly chunk: string; readonly code: string }[],
): string[] {
  const failures: string[] = [];
  const emitted = new Set(chunks.map((entry) => `/${entry.chunk}`));
  const lists: string[][] = [];
  for (const { chunk, code } of chunks) {
    for (const placeholder of code.match(/__SYNC_DEPS_[A-Za-z0-9-]*?__/g) ?? []) {
      failures.push(`${chunk} still holds the placeholder ${placeholder}.`);
    }
    const literal = /["'`](\/assets\/[\w./-]+\.js(?:[ ,]\/assets\/[\w./-]+\.js)*)["'`]/g;
    for (const match of code.matchAll(literal)) lists.push((match[1] ?? '').split(/[ ,]/));
  }
  for (const name of SYNC_DEP_CHUNKS) {
    const target = new RegExp(`^/assets/${name}-[\\w-]{8}\\.js$`);
    const found = lists.filter((list) => target.test(list.at(-1) ?? ''));
    if (!found.some((list) => list.length > 1)) {
      failures.push(`No list of files for the ${name} chunk: its loader loads nothing first.`);
    }
    for (const file of new Set(found.flat())) {
      if (!emitted.has(file))
        failures.push(`The ${name} list names ${file}, which was not emitted.`);
    }
  }
  return failures;
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function main(): void {
  const files = collectInitialJsFiles();
  let totalRaw = 0;
  let totalGzip = 0;
  let failed = false;
  const initialChunkSources: InitialChunkSource[] = [];

  console.log('Initial route JS bundle check (budget: 200.00 KB gzip):');
  for (const filePath of files) {
    const buf = readFileSync(filePath);
    const gz = gzipSync(buf, { level: 9 }).byteLength;
    totalRaw += buf.byteLength;
    totalGzip += gz;
    const rel = filePath.slice(DIST_DIR.length + 1).replace(/\\/g, '/');
    initialChunkSources.push({ chunk: rel, code: buf.toString('utf8'), gzipBytes: gz });
    console.log(
      `  ${rel.padEnd(42)} raw ${formatKb(buf.byteLength).padStart(9)} | gzip ${formatKb(gz).padStart(9)}`,
    );
  }

  console.log(
    `  ${'TOTAL'.padEnd(42)} raw ${formatKb(totalRaw).padStart(9)} | gzip ${formatKb(totalGzip).padStart(9)}`,
  );

  const preloadReport = checkInitialPreloadLists(initialChunkSources);
  console.log(
    `Initial-route preload-dependency lists: ${formatKb(preloadReport.totalGzipBytes)} gzip (budget: ${formatKb(MAX_INITIAL_PRELOAD_GZIP_BYTES)} gzip)`,
  );
  for (const { chunk, gzipBytes } of preloadReport.perChunk) {
    console.log(`  ${chunk.padEnd(42)} preload gzip ${formatKb(gzipBytes).padStart(9)}`);
  }
  if (preloadReport.exceeded) {
    console.error(
      `FAIL: Initial-route preload-dependency lists are ${formatKb(preloadReport.totalGzipBytes)} gzip, exceeding the ${formatKb(MAX_INITIAL_PRELOAD_GZIP_BYTES)} budget (BND-preload; check build.modulePreload in apps/web/vite.config.ts).`,
    );
    failed = true;
  }

  const htmlStylesheets = findHtmlStylesheets(readFileSync(INDEX_HTML, 'utf8'));
  const assetsDir = join(DIST_DIR, 'assets');
  const assetEntries = readdirSync(assetsDir).sort();
  const emittedCssFiles = assetEntries
    .filter((name) => name.endsWith('.css'))
    .map((name) => `assets/${name}`);
  const initialByChunk = new Map(initialChunkSources.map((entry) => [entry.chunk, entry]));
  const allChunks: InitialChunkSource[] = assetEntries
    .filter((name) => /\.(?:m?js)$/.test(name))
    .map((name) => {
      const chunk = `assets/${name}`;
      return (
        initialByChunk.get(chunk) ?? { chunk, code: readFileSync(join(assetsDir, name), 'utf8') }
      );
    });
  const cssReport = checkLazyCssPreloads({
    htmlStylesheets,
    initialChunks: initialChunkSources,
    allChunks,
    emittedCssFiles,
  });
  console.log(
    `Lazy CSS preloads: ${String(cssReport.lazyCssFiles.length)} emitted (${cssReport.lazyCssFiles.join(', ') || 'none'}); initial HTML CSS: ${htmlStylesheets.join(', ') || 'none'}`,
  );
  if (cssReport.initialJsPreloadDeps.length > 0) {
    console.error(formatInitialJsPreloadFailure(cssReport.initialJsPreloadDeps));
    failed = true;
  }
  for (const { css, what } of cssReport.leakedHtmlCss) {
    console.error(
      `FAIL: Lazy-only stylesheet ${css} (${what}) leaked into index.html <link rel="stylesheet">.`,
    );
    failed = true;
  }
  for (const { chunk, css, what } of cssReport.leakedInitialCss) {
    console.error(
      `FAIL: Lazy-only stylesheet ${css} (${what}) leaked into initial-route chunk ${chunk} preload list.`,
    );
    failed = true;
  }
  for (const css of cssReport.unreferencedLazyCss) {
    console.error(
      `FAIL: Emitted lazy stylesheet ${css} is not referenced by any chunk's __vite__mapDeps list (CSS preloading for lazy chunks may be broken and cause FOUC).`,
    );
    failed = true;
  }

  const syncDepFailures = checkSyncDepLists(allChunks);
  for (const failure of syncDepFailures) console.error(`FAIL: ${failure}`);
  if (syncDepFailures.length > 0) failed = true;
  else console.log(`Sync chunk file lists: ${SYNC_DEP_CHUNKS.join(', ')} filled in`);

  const shellSharedCycles = checkShellSharedCycles(allChunks);
  if (shellSharedCycles.length > 0) {
    console.error(formatShellSharedCycleFailure(shellSharedCycles));
    failed = true;
  } else {
    const sharedCount = allChunks.filter((entry) => SHELL_SHARED_CHUNK_RE.test(entry.chunk)).length;
    console.log(
      `Shell-shared static import graph: acyclic (${String(sharedCount)} chunk${sharedCount === 1 ? '' : 's'})`,
    );
  }

  if (!existsSync(CHUNK_MODULES_JSON)) {
    console.error(
      `FAIL: ${CHUNK_MODULES_JSON} is missing; build with "npm run build" (castiron:chunk-modules plugin in apps/web/vite.config.ts).`,
    );
    process.exit(1);
  }
  const report = parseChunkModulesReport(JSON.parse(readFileSync(CHUNK_MODULES_JSON, 'utf8')));
  const modules = initialModules(
    report,
    files.map((filePath) => filePath.slice(DIST_DIR.length + 1).replace(/\\/g, '/')),
  );

  console.log(`Largest initial-route modules (rendered size, before minification):`);
  for (const module of largestModules(modules, LARGEST_COUNT)) {
    console.log(`  ${formatKb(module.renderedLength).padStart(10)}  ${module.id}`);
  }

  const banned = forbiddenModules(modules);
  if (banned.length > 0) {
    console.error(
      `FAIL: ${String(banned.length)} module(s) that only validation needs are in the initial route (B4c). Import zod-free values from @castiron/core/schema/base and load validation lazily:`,
    );
    for (const { module, what } of banned) {
      console.error(`  ${module.id} (${what}, in ${module.chunk})`);
    }
    failed = true;
  }

  if (totalGzip > MAX_INITIAL_GZIP_BYTES) {
    console.error(
      `FAIL: Initial route JS is ${formatKb(totalGzip)} gzip, exceeding the ${formatKb(MAX_INITIAL_GZIP_BYTES)} budget (ADR-0002).`,
    );
    failed = true;
  }

  if (failed) process.exit(1);
  const remaining = MAX_INITIAL_GZIP_BYTES - totalGzip;
  console.log(`PASS: Within 200 KB gzip budget (${formatKb(remaining)} headroom).`);
}

// Run only as a script (`node scripts/check-bundle.ts`), not when a test imports the helpers.
const invokedPath = process.argv[1];
if (invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  main();
}
