import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

export const MAX_INITIAL_GZIP_BYTES = 200 * 1024;
/**
 * Maximum gzip bytes that Vite's `__vite__mapDeps` / `m.f=[...]` lazy-import preload lists may occupy across all
 * initial-route JS chunks (BND-preload). `apps/web/vite.config.ts` drops `hostType === 'js'` preload lists while
 * keeping `index.html` `<link rel="modulepreload">` tags (`hostType === 'html'`), so the expected cost is 0 B.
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

/** `chunk-modules.json`: chunk file name (relative to `dist/`) → module id → rendered length. */
export interface ChunkModulesReport {
  readonly chunks: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

/** One module of an initial-route chunk. */
export interface InitialModule {
  readonly chunk: string;
  readonly id: string;
  readonly renderedLength: number;
}

/** Checks the shape of a parsed `chunk-modules.json`. Throws on anything else. */
export function parseChunkModulesReport(value: unknown): ChunkModulesReport {
  const chunks = (value as { chunks?: unknown } | null)?.chunks;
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
  return { chunks: chunks as ChunkModulesReport['chunks'] };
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
  /const __vite__mapDeps=\(i,m=__vite__mapDeps,d=\(m\.f\|\|\(m\.f=\[[^\n]*?\]\)\)\)=>i\.map\(i=>d\[i\]\);\n?/g;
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
