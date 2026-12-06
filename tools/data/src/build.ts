/**
 * `data:build` — runs all full data-pipeline stages in order inside a sibling staging directory,
 * then swaps into `apps/web/public/data/` only after every bundle, all 1,000 UPC shards and
 * `manifest.json` are verified (ARCHITECTURE §11.1):
 * `foods` → `upc` → `exercises` → `words` → `blocklist` → `manifest`.
 */
import { readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBlocklist } from './blocklist.ts';
import { buildExercises } from './exercises.ts';
import { buildFoods } from './foods.ts';
import { withStagedOutputDir, writeFileAtomic } from './lib/deterministic.ts';
import { PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { buildManifest } from './manifest.ts';
import { buildUpc } from './upc.ts';
import { buildWords } from './words.ts';

export async function buildAllData(
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    onAfterFoods?: () => Promise<void> | void;
  } = {},
): Promise<void> {
  const targetOutDir = options.outDir ?? PUBLIC_DATA_DIR;
  const targetReportsDir = options.reportsDir ?? REPORTS_DIR;
  const cacheOpt = options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {};

  await withStagedOutputDir(targetOutDir, async (stagingDir) => {
    const stagedReportsDir = path.join(stagingDir, '.staged-reports');

    const foods = await buildFoods({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      ...cacheOpt,
    });
    console.log(
      `[data:build] foods -> ${foods.filename} (${foods.count} items, ${foods.sizes.brotliBytes} B Brotli)`,
    );

    if (options.onAfterFoods !== undefined) {
      await options.onAfterFoods();
    }

    const upc = await buildUpc({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      ...cacheOpt,
    });
    console.log(
      `[data:build] upc -> ${upc.shardCount} shards (${upc.keptItems} items, release ${upc.release})`,
    );

    const exercises = await buildExercises({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      ...cacheOpt,
    });
    console.log(
      `[data:build] exercises -> ${exercises.filename} (${exercises.count} items, ${exercises.sizes.brotliBytes} B Brotli)`,
    );

    const words = await buildWords({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      ...cacheOpt,
    });
    console.log(
      `[data:build] words -> ${words.filename} (${words.count} words, ${words.sizes.brotliBytes} B Brotli)`,
    );

    const blocklist = await buildBlocklist({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      ...cacheOpt,
    });
    console.log(
      `[data:build] blocklist -> ${blocklist.filename} (${blocklist.count} entries, ${blocklist.sizes.brotliBytes} B Brotli)`,
    );

    const manifest = await buildManifest({
      outDir: stagingDir,
      reportsDir: stagedReportsDir,
      source: 'full',
    });
    console.log(`[data:build] manifest -> ready (release ${manifest.upc.release})`);

    // Flush staged reports into targetReportsDir and remove `.staged-reports` before directory swap
    const reportNames = (await readdir(stagedReportsDir)).sort();
    for (const rName of reportNames) {
      const content = await readFile(path.join(stagedReportsDir, rName));
      await writeFileAtomic(path.join(targetReportsDir, rName), content);
    }
    await rm(stagedReportsDir, { recursive: true, force: true });
  });
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await buildAllData();
}
