/**
 * `data:check-dist` — deploy guard verifying `apps/web/dist` contains a complete, full-dataset
 * build (`manifest.source === "full"`, `upc.shardCount === 1000`, every manifest bundle URL and all
 * 1,000 shard files present on disk, and zero staging/backup leftovers anywhere in `dist`).
 */
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPC_SHARD_COUNT } from '@castiron/core/nutrition';
import { CatalogManifest } from '@castiron/core/schema';
import { WEB_DIST_DIR } from './lib/paths.ts';

const FORBIDDEN_DIST_ENTRY_RE = /^(?:data\.(?:staging|old)-.*|\.staged-reports)$/;

async function findForbiddenDistEntries(
  rootDir: string,
  currentDir: string = rootDir,
): Promise<string[]> {
  const found: string[] = [];
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, fullPath).replaceAll('\\', '/');
    if (FORBIDDEN_DIST_ENTRY_RE.test(entry.name)) {
      found.push(relPath);
      continue;
    }
    if (entry.isDirectory()) {
      found.push(...(await findForbiddenDistEntries(rootDir, fullPath)));
    }
  }
  return found;
}

/**
 * Validates that `distDir` (`apps/web/dist` by default) is ready for production deploy:
 * - Contains no `data.staging-*`, `data.old-*` or `.staged-reports` entries anywhere;
 * - `data/manifest.json` exists, parses cleanly, has `source === "full"` and `upc.shardCount === 1000`;
 * - Every bundle URL in `manifest.json` exists in `distDir`;
 * - All 1,000 `<ddd>.json` UPC shard files exist under `data/upc/<release>/`.
 */
export async function checkDistData(distDir: string = WEB_DIST_DIR): Promise<CatalogManifest> {
  const resolvedDist = path.resolve(distDir);
  if (!existsSync(resolvedDist)) {
    throw new Error(`Deploy check failed: dist directory does not exist at ${resolvedDist}`);
  }

  const forbidden = await findForbiddenDistEntries(resolvedDist);
  if (forbidden.length > 0) {
    throw new Error(
      `Deploy check failed: leftover staging/backup entries found in ${resolvedDist}: ${forbidden.join(', ')}`,
    );
  }

  const manifestPath = path.join(resolvedDist, 'data', 'manifest.json');
  if (!existsSync(manifestPath)) {
    throw new Error(`Deploy check failed: missing ${manifestPath}`);
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(await readFile(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`Deploy check failed: invalid JSON in ${manifestPath}`, { cause: err });
  }

  const parsed = CatalogManifest.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error(
      `Deploy check failed: ${manifestPath} failed CatalogManifest validation: ${parsed.error.message}`,
    );
  }

  const manifest = parsed.data;
  if (manifest.source !== 'full') {
    throw new Error(
      `Deploy check failed: ${manifestPath} has source="${manifest.source}" (expected "full"). Run "npm run data:build" before building for deploy.`,
    );
  }

  const bundleUrls = [
    manifest.foods.url,
    manifest.exercises.url,
    manifest.words.url,
    manifest.blocklist.url,
  ];
  for (const url of bundleUrls) {
    const rel = url.replace(/^\//, '');
    const bundlePath = path.join(resolvedDist, rel);
    if (!existsSync(bundlePath)) {
      throw new Error(`Deploy check failed: missing bundle ${url} at ${bundlePath}`);
    }
  }

  const upcReleaseDir = path.join(resolvedDist, manifest.upc.baseUrl.replace(/^\//, ''));
  if (!existsSync(upcReleaseDir)) {
    throw new Error(`Deploy check failed: missing UPC release directory ${upcReleaseDir}`);
  }

  const shardEntries = new Set(await readdir(upcReleaseDir));
  const missingShards: string[] = [];
  for (let i = 0; i < UPC_SHARD_COUNT; i++) {
    const sf = `${String(i).padStart(3, '0')}.json`;
    if (!shardEntries.has(sf)) {
      missingShards.push(sf);
    }
  }
  if (missingShards.length > 0) {
    const preview = missingShards.slice(0, 5).join(', ');
    throw new Error(
      `Deploy check failed: missing ${missingShards.length} of ${UPC_SHARD_COUNT} UPC shard files in ${upcReleaseDir} (e.g. ${preview})`,
    );
  }

  return manifest;
}

function readDistDirArg(): string {
  const idx = process.argv.indexOf('--dist-dir');
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1] ?? WEB_DIST_DIR;
  }
  return WEB_DIST_DIR;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const manifest = await checkDistData(readDistDirArg());
    console.log(
      `[data:check-dist] OK: source=${manifest.source}, foods=${manifest.foods.count}, exercises=${manifest.exercises.count}, upcShards=${manifest.upc.shardCount} (release ${manifest.upc.release})`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[data:check-dist] ${msg}`);
    process.exitCode = 1;
  }
}
