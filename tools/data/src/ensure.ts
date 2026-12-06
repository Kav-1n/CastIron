/**
 * `data:ensure` — offline prebuild hook for `apps/web` (ARCHITECTURE §11.1, §15).
 *
 * If `apps/web/public/data/manifest.json` already exists (e.g. from `npm run data:build` or an
 * earlier `data:ensure` run), exits cleanly as a no-op. Otherwise builds every bundle and
 * `manifest.json` deterministically from committed `tools/data/fixtures/` with zero network access
 * and without touching committed `tools/data/reports/`.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CatalogBlocklistFile,
  CatalogExercisesFile,
  CatalogFoodsFile,
  type CatalogManifest,
  CatalogWordsFile,
  UpcShardFile,
} from '@castiron/core/schema';
import { canonicalBundleJson, writeHashedBundle } from './lib/deterministic.ts';
import { FIXTURES_DIR, PUBLIC_DATA_DIR } from './lib/paths.ts';
import { buildManifest } from './manifest.ts';

export async function buildDataFromFixtures(
  options: { outDir?: string; fixturesDir?: string } = {},
): Promise<CatalogManifest> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const fixturesDir = options.fixturesDir ?? FIXTURES_DIR;

  const [foodsRaw, exercisesRaw, wordsRaw, blocklistRaw] = await Promise.all([
    readFile(path.join(fixturesDir, 'foods.json'), 'utf8'),
    readFile(path.join(fixturesDir, 'exercises.json'), 'utf8'),
    readFile(path.join(fixturesDir, 'words.json'), 'utf8'),
    readFile(path.join(fixturesDir, 'blocklist.json'), 'utf8'),
  ]);

  const foods = CatalogFoodsFile.parse(JSON.parse(foodsRaw));
  const exercises = CatalogExercisesFile.parse(JSON.parse(exercisesRaw));
  const words = CatalogWordsFile.parse(JSON.parse(wordsRaw));
  const blocklist = CatalogBlocklistFile.parse(JSON.parse(blocklistRaw));

  await Promise.all([
    writeHashedBundle(outDir, 'foods-generic', foods, { computeSizes: false }),
    writeHashedBundle(outDir, 'exercises', exercises, { computeSizes: false }),
    writeHashedBundle(outDir, 'words', words, { computeSizes: false }),
    writeHashedBundle(outDir, 'blocklist', blocklist, { computeSizes: false }),
  ]);

  const fixtureUpcRoot = path.join(fixturesDir, 'upc');
  const releaseDirs = (await readdir(fixtureUpcRoot, { withFileTypes: true }))
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  if (releaseDirs.length !== 1) {
    throw new Error(
      `Expected 1 UPC release folder in ${fixtureUpcRoot}, found ${releaseDirs.length}`,
    );
  }
  const release = releaseDirs[0] ?? '';

  const outUpcRoot = path.join(outDir, 'upc');
  await rm(outUpcRoot, { recursive: true, force: true });
  const outReleaseDir = path.join(outUpcRoot, release);
  await mkdir(outReleaseDir, { recursive: true });

  const srcReleaseDir = path.join(fixtureUpcRoot, release);
  const shardFiles = (await readdir(srcReleaseDir)).filter((f) => /^\d{3}\.json$/.test(f)).sort();

  for (const sf of shardFiles) {
    const shard = UpcShardFile.parse(
      JSON.parse(await readFile(path.join(srcReleaseDir, sf), 'utf8')),
    );
    await writeFile(path.join(outReleaseDir, sf), canonicalBundleJson(shard), 'utf8');
  }

  return buildManifest({ outDir, reportsDir: null });
}

export async function ensureDataBundles(
  options: { outDir?: string; fixturesDir?: string; force?: boolean } = {},
): Promise<{ builtFromFixtures: boolean; manifestPath: string }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const manifestPath = path.join(outDir, 'manifest.json');

  if (!options.force && existsSync(manifestPath)) {
    return { builtFromFixtures: false, manifestPath };
  }

  await buildDataFromFixtures(options);
  return { builtFromFixtures: true, manifestPath };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await ensureDataBundles();
  if (res.builtFromFixtures) {
    console.log(`[data:ensure] built offline data bundles from fixtures -> ${res.manifestPath}`);
  } else {
    console.log(`[data:ensure] manifest present -> ${res.manifestPath}`);
  }
}
