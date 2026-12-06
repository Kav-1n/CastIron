import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ANCHORS,
  CATALOG_BASIS_UNITS,
  CATALOG_FOOD_SOURCES,
  CatalogBlocklistFile,
  CatalogExercisesFile,
  CatalogFoodsFile,
  CatalogManifest,
  CatalogWordsFile,
  DATA_ATTRIBUTIONS,
  EQUIPMENT,
  LOAD_TYPES,
  REST_CLASSES,
  TRACKING_MODES,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  FIXTURES_DIR,
  MAX_FIXTURES_TOTAL_BYTES,
  REPO_ROOT,
  buildDataFromFixtures,
  buildFixtures,
  buildManifest,
  canonicalBundleJson,
  computeDistribution,
  ensureCachedSource,
  ensureDataBundles,
  filterBlocklistStreams,
  formatBrandedText,
  formatUsdaPortionLabel,
  normalizeUsdaNutrientId,
  parseCsvRows,
  parseEffWordlistLines,
  resolveUsdaNutrients,
  sha256Hex,
  transformExercisesCatalog,
  writeHashedBundle,
} from './index.ts';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), `castiron-b2-${prefix}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

async function listRelativeFiles(rootDir: string, currentDir: string = rootDir): Promise<string[]> {
  const out: string[] = [];
  const entries = (await readdir(currentDir, { withFileTypes: true })).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const e of entries) {
    const full = path.join(currentDir, e.name);
    if (e.isDirectory()) {
      out.push(...(await listRelativeFiles(rootDir, full)));
    } else if (e.isFile()) {
      out.push(path.relative(rootDir, full).replaceAll('\\', '/'));
    }
  }
  return out;
}

describe('[FD-1] USDA nutrient mapping and energy fallback chain', () => {
  it('follows 1008 -> 2047 -> 2048 -> 1062/4.184 -> 4P+4C+9F in exact order', () => {
    // 1. 1008 wins when all are present
    const r1 = resolveUsdaNutrients(
      new Map([
        ['1008', 210],
        ['2047', 205],
        ['2048', 200],
        ['1062', 900],
        ['1003', 10],
        ['1005', 20],
        ['1004', 5],
      ]),
    );
    expect(r1).toEqual({
      ok: true,
      energySource: '1008',
      nutrients: { energyKcal: 210, proteinG: 10, carbsG: 20, fatG: 5 },
    });

    // 2. 2047 (Atwater General) wins when 1008 is absent
    const r2 = resolveUsdaNutrients(
      new Map([
        ['2047', 205.1234],
        ['2048', 200],
        ['1062', 900],
      ]),
    );
    expect(r2).toEqual({
      ok: true,
      energySource: '2047',
      nutrients: { energyKcal: 205.123 },
    });

    // 3. 2048 (Atwater Specific) wins when 1008 and 2047 are absent
    const r3 = resolveUsdaNutrients(
      new Map([
        ['2048', 198.5],
        ['1062', 900],
      ]),
    );
    expect(r3).toEqual({
      ok: true,
      energySource: '2048',
      nutrients: { energyKcal: 198.5 },
    });

    // 4. 1062 (kJ / 4.184) wins when kcal energy ids are absent
    const r4 = resolveUsdaNutrients(new Map([['1062', 418.4]]));
    expect(r4).toEqual({
      ok: true,
      energySource: '1062_kj',
      nutrients: { energyKcal: 100 },
    });

    // 5. 4P + 4C + 9F fallback when all energy ids are absent
    const r5 = resolveUsdaNutrients(
      new Map([
        ['1003', 20],
        ['1005', 30],
        ['1004', 10],
      ]),
    );
    expect(r5).toEqual({
      ok: true,
      energySource: '4p_4c_9f',
      nutrients: { energyKcal: 290, proteinG: 20, carbsG: 30, fatG: 10 },
    });
  });

  it('maps secondary fallbacks (1085 fat, 1050 carbs, 1063 sugars, 1110 Vit D IU) and FNDDS nutrient_nbr', () => {
    expect(normalizeUsdaNutrientId('208')).toBe('1008');
    expect(normalizeUsdaNutrientId('203')).toBe('1003');
    expect(normalizeUsdaNutrientId('269')).toBe('2000');
    expect(normalizeUsdaNutrientId('999999')).toBeNull();

    const res = resolveUsdaNutrients(
      new Map([
        ['1008', 150],
        ['1085', 4.5],
        ['1050', 18.25],
        ['1063', 6.5],
        ['1110', 200], // 200 IU / 40 = 5 mcg
      ]),
    );
    expect(res).toEqual({
      ok: true,
      energySource: '1008',
      nutrients: {
        energyKcal: 150,
        fatG: 4.5,
        carbsG: 18.25,
        sugarsG: 6.5,
        vitaminDMcg: 5,
      },
    });
    if (res.ok) {
      // Unreported nutrients are absent, never synthesized as 0
      expect('proteinG' in res.nutrients).toBe(false);
      expect('sodiumMg' in res.nutrients).toBe(false);
    }
  });

  it('[FD-4] drops missing/negative energy but does NOT apply the ±25% plausibility filter in ETL', () => {
    expect(resolveUsdaNutrients(new Map([['1093', 38758]]))).toEqual({
      ok: false,
      reason: 'missing_energy',
    });
    expect(
      resolveUsdaNutrients(
        new Map([
          ['1008', 100],
          ['1257', -0.1],
        ]),
      ),
    ).toEqual({
      ok: false,
      reason: 'invalid_nutrient_value',
    });

    // Implausible label (500 kcal vs 1g P / 1g C / 1g F = 17 kcal) is kept so client shows "Check the label"
    const implausible = resolveUsdaNutrients(
      new Map([
        ['1008', 500],
        ['1003', 1],
        ['1005', 1],
        ['1004', 1],
      ]),
    );
    expect(implausible.ok).toBe(true);
  });
});

describe('CSV streaming, portion formatting, branded title-case and SHA-256 verification', () => {
  it('streams RFC 4180 CSV with BOM, quoted newlines and chunk-split escaped quotes', async () => {
    const chunks = [
      '\uFEFFid,name,note\r\n1,"Soup, ""Slow',
      '"", Kettle","line 1\nline 2"\r\n2,Plain,ok\r\n',
    ];
    const rows: string[][] = [];
    for await (const r of parseCsvRows(Readable.from(chunks))) {
      rows.push(r);
    }
    expect(rows).toEqual([
      ['id', 'name', 'note'],
      ['1', 'Soup, "Slow", Kettle', 'line 1\nline 2'],
      ['2', 'Plain', 'ok'],
    ]);
  });

  it('drops RACC/undetermined portions and formats Foundation, SR and FNDDS portions cleanly', () => {
    expect(
      formatUsdaPortionLabel({
        id: 1,
        seqNum: 1,
        amountStr: '1.0',
        unitName: 'RACC',
        portionDescription: '',
        modifier: '',
        gramWeight: 140,
      }),
    ).toBeNull();

    expect(
      formatUsdaPortionLabel({
        id: 2,
        seqNum: 2,
        amountStr: '',
        unitName: 'undetermined',
        portionDescription: 'Quantity not specified',
        modifier: '90000',
        gramWeight: 244,
      }),
    ).toBeNull();

    expect(
      formatUsdaPortionLabel({
        id: 3,
        seqNum: 1,
        amountStr: '1.0',
        unitName: 'cup',
        portionDescription: '',
        modifier: 'chopped',
        gramWeight: 140,
      }),
    ).toBe('1 cup, chopped');

    expect(
      formatUsdaPortionLabel({
        id: 4,
        seqNum: 1,
        amountStr: '',
        unitName: 'undetermined',
        portionDescription: '1 cup',
        modifier: '10205',
        gramWeight: 244,
      }),
    ).toBe('1 cup');
  });

  it('title-cases ALL-CAPS branded strings deterministically while preserving mixed case', () => {
    expect(formatBrandedText("CAMPBELL'S SLOW KETTLE SOUP WITH CHICKEN 15 OZ", 200)).toBe(
      "Campbell's Slow Kettle Soup with Chicken 15 oz",
    );
    expect(formatBrandedText('USDA CHOICE BBQ BEEF JERKY', 200)).toBe('USDA Choice BBQ Beef Jerky');
    expect(formatBrandedText('WESSON Vegetable Oil 1 GAL', 200)).toBe('WESSON Vegetable Oil 1 GAL');
    expect(computeDistribution([10, 20, 30, 40, 100])).toEqual({
      min: 10,
      median: 30,
      p95: 100,
      max: 100,
    });
  });

  it('fails loudly when a cached download fails SHA-256 verification', async () => {
    const dir = await makeTempDir('cache-tamper');
    const sourcesPath = path.join(dir, 'sources.json');
    const fakeCache = path.join(dir, 'cache');
    await mkdir(fakeCache, { recursive: true });
    await writeFile(path.join(fakeCache, 'eff_large_wordlist.txt'), 'tampered contents', 'utf8');
    await writeFile(
      sourcesPath,
      JSON.stringify({
        format: 1,
        usdaRelease: '2026-10-29',
        sources: {
          'eff-large-wordlist': {
            filename: 'eff_large_wordlist.txt',
            url: 'https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt',
            sha256: 'a'.repeat(64),
            bytes: 17,
            license: 'CC-BY-3.0-US',
            retrievedAt: '2026-12-06',
          },
        },
      }),
      'utf8',
    );

    await expect(
      ensureCachedSource('eff-large-wordlist', { cacheDir: fakeCache, sourcesPath }),
    ).rejects.toThrow(/SHA-256 mismatch/);
  });

  it('transforms exercises, blocklist and wordlist offline from small sample inputs', async () => {
    const builtEx = await transformExercisesCatalog(
      [
        {
          id: 'Barbell_Squat',
          name: 'Barbell Squat',
          force: 'push',
          level: 'intermediate',
          mechanic: 'compound',
          equipment: 'barbell',
          primaryMuscles: ['quadriceps'],
          secondaryMuscles: ['glutes', 'lower back'],
          instructions: ['Squat down and stand up.'],
          category: 'strength',
        },
      ],
      'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions\nBarbell_Squat,Barbell Back Squat,back squat,barbell,barbell,weightReps,squat,false,squat,1,heavyCompound,2.5,5,0,Brace and squat to depth.\n',
      'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\npendulum-squat,Pendulum Squat,,machine,plateLoaded,weightReps,squat,quadriceps,glutes,false,,,compound,5,10,0,intermediate,compound,push,Control the sled.\n',
    );
    expect(builtEx.invalidIdMismatches).toEqual([]);
    expect(builtEx.exercises.map((e) => e.id)).toEqual([
      'fx:Barbell_Squat',
      'fx:cs-pendulum-squat',
    ]);
    expect(builtEx.exercises[0]?.secondaryMuscles).toEqual(['glutes', 'lower-back']);

    const filteredBlock = await filterBlocklistStreams([
      () => Readable.from(['short', 'AAAAAAAAAAAAAAA', 'Password12345678', 'password12345678']),
    ]);
    expect(filteredBlock.entries).toEqual(['password12345678']);
    expect(filteredBlock.dropped.under_15_chars).toBe(1);
    expect(filteredBlock.dropped.repeated_single_char).toBe(1);
    expect(filteredBlock.dropped.duplicate).toBe(1);

    // Verify full 7,776-line wordlist parser offline using synthetic dice rolls
    const rolls: string[] = [];
    for (let a = 1; a <= 6; a++)
      for (let b = 1; b <= 6; b++)
        for (let c = 1; c <= 6; c++)
          for (let d = 1; d <= 6; d++)
            for (let e = 1; e <= 6; e++) {
              const word = [a, b, c, d, e].map((n) => String.fromCharCode(96 + n)).join('');
              rolls.push(`${a}${b}${c}${d}${e}\t${word}`);
            }
    const parsedWords = await parseEffWordlistLines(Readable.from(rolls));
    expect(parsedWords.words.length).toBe(7776);
  });
});

describe('Determinism, schema validation and fixture-subset property', () => {
  it('builds byte-identical outputs across two independent fixture builds and validates every schema', async () => {
    const dirA = await makeTempDir('det-a');
    const dirB = await makeTempDir('det-b');

    const resA1 = await ensureDataBundles({ outDir: dirA, fixturesDir: FIXTURES_DIR });
    expect(resA1.builtFromFixtures).toBe(true);

    // Second call when manifest.json exists is a no-op
    const resA2 = await ensureDataBundles({ outDir: dirA, fixturesDir: FIXTURES_DIR });
    expect(resA2.builtFromFixtures).toBe(false);

    const manifestB = await buildDataFromFixtures({ outDir: dirB, fixturesDir: FIXTURES_DIR });

    const filesA = await listRelativeFiles(dirA);
    const filesB = await listRelativeFiles(dirB);
    expect(filesA).toEqual(filesB);
    expect(filesA.length).toBe(8); // manifest + 4 bundles + 3 UPC shards

    for (const rel of filesA) {
      const [bytesA, bytesB] = await Promise.all([
        readFile(path.join(dirA, rel)),
        readFile(path.join(dirB, rel)),
      ]);
      expect(Buffer.compare(bytesA, bytesB), `byte mismatch on ${rel}`).toBe(0);
    }

    // Validate every emitted file against its core Zod schema and manifest SHA-256
    const manifest = CatalogManifest.parse(
      JSON.parse(await readFile(path.join(dirA, 'manifest.json'), 'utf8')),
    );
    expect(manifest).toEqual(manifestB);

    const checkEntry = async <T>(
      entry: { url: string; sha256: string; count: number },
      parse: (v: unknown) => T & { count: number },
    ): Promise<T> => {
      const filePath = path.join(dirA, entry.url.replace(/^\/data\//, ''));
      const raw = await readFile(filePath);
      expect(sha256Hex(raw)).toBe(entry.sha256);
      const parsed = parse(JSON.parse(raw.toString('utf8')));
      expect(parsed.count).toBe(entry.count);
      return parsed;
    };

    const foods = await checkEntry(manifest.foods, (v) => CatalogFoodsFile.parse(v));
    const exercises = await checkEntry(manifest.exercises, (v) => CatalogExercisesFile.parse(v));
    await checkEntry(manifest.words, (v) => CatalogWordsFile.parse(v));
    await checkEntry(manifest.blocklist, (v) => CatalogBlocklistFile.parse(v));

    // Coverage of edge cases in committed fixtures
    for (const src of CATALOG_FOOD_SOURCES) {
      expect(foods.foods.some((f) => f.source === src)).toBe(true);
    }
    for (const basis of CATALOG_BASIS_UNITS) {
      expect(foods.foods.some((f) => f.basis === basis)).toBe(true);
    }
    for (const anchor of ANCHORS) {
      expect(exercises.exercises.some((e) => e.anchor === anchor)).toBe(true);
    }
    for (const tm of TRACKING_MODES) {
      expect(exercises.exercises.some((e) => e.trackingMode === tm)).toBe(true);
    }
    for (const lt of LOAD_TYPES) {
      expect(exercises.exercises.some((e) => e.loadType === lt)).toBe(true);
    }
    for (const eq of EQUIPMENT) {
      expect(exercises.exercises.some((e) => e.equipment === eq)).toBe(true);
    }
    for (const rc of REST_CLASSES) {
      expect(exercises.exercises.some((e) => e.restClass === rc)).toBe(true);
    }

    const upcDir = path.join(dirA, 'upc', manifest.upc.release);
    const shardNames = await readdir(upcDir);
    expect(shardNames.length).toBe(3);
    for (const name of shardNames) {
      const shard = UpcShardFile.parse(JSON.parse(await readFile(path.join(upcDir, name), 'utf8')));
      expect(Object.keys(shard.items).length).toBeGreaterThan(0);
    }
  });

  it('preserves the fixture-subset property: every fixture item equals its full-build item', async () => {
    // Construct an offline superset "full build" from committed fixtures + extra items in a temp dir,
    // run buildFixtures() into a fresh fixtures directory, and assert every sliced item equals the
    // corresponding item in the full build.
    const supersetPublicDir = await makeTempDir('superset-public');
    const outFixturesDir = await makeTempDir('sliced-fixtures');
    const outReportsDir = await makeTempDir('sliced-reports');

    const [baseFoods, baseExercises, baseWords, baseBlocklist, selectRaw] = await Promise.all([
      readFile(path.join(FIXTURES_DIR, 'foods.json'), 'utf8').then((s) =>
        CatalogFoodsFile.parse(JSON.parse(s)),
      ),
      readFile(path.join(FIXTURES_DIR, 'exercises.json'), 'utf8').then((s) =>
        CatalogExercisesFile.parse(JSON.parse(s)),
      ),
      readFile(path.join(FIXTURES_DIR, 'words.json'), 'utf8').then((s) =>
        CatalogWordsFile.parse(JSON.parse(s)),
      ),
      readFile(path.join(FIXTURES_DIR, 'blocklist.json'), 'utf8').then((s) =>
        CatalogBlocklistFile.parse(JSON.parse(s)),
      ),
      readFile(path.join(FIXTURES_DIR, 'select.json'), 'utf8'),
    ]);

    const extraFood = {
      key: 'usda:999999999' as const,
      fdcId: 999999999,
      source: 'foundation' as const,
      name: 'Extra Non-Fixture Food',
      aliases: [],
      category: 'Vegetables and Vegetable Products',
      basis: 'g' as const,
      nutrients: { energyKcal: 42, proteinG: 2 },
      portions: [],
    };
    const supersetFoods = [...baseFoods.foods, extraFood].sort((a, b) =>
      a.key < b.key ? -1 : a.key > b.key ? 1 : 0,
    );
    const fullFoodsBundle = CatalogFoodsFile.parse({
      format: 1,
      release: baseFoods.release,
      count: supersetFoods.length,
      foods: supersetFoods,
    });

    const firstBaseExercise = baseExercises.exercises[0];
    if (firstBaseExercise === undefined) {
      throw new Error('Expected at least one fixture exercise');
    }
    const extraEx = {
      ...firstBaseExercise,
      id: 'fx:cs-zz-extra-non-fixture',
      name: 'Extra Non-Fixture Lift',
    };
    const supersetEx = [...baseExercises.exercises, extraEx].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    const fullExBundle = CatalogExercisesFile.parse({
      format: 1,
      source: baseExercises.source,
      count: supersetEx.length,
      exercises: supersetEx,
    });

    const supersetBlock = [...baseBlocklist.entries, 'zzzzzzzzzzzzzzz1'].sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const fullBlockBundle = CatalogBlocklistFile.parse({
      format: 1,
      source: baseBlocklist.source,
      count: supersetBlock.length,
      entries: supersetBlock,
    });

    await Promise.all([
      writeHashedBundle(supersetPublicDir, 'foods-generic', fullFoodsBundle, {
        computeSizes: false,
      }),
      writeHashedBundle(supersetPublicDir, 'exercises', fullExBundle, { computeSizes: false }),
      writeHashedBundle(supersetPublicDir, 'words', baseWords, { computeSizes: false }),
      writeHashedBundle(supersetPublicDir, 'blocklist', fullBlockBundle, { computeSizes: false }),
    ]);

    const release = baseFoods.release;
    const upcOutDir = path.join(supersetPublicDir, 'upc', release);
    await mkdir(upcOutDir, { recursive: true });
    const fixtureShardDir = path.join(FIXTURES_DIR, 'upc', release);
    for (const sf of await readdir(fixtureShardDir)) {
      await writeFile(path.join(upcOutDir, sf), await readFile(path.join(fixtureShardDir, sf)));
    }
    // Add an extra non-selected shard
    await writeFile(
      path.join(upcOutDir, '001.json'),
      canonicalBundleJson({ format: 1, release, items: {} }),
      'utf8',
    );

    await buildManifest({ outDir: supersetPublicDir, reportsDir: null });
    await writeFile(path.join(outFixturesDir, 'select.json'), selectRaw, 'utf8');

    await buildFixtures({
      publicDataDir: supersetPublicDir,
      fixturesDir: outFixturesDir,
      reportsDir: outReportsDir,
    });

    const slicedFoods = CatalogFoodsFile.parse(
      JSON.parse(await readFile(path.join(outFixturesDir, 'foods.json'), 'utf8')),
    );
    const fullFoodMap = new Map(fullFoodsBundle.foods.map((f) => [f.key, f]));
    for (const item of slicedFoods.foods) {
      expect(item).toEqual(fullFoodMap.get(item.key));
    }

    const slicedExercises = CatalogExercisesFile.parse(
      JSON.parse(await readFile(path.join(outFixturesDir, 'exercises.json'), 'utf8')),
    );
    const fullExMap = new Map(fullExBundle.exercises.map((e) => [e.id, e]));
    for (const ex of slicedExercises.exercises) {
      expect(ex).toEqual(fullExMap.get(ex.id));
    }

    const slicedWords = CatalogWordsFile.parse(
      JSON.parse(await readFile(path.join(outFixturesDir, 'words.json'), 'utf8')),
    );
    expect(slicedWords).toEqual(baseWords);

    const slicedBlock = CatalogBlocklistFile.parse(
      JSON.parse(await readFile(path.join(outFixturesDir, 'blocklist.json'), 'utf8')),
    );
    const fullBlockSet = new Set(fullBlockBundle.entries);
    for (const entry of slicedBlock.entries) {
      expect(fullBlockSet.has(entry)).toBe(true);
    }
  });

  it('[PL-5] keeps committed fixtures <= 1 MB and matches DATA_ATTRIBUTIONS in docs/DATA_LICENSES.md', async () => {
    const fixtureFiles = await listRelativeFiles(FIXTURES_DIR);
    let totalBytes = 0;
    for (const rel of fixtureFiles) {
      const s = await stat(path.join(FIXTURES_DIR, rel));
      expect(s.size, `fixture ${rel} > 1 MB`).toBeLessThanOrEqual(MAX_FIXTURES_TOTAL_BYTES);
      totalBytes += s.size;
    }
    expect(totalBytes).toBeLessThanOrEqual(MAX_FIXTURES_TOTAL_BYTES);

    const licensesDoc = await readFile(path.join(REPO_ROOT, 'docs/DATA_LICENSES.md'), 'utf8');
    for (const attr of DATA_ATTRIBUTIONS) {
      expect(licensesDoc).toContain(attr.attribution);
    }
  });
});
