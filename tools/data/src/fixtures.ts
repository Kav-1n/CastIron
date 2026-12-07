/**
 * `data:fixtures` — slices deterministic, schema-validated fixtures (`tools/data/fixtures/`,
 * ≤ 1 MB total) from the full `apps/web/public/data/` outputs according to
 * `tools/data/fixtures/select.json` (ARCHITECTURE §11.1; B2 §7).
 *
 * Enforces the fixture-subset property and coverage invariants:
 * - Every fixture item is byte-for-byte identical to its full-build item.
 * - Foods (~200): covers all 3 sources (`foundation`, `sr`, `fndds`), both basis units (`g`, `ml`),
 *   partial nutrient maps, 0-portion and multi-portion foods, and staple aliases.
 * - UPC: 3 complete shards from the full build.
 * - Exercises (~60+): covers every `Anchor`, `TrackingMode`, `LoadType`, `Equipment`, `RestClass`,
 *   unilateral flag and Castiron `fx:cs-*` addition.
 * - Words: the full 7,776-word EFF list.
 * - Blocklist: ~1,000 sorted entries from the full blocklist.
 */
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  ANCHORS,
  CATALOG_BASIS_UNITS,
  CATALOG_FOOD_SOURCES,
  CatalogBlocklistFile,
  CatalogExercisesFile,
  CatalogFoodsFile,
  CatalogManifest,
  CatalogWordsFile,
  EQUIPMENT,
  LOAD_TYPES,
  REST_CLASSES,
  TRACKING_MODES,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  SUBSTITUTION_CHAINS,
  TEMPLATE_EXERCISE_IDS,
  missingChainIds,
  unreachableChainMembers,
} from '@castiron/core/training';
import { canonicalPrettierJson, writeReportFile } from './lib/deterministic.ts';
import { FIXTURES_DIR, PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';

export const MAX_FIXTURES_TOTAL_BYTES = 1_000_000;

export const FixtureSelection = z.looseObject({
  format: z.literal(1),
  foodKeys: z
    .array(z.string().regex(/^usda:[1-9]\d{0,9}$/))
    .min(150)
    .max(250),
  upcShards: z.array(z.string().regex(/^\d{3}$/)).length(3),
  exerciseIds: z.array(z.string().startsWith('fx:')).min(50).max(160),
  words: z.literal('all'),
  blocklist: z.looseObject({
    count: z.int().min(800).max(1200),
    mustInclude: z.array(z.string().min(15).max(128)),
  }),
});
export type FixtureSelection = z.infer<typeof FixtureSelection>;

async function computeDirectoryBytes(dir: string): Promise<number> {
  let total = 0;
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      total += await computeDirectoryBytes(full);
    } else if (e.isFile()) {
      total += (await stat(full)).size;
    }
  }
  return total;
}

