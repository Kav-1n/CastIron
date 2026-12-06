import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const MAX_INITIAL_GZIP_BYTES = 200 * 1024;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = join(REPO_ROOT, 'apps', 'web', 'dist');
const INDEX_HTML = join(DIST_DIR, 'index.html');

/** Extracts `<script ... src="...">` and `<link rel="modulepreload" ... href="...">` paths from index.html. */
function findHtmlEntryScripts(html: string): string[] {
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
function findStaticImports(code: string): string[] {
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

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function main(): void {
  const files = collectInitialJsFiles();
  let totalRaw = 0;
  let totalGzip = 0;

  console.log('Initial route JS bundle check (budget: 200.00 KB gzip):');
  for (const filePath of files) {
    const buf = readFileSync(filePath);
    const gz = gzipSync(buf, { level: 9 }).byteLength;
    totalRaw += buf.byteLength;
    totalGzip += gz;
    const rel = filePath.slice(DIST_DIR.length + 1).replace(/\\/g, '/');
    console.log(
      `  ${rel.padEnd(42)} raw ${formatKb(buf.byteLength).padStart(9)} | gzip ${formatKb(gz).padStart(9)}`,
    );
  }

  console.log(
    `  ${'TOTAL'.padEnd(42)} raw ${formatKb(totalRaw).padStart(9)} | gzip ${formatKb(totalGzip).padStart(9)}`,
  );

  if (totalGzip > MAX_INITIAL_GZIP_BYTES) {
    console.error(
      `FAIL: Initial route JS is ${formatKb(totalGzip)} gzip, exceeding the ${formatKb(MAX_INITIAL_GZIP_BYTES)} budget (ADR-0002).`,
    );
    process.exit(1);
  }

  const remaining = MAX_INITIAL_GZIP_BYTES - totalGzip;
  console.log(`PASS: Within 200 KB gzip budget (${formatKb(remaining)} headroom).`);
}

main();
