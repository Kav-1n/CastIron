/**
 * `data:manifest` — inspects `apps/web/public/data/`, validates every generated bundle against
 * `@castiron/core/schema` (`CatalogFoodsFile`, `CatalogExercisesFile`, `CatalogWordsFile`,
 * `CatalogBlocklistFile`, `UpcShardFile`), verifies filename `<hash12>` prefixes against SHA-256,
 * and writes `manifest.json` (ARCHITECTURE §3.2, §11.1, §11.5).
 */
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPC_SHARD_COUNT } from '@castiron/core/nutrition';
import {
  CatalogBlocklistFile,
  CatalogExercisesFile,
  CatalogFoodsFile,
  CatalogManifest,
  CatalogWordsFile,
  type ManifestSource,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  canonicalPrettyJson,
  readManifestSourceIfPresent,
  sha256Hex,
  shortHash12,
  writeFileAtomic,
  writeReportFile,
} from './lib/deterministic.ts';
import { PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';

async function findSingleHashedFile(outDir: string, prefix: string): Promise<string> {
  const entries = await readdir(outDir);
  const re = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.([0-9a-f]{12})\\.json$`,
  );
  const matches = entries.filter((e) => re.test(e)).sort();
  if (matches.length !== 1) {
    throw new Error(
      `Expected exactly 1 file matching "${prefix}.<hash12>.json" in ${outDir}, found ${matches.length}`,
    );
  }
  return matches[0] ?? '';
}

async function readAndVerifyBundle<T>(
  outDir: string,
  prefix: string,
  parse: (raw: unknown) => T,
): Promise<{ filename: string; sha256: string; parsed: T }> {
  const filename = await findSingleHashedFile(outDir, prefix);
  const buf = await readFile(path.join(outDir, filename));
  const sha256 = sha256Hex(buf);
  const expectedPrefix = `${prefix}.${shortHash12(sha256)}.json`;
  if (filename !== expectedPrefix) {
    throw new Error(
      `Hash mismatch on ${filename}: expected ${expectedPrefix} from SHA-256 ${sha256}`,
    );
  }
  const parsed = parse(JSON.parse(buf.toString('utf8')));
  return { filename, sha256, parsed };
}

export async function buildManifest(
  options: { outDir?: string; reportsDir?: string | null; source?: ManifestSource } = {},
): Promise<CatalogManifest> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir === undefined ? REPORTS_DIR : options.reportsDir;
  const source: ManifestSource = options.source ?? 'full';

  const [foodsRes, exercisesRes, wordsRes, blocklistRes] = await Promise.all([
    readAndVerifyBundle(outDir, 'foods-generic', (x) => CatalogFoodsFile.parse(x)),
    readAndVerifyBundle(outDir, 'exercises', (x) => CatalogExercisesFile.parse(x)),
    readAndVerifyBundle(outDir, 'words', (x) => CatalogWordsFile.parse(x)),
    readAndVerifyBundle(outDir, 'blocklist', (x) => CatalogBlocklistFile.parse(x)),
  ]);

  const upcBaseDir = path.join(outDir, 'upc');
  const releaseDirs = (await readdir(upcBaseDir, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  if (releaseDirs.length !== 1) {
    throw new Error(
      `Expected exactly 1 UPC release directory in ${upcBaseDir}, found ${releaseDirs.length}`,
    );
  }
  const release = releaseDirs[0] ?? '';
  const releaseDir = path.join(upcBaseDir, release);
  const shardFiles = (await readdir(releaseDir)).filter((f) => /^\d{3}\.json$/.test(f)).sort();
  if (shardFiles.length !== UPC_SHARD_COUNT) {
    throw new Error(
      `Expected exactly ${UPC_SHARD_COUNT} UPC shard files (<ddd>.json) in ${releaseDir}, found ${shardFiles.length}`,
    );
  }

  const shardsToCheck = [
    shardFiles[0] ?? '',
    shardFiles[Math.floor(shardFiles.length / 2)] ?? '',
    shardFiles[shardFiles.length - 1] ?? '',
  ];
  for (const sf of shardsToCheck) {
    if (sf === '') continue;
    const rawShard = JSON.parse(await readFile(path.join(releaseDir, sf), 'utf8')) as unknown;
    const parsedShard = UpcShardFile.parse(rawShard);
    if (parsedShard.release !== release) {
      throw new Error(
        `UPC shard ${sf} release "${parsedShard.release}" does not match directory "${release}"`,
      );
    }
  }

  const manifest = CatalogManifest.parse({
    format: 1,
    source,
    foods: {
      url: `/data/${foodsRes.filename}`,
      sha256: foodsRes.sha256,
      count: foodsRes.parsed.count,
    },
    exercises: {
      url: `/data/${exercisesRes.filename}`,
      sha256: exercisesRes.sha256,
      count: exercisesRes.parsed.count,
    },
    words: {
      url: `/data/${wordsRes.filename}`,
      sha256: wordsRes.sha256,
      count: wordsRes.parsed.count,
    },
    blocklist: {
      url: `/data/${blocklistRes.filename}`,
      sha256: blocklistRes.sha256,
      count: blocklistRes.parsed.count,
    },
    upc: {
      release,
      shardCount: UPC_SHARD_COUNT,
      baseUrl: `/data/upc/${release}/`,
    },
  });

  const manifestJson = canonicalPrettyJson(manifest);
  await writeFileAtomic(path.join(outDir, 'manifest.json'), manifestJson);

  if (reportsDir !== null) {
    await writeReportFile(reportsDir, 'manifest', {
      script: 'manifest',
      manifest,
    });
  }

  return manifest;
}

async function hasCompleteSiblingOutputs(outDir: string): Promise<boolean> {
  if (!existsSync(outDir)) return false;
  try {
    const entries = await readdir(outDir);
    for (const prefix of ['foods-generic', 'exercises', 'words', 'blocklist']) {
      const re = new RegExp(`^${prefix}\\.[0-9a-f]{12}\\.json$`);
      if (entries.filter((e) => re.test(e)).length !== 1) return false;
    }
    const upcBaseDir = path.join(outDir, 'upc');
    if (!existsSync(upcBaseDir)) return false;
    const releaseDirs = (await readdir(upcBaseDir, { withFileTypes: true })).filter((d) =>
      d.isDirectory(),
    );
    if (releaseDirs.length !== 1) return false;
    const rel = releaseDirs[0]?.name ?? '';
    const shardFiles = (await readdir(path.join(upcBaseDir, rel))).filter((f) =>
      /^\d{3}\.json$/.test(f),
    );
    return shardFiles.length === UPC_SHARD_COUNT;
  } catch {
    return false;
  }
}

/**
 * Rewrites `manifest.json` after a standalone stage (`data:foods`, `data:upc`, `data:exercises`,
 * `data:words`, `data:blocklist`) when the sibling bundles and 1,000 shards already exist in
 * `outDir`, preserving the previous `manifest.source` (`"full"` or `"fixtures"`; `"fixtures"` if
 * none, and reports are written only for `"full"`). When sibling bundles are absent, logs a clear
 * warning that the next web build will fall back to fixtures (R6b, S3).
 */
export async function refreshStandaloneManifest(options: {
  readonly outDir: string;
  readonly reportsDir: string | null;
  readonly preferredSource?: ManifestSource | null;
  readonly scriptName: string;
}): Promise<CatalogManifest | null> {
  if (!(await hasCompleteSiblingOutputs(options.outDir))) {
    console.warn(
      `[data:${options.scriptName}] WARNING: manifest.json was not written because sibling data bundles in ${options.outDir} are incomplete; the next web build will fall back to fixtures until all bundles exist.`,
    );
    return null;
  }
  const existingSource = await readManifestSourceIfPresent(options.outDir);
  const source: ManifestSource = existingSource ?? options.preferredSource ?? 'fixtures';
  return buildManifest({
    outDir: options.outDir,
    reportsDir: source === 'full' ? options.reportsDir : null,
    source,
  });
}

/**
 * `data:manifest` CLI: rewrites `manifest.json` for `outDir`, preserving its existing `source` (or
 * `"fixtures"` when there is no readable manifest, so `data:check-dist` fails closed). Reports are
 * written only for full data sets (B2 re-review 2, S2).
 */
export async function rebuildManifestPreservingSource(
  outDir: string = PUBLIC_DATA_DIR,
  reportsDir: string = REPORTS_DIR,
): Promise<CatalogManifest> {
  const source: ManifestSource = (await readManifestSourceIfPresent(outDir)) ?? 'fixtures';
  return buildManifest({ outDir, reportsDir: source === 'full' ? reportsDir : null, source });
}

function readCliFlagValue(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cliOutDir = readCliFlagValue('--out-dir') ?? PUBLIC_DATA_DIR;
  const cliReportsDir = readCliFlagValue('--reports-dir') ?? REPORTS_DIR;
  const manifest = await rebuildManifestPreservingSource(cliOutDir, cliReportsDir);
  console.log(
    `[data:manifest] wrote manifest.json (source=${manifest.source}, foods=${manifest.foods.count}, exercises=${manifest.exercises.count}, upcShards=${manifest.upc.shardCount})`,
  );
}