export async function buildFixtures(
  options: {
    publicDataDir?: string;
    fixturesDir?: string;
    reportsDir?: string;
  } = {},
): Promise<{
  totalBytes: number;
  foodCount: number;
  exerciseCount: number;
  blocklistCount: number;
}> {
  const publicDataDir = options.publicDataDir ?? PUBLIC_DATA_DIR;
  const fixturesDir = options.fixturesDir ?? FIXTURES_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;

  const selectPath = path.join(fixturesDir, 'select.json');
  const selection = FixtureSelection.parse(JSON.parse(await readFile(selectPath, 'utf8')));

  const selectedExerciseIdSet = new Set<string>(selection.exerciseIds);
  const missingFixtureTemplates = [
    ...new Set(TEMPLATE_EXERCISE_IDS.filter((id) => !selectedExerciseIdSet.has(id))),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const missingFixtureChains = missingChainIds(SUBSTITUTION_CHAINS, (id) =>
    selectedExerciseIdSet.has(id),
  );
  if (missingFixtureTemplates.length > 0 || missingFixtureChains.length > 0) {
    const parts: string[] = [];
    if (missingFixtureTemplates.length > 0) {
      parts.push(
        `missing template ids (${missingFixtureTemplates.length}): ${missingFixtureTemplates.join(', ')}`,
      );
    }
    if (missingFixtureChains.length > 0) {
      parts.push(
        `missing chain ids (${missingFixtureChains.length}): ${missingFixtureChains.join(', ')}`,
      );
    }
    throw new Error(`Fixture select.json substitution guard failed — ${parts.join('; ')}`);
  }

  const manifest = CatalogManifest.parse(
    JSON.parse(await readFile(path.join(publicDataDir, 'manifest.json'), 'utf8')),
  );

  const bundlePathFromUrl = (url: string): string =>
    path.join(publicDataDir, url.replace(/^\/data\//, ''));

  const [fullFoods, fullExercises, fullWords, fullBlocklist] = await Promise.all([
    readFile(bundlePathFromUrl(manifest.foods.url), 'utf8').then((s) =>
      CatalogFoodsFile.parse(JSON.parse(s)),
    ),
    readFile(bundlePathFromUrl(manifest.exercises.url), 'utf8').then((s) =>
      CatalogExercisesFile.parse(JSON.parse(s)),
    ),
    readFile(bundlePathFromUrl(manifest.words.url), 'utf8').then((s) =>
      CatalogWordsFile.parse(JSON.parse(s)),
    ),
    readFile(bundlePathFromUrl(manifest.blocklist.url), 'utf8').then((s) =>
      CatalogBlocklistFile.parse(JSON.parse(s)),
    ),
  ]);

  // 1. Foods subset
  const fullFoodsByKey = new Map(fullFoods.foods.map((f) => [f.key as string, f]));
  const selectedFoods = selection.foodKeys.map((k) => {
    const found = fullFoodsByKey.get(k);
    if (found === undefined) {
      throw new Error(`Fixture food key "${k}" in select.json not found in full foods bundle`);
    }
    return found;
  });
  selectedFoods.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  for (const src of CATALOG_FOOD_SOURCES) {
    if (!selectedFoods.some((f) => f.source === src)) {
      throw new Error(`Fixture foods missing source "${src}"`);
    }
  }
  for (const basis of CATALOG_BASIS_UNITS) {
    if (!selectedFoods.some((f) => f.basis === basis)) {
      throw new Error(`Fixture foods missing basis "${basis}"`);
    }
  }
  if (!selectedFoods.some((f) => f.portions.length >= 5)) {
    throw new Error('Fixture foods missing a multi-portion food (>= 5 portions)');
  }
  if (!selectedFoods.some((f) => f.nutrients.vitaminDMcg === undefined)) {
    throw new Error('Fixture foods missing an item with absent optional nutrients');
  }

  const fixtureFoodsFile = CatalogFoodsFile.parse({
    format: 1,
    release: fullFoods.release,
    count: selectedFoods.length,
    foods: selectedFoods,
  });

  // 2. Exercises subset
  const fullExById = new Map(fullExercises.exercises.map((e) => [e.id, e]));
  const selectedExercises = selection.exerciseIds.map((id) => {
    const found = fullExById.get(id);
    if (found === undefined) {
      throw new Error(
        `Fixture exercise id "${id}" in select.json not found in full exercises bundle`,
      );
    }
    return found;
  });
  selectedExercises.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const selectedExById = new Map(selectedExercises.map((e) => [e.id, e]));
  const unreachableInFixtures = unreachableChainMembers(SUBSTITUTION_CHAINS, selectedExById);
  if (unreachableInFixtures.length > 0) {
    throw new Error(
      `Fixture exercises unreachable chain members (${unreachableInFixtures.length}): ${unreachableInFixtures.map((u) => `${u.head} -> ${u.member}`).join(', ')}`,
    );
  }

  for (const anchor of ANCHORS) {
    if (!selectedExercises.some((e) => e.anchor === anchor)) {
      throw new Error(`Fixture exercises missing anchor "${anchor}"`);
    }
  }
  for (const tm of TRACKING_MODES) {
    if (!selectedExercises.some((e) => e.trackingMode === tm)) {
      throw new Error(`Fixture exercises missing trackingMode "${tm}"`);
    }
  }
  for (const lt of LOAD_TYPES) {
    if (!selectedExercises.some((e) => e.loadType === lt)) {
      throw new Error(`Fixture exercises missing loadType "${lt}"`);
    }
  }
  for (const eq of EQUIPMENT) {
    if (!selectedExercises.some((e) => e.equipment === eq)) {
      throw new Error(`Fixture exercises missing equipment "${eq}"`);
    }
  }
  for (const rc of REST_CLASSES) {
    if (!selectedExercises.some((e) => e.restClass === rc)) {
      throw new Error(`Fixture exercises missing restClass "${rc}"`);
    }
  }

  const fixtureExercisesFile = CatalogExercisesFile.parse({
    format: 1,
    source: fullExercises.source,
    count: selectedExercises.length,
    exercises: selectedExercises,
  });

  // 3. Words (full 7,776 list)
  const fixtureWordsFile = CatalogWordsFile.parse(fullWords);

  // 4. Blocklist (~1,000 entries, deterministic subset of fullBlocklist)
  const fullBlockSet = new Set(fullBlocklist.entries);
  const chosenBlockSet = new Set<string>();
  for (const must of selection.blocklist.mustInclude) {
    if (!fullBlockSet.has(must)) {
      throw new Error(`mustInclude blocklist entry "${must}" not present in full blocklist`);
    }
    chosenBlockSet.add(must);
  }
  const targetBlockCount = selection.blocklist.count;
  const totalFull = fullBlocklist.entries.length;
  for (let i = 0; chosenBlockSet.size < targetBlockCount && i < totalFull; i++) {
    const idx = Math.min(totalFull - 1, Math.floor((i * totalFull) / targetBlockCount));
    const candidate = fullBlocklist.entries[idx];
    if (candidate !== undefined) {
      chosenBlockSet.add(candidate);
    }
  }
  for (const entry of fullBlocklist.entries) {
    if (chosenBlockSet.size >= targetBlockCount) break;
    chosenBlockSet.add(entry);
  }
  const selectedBlockEntries = [...chosenBlockSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const fixtureBlocklistFile = CatalogBlocklistFile.parse({
    format: 1,
    source: fullBlocklist.source,
    count: selectedBlockEntries.length,
    entries: selectedBlockEntries,
  });

  // 5. UPC shards (3 complete shards from the full build)
  const upcRelease = manifest.upc.release;
  const fixtureUpcRoot = path.join(fixturesDir, 'upc');
  await rm(fixtureUpcRoot, { recursive: true, force: true });
  const fixtureUpcReleaseDir = path.join(fixtureUpcRoot, upcRelease);
  await mkdir(fixtureUpcReleaseDir, { recursive: true });

  const upcShardCounts: Record<string, number> = {};
  for (const shardId of selection.upcShards) {
    const srcShardPath = path.join(publicDataDir, 'upc', upcRelease, `${shardId}.json`);
    const parsedShard = UpcShardFile.parse(JSON.parse(await readFile(srcShardPath, 'utf8')));
    upcShardCounts[shardId] = Object.keys(parsedShard.items).length;
    await writeFile(
      path.join(fixtureUpcReleaseDir, `${shardId}.json`),
      await canonicalPrettierJson(parsedShard),
      'utf8',
    );
  }

  const [foodsJson, exercisesJson, wordsJson, blocklistJson] = await Promise.all([
    canonicalPrettierJson(fixtureFoodsFile),
    canonicalPrettierJson(fixtureExercisesFile),
    canonicalPrettierJson(fixtureWordsFile),
    canonicalPrettierJson(fixtureBlocklistFile),
  ]);

  await Promise.all([
    writeFile(path.join(fixturesDir, 'foods.json'), foodsJson, 'utf8'),
    writeFile(path.join(fixturesDir, 'exercises.json'), exercisesJson, 'utf8'),
    writeFile(path.join(fixturesDir, 'words.json'), wordsJson, 'utf8'),
    writeFile(path.join(fixturesDir, 'blocklist.json'), blocklistJson, 'utf8'),
  ]);

  const totalBytes = await computeDirectoryBytes(fixturesDir);
  if (totalBytes > MAX_FIXTURES_TOTAL_BYTES) {
    throw new Error(
      `Committed fixtures directory (${totalBytes} B) exceeds 1 MB limit (${MAX_FIXTURES_TOTAL_BYTES} B)`,
    );
  }

  await writeReportFile(reportsDir, 'fixtures', {
    script: 'fixtures',
    release: upcRelease,
    counts: {
      foods: fixtureFoodsFile.count,
      exercises: fixtureExercisesFile.count,
      words: fixtureWordsFile.count,
      blocklist: fixtureBlocklistFile.count,
      upcShards: upcShardCounts,
    },
    totalFixturesBytes: totalBytes,
  });

  return {
    totalBytes,
    foodCount: fixtureFoodsFile.count,
    exerciseCount: fixtureExercisesFile.count,
    blocklistCount: fixtureBlocklistFile.count,
  };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildFixtures();
  console.log(
    `[data:fixtures] wrote fixtures (${res.totalBytes} B total: foods=${res.foodCount}, exercises=${res.exerciseCount}, blocklist=${res.blocklistCount})`,
  );
}
