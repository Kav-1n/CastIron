/**
 * `data:build` — runs all full data-pipeline stages in order (ARCHITECTURE §11.1):
 * `foods` → `upc` → `exercises` → `words` → `blocklist` → `manifest`.
 */
import { fileURLToPath } from 'node:url';
import { buildBlocklist } from './blocklist.ts';
import { buildExercises } from './exercises.ts';
import { buildFoods } from './foods.ts';
import { buildManifest } from './manifest.ts';
import { buildUpc } from './upc.ts';
import { buildWords } from './words.ts';

export async function buildAllData(
  options: { outDir?: string; reportsDir?: string; cacheDir?: string } = {},
): Promise<void> {
  const foods = await buildFoods(options);
  console.log(
    `[data:build] foods -> ${foods.filename} (${foods.count} items, ${foods.sizes.brotliBytes} B Brotli)`,
  );

  const upc = await buildUpc(options);
  console.log(
    `[data:build] upc -> ${upc.shardCount} shards (${upc.keptItems} items, release ${upc.release})`,
  );

  const exercises = await buildExercises(options);
  console.log(
    `[data:build] exercises -> ${exercises.filename} (${exercises.count} items, ${exercises.sizes.brotliBytes} B Brotli)`,
  );

  const words = await buildWords(options);
  console.log(
    `[data:build] words -> ${words.filename} (${words.count} words, ${words.sizes.brotliBytes} B Brotli)`,
  );

  const blocklist = await buildBlocklist(options);
  console.log(
    `[data:build] blocklist -> ${blocklist.filename} (${blocklist.count} entries, ${blocklist.sizes.brotliBytes} B Brotli)`,
  );

  const manifest = await buildManifest({
    ...(options.outDir !== undefined ? { outDir: options.outDir } : {}),
    ...(options.reportsDir !== undefined ? { reportsDir: options.reportsDir } : {}),
  });
  console.log(`[data:build] manifest -> ready (release ${manifest.upc.release})`);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await buildAllData();
}
