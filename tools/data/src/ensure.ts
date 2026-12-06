/**
 * `data:ensure` — offline prebuild hook for `apps/web` (ARCHITECTURE §11.1, §15).
 *
 * Verifies that `apps/web/public/data/manifest.json` exists, parses cleanly, and every bundle URL
 * plus all 1,000 UPC shard files exist on disk. If valid and complete, exits cleanly as a no-op;
 * otherwise builds every bundle, all 1,000 shard files (3 real fixture shards + 997 empty shards)
 * and `manifest.json` (`source: "fixtures"`) into a staging directory and swaps it in atomically.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UPC_SHARD_COUNT } from '@castiron/core/nutrition';
import {
  CatalogBlocklistFile,
  CatalogExercisesFile,
  CatalogFoodsFile,
  CatalogManifest,
  CatalogWordsFile,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  type StagedOutputOptions,
  canonicalBundleJson,
  readManifestSourceIfPresent,
  recoverStagedOutputDir,
  withStagedOutputDir,
  writeHashedBundle,
} from './lib/deterministic.ts';
import { FIXTURES_DIR, PUBLIC_DATA_DIR } from './lib/paths.ts';
import { buildManifest } from './manifest.ts';

export async function isDataOutputComplete(outDir: string): Promise<boolean> {
  const manifestPath = path.join(outDir, 'manifest.json');
  if (!existsSync(manifestPath)) return false;

  let manifest: CatalogManifest;
  try {
    const raw: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
    const parsed = CatalogManifest.safeParse(raw);
    if (!parsed.success) return false;
    manifest = parsed.data;
  } catch {
    return false;
  }

  const bundleUrls = [
    manifest.foods.url,
    manifest.exercises.url,
    manifest.words.url,
    manifest.blocklist.url,
  ];
  for (const url of bundleUrls) {
    const rel = url.replace(/^\/data\//, '');
    if (!existsSync(path.join(outDir, rel))) {
      return false;
    }
  }

  const upcReleaseDir = path.join(outDir, manifest.upc.baseUrl.replace(/^\/data\//, ''));
  let entries: Set<string>;
  try {
    entries = new Set(await readdir(upcReleaseDir));
  } catch {
    return false;
  }
  for (let i = 0; i < UPC_SHARD_COUNT; i++) {
    const shardName = `${String(i).padStart(3, '0')}.json`;
    if (!entries.has(shardName)) {
      return false;
    }
  }

  return true;
}

export async function buildDataFromFixtures(
  options: {
    outDir?: string;
    fixturesDir?: string;
    stagingOptions?: StagedOutputOptions;
    onAfterFoods?: () => Promise<void> | void;
  } = {},
): Promise<CatalogManifest> {
  const targetOutDir = options.outDir ?? PUBLIC_DATA_DIR;
  const fixturesDir = options.fixturesDir ?? FIXTURES_DIR;

  return withStagedOutputDir(
    targetOutDir,
    async (stagingDir) => {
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

      await writeHashedBundle(stagingDir, 'foods-generic', foods, { computeSizes: false });

      if (options.onAfterFoods !== undefined) {
        await options.onAfterFoods();
      }

      await Promise.all([
        writeHashedBundle(stagingDir, 'exercises', exercises, { computeSizes: false }),
        writeHashedBundle(stagingDir, 'words', words, { computeSizes: false }),
        writeHashedBundle(stagingDir, 'blocklist', blocklist, { computeSizes: false }),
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

      const outReleaseDir = path.join(stagingDir, 'upc', release);
      await mkdir(outReleaseDir, { recursive: true });

      const srcReleaseDir = path.join(fixtureUpcRoot, release);
      const fixtureShardFiles = new Set(
        (await readdir(srcReleaseDir)).filter((f) => /^\d{3}\.json$/.test(f)),
      );

      const fixtureShardBufs = new Map<string, Buffer>();
      for (const sf of fixtureShardFiles) {
        const shard = UpcShardFile.parse(
          JSON.parse(await readFile(path.join(srcReleaseDir, sf), 'utf8')),
        );
        fixtureShardBufs.set(sf, Buffer.from(canonicalBundleJson(shard), 'utf8'));
      }

      const emptyShardBuf = Buffer.from(
        canonicalBundleJson(UpcShardFile.parse({ format: 1, release, items: {} })),
        'utf8',
      );

      const BATCH_SIZE = 100;
      for (let start = 0; start < UPC_SHARD_COUNT; start += BATCH_SIZE) {
        const writes: Promise<void>[] = [];
        const end = Math.min(UPC_SHARD_COUNT, start + BATCH_SIZE);
        for (let i = start; i < end; i++) {
          const sf = `${String(i).padStart(3, '0')}.json`;
          const buf = fixtureShardBufs.get(sf) ?? emptyShardBuf;
          writes.push(writeFile(path.join(outReleaseDir, sf), buf));
        }
        await Promise.all(writes);
      }

      return buildManifest({ outDir: stagingDir, reportsDir: null, source: 'fixtures' });
    },
    options.stagingOptions,
  );
}

export async function ensureDataBundles(
  options: {
    outDir?: string;
    fixturesDir?: string;
    stagingOptions?: StagedOutputOptions;
    force?: boolean;
  } = {},
): Promise<{ builtFromFixtures: boolean; manifestPath: string }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const manifestPath = path.join(outDir, 'manifest.json');

  // Clean stale staging directories (including on no-op runs, S5) and restore an interrupted swap
  // (backup present, target missing) before judging completeness so a full dataset is never
  // overwritten with fixtures (B2 re-review 2, S1).
  await recoverStagedOutputDir(outDir, options.stagingOptions);

  if (!options.force && (await isDataOutputComplete(outDir))) {
    return { builtFromFixtures: false, manifestPath };
  }

  const previousSource = await readManifestSourceIfPresent(outDir);
  if (previousSource === 'full') {
    console.warn(
      `[data:ensure] WARNING: replacing an incomplete or forced full-dataset manifest at ${manifestPath} (source="full") with offline fixture bundles (source="fixtures"). Run "npm run data:build" to restore the full dataset.`,
    );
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
