import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UPC_SHARD_COUNT,
  normalizeGtin,
  restrictedCirculationClass,
} from '@castiron/core/nutrition';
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
  DataAttribution,
  EQUIPMENT,
  LOAD_TYPES,
  REST_CLASSES,
  SECLISTS_MIT_NOTICE,
  TRACKING_MODES,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  CURATION_DIR,
  FIXTURES_DIR,
  MAX_FIXTURES_TOTAL_BYTES,
  PLAUSIBILITY_PER_100G,
  REPO_ROOT,
  buildAllData,
  buildDataFromFixtures,
  buildFixtures,
  buildFoods,
  buildManifest,
  buildUpcShardsFromZip,
  canonicalBundleJson,
  checkDistData,
  cleanHouseholdServing,
  computeDistribution,
  decodeHtmlEntities,
  ensureCachedSource,
  ensureDataBundles,
  filterBlocklistStreams,
  formatBrandedText,
  formatUsdaPortionLabel,
  isPhysicallyPlausible,
  normalizeServingUnit,
  normalizeUsdaBrandedGtin,
  normalizeUsdaNutrientId,
  openZipEntryStream,
  parseCsvRows,
  parseEffWordlistLines,
  readManifestSourceIfPresent,
  rebuildManifestPreservingSource,
  refreshStandaloneManifest,
  resolveUsdaNutrients,
  sha256Hex,
  stagingSlugForTarget,
  transformExercisesCatalog,
  withStagedOutputDir,
  writeHashedBundle,
} from './index.ts';

const execFileAsync = promisify(execFile);

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), `castiron-b2-${prefix}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  vi.restoreAllMocks();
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

/** Builds a minimal uncompressed (method 0) ZIP archive buffer in memory for offline tests. */
function buildStoredZipBuffer(files: Readonly<Record<string, string>>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;
  const names = Object.keys(files);

  for (const name of names) {
    const nameBuf = Buffer.from(name, 'utf8');
    const dataBuf = Buffer.from(files[name] ?? '', 'utf8');
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt32LE(0, 14);
    lfh.writeUInt32LE(dataBuf.length, 18);
    lfh.writeUInt32LE(dataBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(0, 10);
    cdh.writeUInt32LE(0, 16);
    cdh.writeUInt32LE(dataBuf.length, 20);
    cdh.writeUInt32LE(dataBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt32LE(offset, 42);

    localParts.push(lfh, nameBuf, dataBuf);
    cdParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

const BRANDED_HEADER =
  'fdc_id,brand_owner,brand_name,subbrand_name,gtin_upc,ingredients,not_a_significant_source_of,serving_size,serving_size_unit,household_serving_fulltext,branded_food_category,data_source,package_weight,modified_date,available_date,market_country,discontinued_date,preparation_state_code,trade_channel,short_description,material_code';
const FOOD_HEADER = 'fdc_id,data_type,description,food_category_id,publication_date';
const FOOD_NUTRIENT_HEADER = 'id,fdc_id,nutrient_id,amount';

function makeBrandedRow(fields: {
  fdcId: number;
  brandOwner?: string;
  brandName?: string;
  gtin: string;
  servingSize?: string;
  servingUnit?: string;
  household?: string;
  availableDate?: string;
  discontinuedDate?: string;
}): string {
  const cols = Array.from({ length: 21 }, () => '');
  cols[0] = String(fields.fdcId);
  cols[1] = fields.brandOwner ?? '';
  cols[2] = fields.brandName ?? '';
  cols[4] = fields.gtin;
  cols[7] = fields.servingSize ?? '30';
  cols[8] = fields.servingUnit ?? 'g';
  cols[9] = fields.household ?? '';
  cols[14] = fields.availableDate ?? '2024-01-01';
  cols[16] = fields.discontinuedDate ?? '';
  return cols
    .map((c) => (c.includes(',') || c.includes('"') ? `"${c.replaceAll('"', '""')}"` : c))
    .join(',');
}

describe('[FD-1] USDA nutrient mapping, strict 3-macro fallback, R2 plausibility bounds and R6d density rounding', () => {
  it('follows 1008 -> 2047 -> 2048 -> 1062/4.184 -> 4P+4C+9F (only when all 3 macros exist)', () => {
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

    const r4 = resolveUsdaNutrients(new Map([['1062', 418.4]]));
    expect(r4).toEqual({
      ok: true,
      energySource: '1062_kj',
      nutrients: { energyKcal: 100 },
    });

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

    const r5Alt = resolveUsdaNutrients(
      new Map([
        ['1003', 10],
        ['1050', 20],
        ['1085', 5],
      ]),
    );
    expect(r5Alt).toEqual({
      ok: true,
      energySource: '4p_4c_9f',
      nutrients: { energyKcal: 165, proteinG: 10, carbsG: 20, fatG: 5 },
    });
  });

  it('Issue #1 & R6d: drops partial-macro records without energy, keeps SR duplicates, and rounds gPerMl before scaling', async () => {
    expect(resolveUsdaNutrients(new Map([['1003', 1.25]]))).toEqual({
      ok: false,
      reason: 'missing_energy',
    });
    expect(
      resolveUsdaNutrients(
        new Map([
          ['1003', 0.2],
          ['1004', 0.25],
        ]),
      ),
    ).toEqual({ ok: false, reason: 'missing_energy' });
    expect(resolveUsdaNutrients(new Map([['1085', 94]]))).toEqual({
      ok: false,
      reason: 'missing_energy',
    });

    const tmp = await makeTempDir('issue1-foods');
    const cacheDir = path.join(tmp, 'cache');
    const outDir = path.join(tmp, 'out');
    const reportsDir = path.join(tmp, 'reports');
    await mkdir(cacheDir, { recursive: true });

    const longCategory120 = `${'Beverages and Liquid Refreshments '.repeat(4)}Extra`.slice(0, 120);

    // R6d check: 1 fl oz = 29.5735295625 ml, gram_weight = 30.5 g => unrounded density = 1.03132769...
    // Rounded gPerMl = 1.031; 52 kcal * 1.031 = 53.612 (agrees with value * gPerMl!).
    const foundationZip = buildStoredZipBuffer({
      'measure_unit.csv': 'id,name\n1000,fl oz\n',
      'food_category.csv': `id,code,description\n1,0100,${longCategory120}\n`,
      'food.csv': [
        FOOD_HEADER,
        '2758986,foundation_food,"Mayonnaise, Regular",1,2026-10-29',
        '2758987,foundation_food,"Salad dressing, Italian dressing, commercial, regular",1,2026-10-29',
        '2705384,foundation_food,"Milk, NFS",1,2026-10-29',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '1,2758986,1003,1.25',
        '2,2758987,1003,0.1',
        '3,2758987,1004,0.22',
        '4,2705384,1008,52',
        '5,2705384,1003,1.0004',
      ].join('\n'),
      'food_portion.csv':
        'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight\n10,2705384,1,1,1000,,,30.5\n',
    });

    const srZip = buildStoredZipBuffer({
      'measure_unit.csv': 'id,name\n1001,tbsp\n',
      'food_category.csv': 'id,code,description\n2,0400,Fats and Oils\n',
      'food.csv': [
        FOOD_HEADER,
        '171019,sr_legacy_food,"Salad dressing, italian dressing, commercial, regular",2,2018-04-01',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '10,171019,1008,240',
        '11,171019,1003,0.4',
        '12,171019,1004,23.9',
        '13,171019,1005,6.8',
      ].join('\n'),
      'food_portion.csv':
        'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight\n20,171019,1,1,1001,,,14.7\n',
    });

    const surveyZip = buildStoredZipBuffer({
      'measure_unit.csv': 'id,name\n',
      'wweia_food_category.csv': 'wweia_food_category,wweia_food_category_description\n',
      'survey_fndds_food.csv': 'fdc_id,food_code,wweia_category_number\n',
      'food.csv': `${FOOD_HEADER}\n`,
      'food_nutrient.csv': `${FOOD_NUTRIENT_HEADER}\n`,
      'food_portion.csv':
        'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight\n',
    });

    const writePinned = async (filename: string, buf: Buffer) => {
      await writeFile(path.join(cacheDir, filename), buf);
      return {
        filename,
        url: `https://example.invalid/${filename}`,
        sha256: sha256Hex(buf),
        bytes: buf.length,
        license: 'CC0-1.0',
        retrievedAt: '2026-12-06',
      };
    };

    const sourcesPath = path.join(tmp, 'sources.json');
    await writeFile(
      sourcesPath,
      JSON.stringify({
        format: 1,
        usdaRelease: '2026-10-29',
        sources: {
          'usda-foundation': await writePinned('foundation.zip', foundationZip),
          'usda-sr-legacy': await writePinned('sr.zip', srZip),
          'usda-survey': await writePinned('survey.zip', surveyZip),
        },
      }),
      'utf8',
    );

    const aliasesPath = path.join(tmp, 'aliases.csv');
    await writeFile(aliasesPath, 'fdcId,aliases\n171019,italian dressing\n', 'utf8');

    // Standalone buildFoods without sibling bundles warns cleanly (R6b)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const foodsRes = await buildFoods({
      outDir,
      reportsDir,
      cacheDir,
      sourcesPath,
      aliasesPath,
    });
    expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/\[data:foods\] WARNING/));
    warnSpy.mockRestore();

    const foodsBundle = CatalogFoodsFile.parse(
      JSON.parse(await readFile(foodsRes.filePath, 'utf8')),
    );
    expect(foodsBundle.foods.map((f) => f.key)).toEqual(['usda:171019', 'usda:2705384']);
    const italian = foodsBundle.foods.find((f) => f.fdcId === 171019);
    expect(italian?.nutrients.energyKcal).toBe(240);
    expect(italian?.aliases).toEqual(['italian dressing']);

    // R6d: gPerMl rounded first to 1.031, so 52 * 1.031 = 53.612 (exact match, not 53.629)
    const milk = foodsBundle.foods.find((f) => f.fdcId === 2705384);
    expect(milk?.category?.length).toBeLessThanOrEqual(100);
    expect(milk?.basis).toBe('ml');
    expect(milk?.gPerMl).toBe(1.031);
    expect(milk?.nutrients.energyKcal).toBe(53.612);

    // Orphaned alias fails loudly
    const badAliasesPath = path.join(tmp, 'bad-aliases.csv');
    await writeFile(badAliasesPath, 'fdcId,aliases\n2758986,mayo\n', 'utf8');
    await expect(
      buildFoods({
        outDir: path.join(tmp, 'out-bad'),
        reportsDir,
        cacheDir,
        sourcesPath,
        aliasesPath: badAliasesPath,
        updateManifest: false,
      }),
    ).rejects.toThrow(/aliases\.csv references missing\/deduplicated fdcIds: 2758986/);

    // UPC item with protein only dropped as missing_energy
    const brandedZip = buildStoredZipBuffer({
      'branded_food.csv': [
        BRANDED_HEADER,
        makeBrandedRow({ fdcId: 5001, brandName: 'ACME', gtin: '0012345678905' }),
        makeBrandedRow({ fdcId: 5002, brandName: 'ACME', gtin: '0012345678912' }),
      ].join('\n'),
      'food.csv': [
        FOOD_HEADER,
        '5001,branded_food,PROTEIN ONLY SQUID,1,2026-10-29',
        '5002,branded_food,COMPLETE CRACKERS,1,2026-10-29',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '1,5001,1003,21.5',
        '2,5002,1003,10',
        '3,5002,1004,10',
        '4,5002,1005,60',
      ].join('\n'),
    });
    const brandedZipPath = path.join(tmp, 'branded.zip');
    await writeFile(brandedZipPath, brandedZip);

    const upcOut = path.join(tmp, 'upc-out');
    const upcRes = await buildUpcShardsFromZip(brandedZipPath, '2026-10-29', upcOut, {
      alreadyStaged: true,
    });
    expect(upcRes.dropped.missing_energy).toBe(1);
    expect(upcRes.keptItems).toBe(1);
    expect(upcRes.energyFallbacks['4p_4c_9f']).toBe(1);
  }, 30_000);

  it('R2: enforces updated FDA-rounding plausibility bounds at every exact edge for g and ml without clamping', () => {
    expect(PLAUSIBILITY_PER_100G).toEqual({
      energyKcal: 950,
      singleGramNutrient: 105,
      macroSumG: 115,
      sodiumMg: 40_000,
      mlMultiplier: 1.5,
    });

    // Single rounding proof: raw 1.0004 * scaleFactor 1.4 = 1.40056 -> round3 = 1.401
    const singleRounded = resolveUsdaNutrients(
      new Map([
        ['1008', 50],
        ['1003', 1.0004],
      ]),
      { scaleFactor: 1.4, basis: 'ml' },
    );
    expect(singleRounded).toEqual({
      ok: true,
      energySource: '1008',
      nutrients: { energyKcal: 70, proteinG: 1.401 },
    });

    // FDA-rounded 14 g oil serving (130 kcal / 14 g = 928.571 kcal/100g, 100g fat) is kept UNCLAMPED
    const fdaOil = resolveUsdaNutrients(
      new Map([
        ['1008', 928.571],
        ['1004', 100],
        ['1003', 0],
        ['1005', 0],
      ]),
    );
    expect(fdaOil).toEqual({
      ok: true,
      energySource: '1008',
      nutrients: { energyKcal: 928.571, fatG: 100, proteinG: 0, carbsG: 0 },
    });

    // Edge tests per 100 g:
    expect(isPhysicallyPlausible({ energyKcal: 950 }, 'g')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 950.001 }, 'g')).toBe(false);

    for (const key of ['proteinG', 'carbsG', 'fatG', 'sugarsG', 'fiberG'] as const) {
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 105 }, 'g')).toBe(true);
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 105.001 }, 'g')).toBe(false);
    }

    expect(
      isPhysicallyPlausible({ energyKcal: 500, proteinG: 45, carbsG: 45, fatG: 25 }, 'g'),
    ).toBe(true); // sum = 115
    expect(
      isPhysicallyPlausible({ energyKcal: 500, proteinG: 45, carbsG: 45, fatG: 25.001 }, 'g'),
    ).toBe(false); // sum = 115.001

    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 40_000 }, 'g')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 40_000.001 }, 'g')).toBe(false);

    // Edge tests per 100 ml (every bound × 1.5):
    expect(isPhysicallyPlausible({ energyKcal: 1425 }, 'ml')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 1425.001 }, 'ml')).toBe(false);

    for (const key of ['proteinG', 'carbsG', 'fatG', 'sugarsG', 'fiberG'] as const) {
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 157.5 }, 'ml')).toBe(true);
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 157.501 }, 'ml')).toBe(false);
    }

    expect(
      isPhysicallyPlausible({ energyKcal: 600, proteinG: 65, carbsG: 65, fatG: 42.5 }, 'ml'),
    ).toBe(true); // sum = 172.5
    expect(
      isPhysicallyPlausible({ energyKcal: 600, proteinG: 65, carbsG: 65, fatG: 42.501 }, 'ml'),
    ).toBe(false); // sum = 172.501

    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 60_000 }, 'ml')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 60_000.001 }, 'ml')).toBe(false);

    expect(resolveUsdaNutrients(new Map([['1008', 951]]))).toEqual({
      ok: false,
      reason: 'implausible',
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
        ['1110', 200],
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
  });
});

describe('R3, R4, R5, R6c, R6e and UPC / GTIN / ZIP / Sources rules', () => {
  it('R3, R4, R5, R6c & Issues #4/#7: rescues older valid GTIN rows (00036800113367 pattern), rejects non-digit/space codes, classifies restricted prefixes via @castiron/core, and counts shipped unit mappings', async () => {
    // Issue #4: Daisy Brand 07342646 -> 00073420000066
    expect(normalizeUsdaBrandedGtin('07342646')).toEqual({
      ok: true,
      gtin14: '00073420000066',
      kind: 'exact',
      eightDigit: 'upc_e_preferred',
    });
    expect(normalizeUsdaBrandedGtin('96385074')).toEqual({
      ok: true,
      gtin14: '00000096385074',
      kind: 'exact',
      eightDigit: 'ean_8',
    });

    // Digits and spaces allowed; anything else rejected as invalid_gtin_chars (R6c)
    expect(normalizeUsdaBrandedGtin(' 036000 291452 ')).toEqual({
      ok: true,
      gtin14: '00036000291452',
      kind: 'exact',
      eightDigit: null,
    });
    expect(normalizeUsdaBrandedGtin('0441154.3042')).toEqual({
      ok: false,
      reason: 'invalid_gtin_chars',
    });
    expect(normalizeUsdaBrandedGtin('6005207001298>')).toEqual({
      ok: false,
      reason: 'invalid_gtin_chars',
    });
    expect(normalizeUsdaBrandedGtin('0-41190-06938-5')).toEqual({
      ok: false,
      reason: 'invalid_gtin_chars',
    });

    // Interactive path in @castiron/core remains format-respecting and accepts hyphens
    expect(normalizeGtin('0-41190-06938-5')).toBe('00041190069385');
    expect(normalizeGtin('07203671581')).toBeNull();

    // Issue #7: Harris Teeter 11-digit recovery
    expect(normalizeUsdaBrandedGtin('07203671581')).toEqual({
      ok: true,
      gtin14: '00072036715814',
      kind: 'recovered_11',
      eightDigit: null,
    });

    // R5: restrictedCirculationClass from @castiron/core/nutrition
    expect(restrictedCirculationClass('00201234567899')).toBe('restricted_regional');
    expect(restrictedCirculationClass('02012345678903')).toBe('restricted_regional');
    expect(restrictedCirculationClass('00401234567893')).toBe('restricted_company');
    expect(restrictedCirculationClass('00501234567890')).toBe('reserved');
    expect(normalizeUsdaBrandedGtin('201234567899')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });
    expect(normalizeUsdaBrandedGtin('2012345678903')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });

    const tmp = await makeTempDir('upc-r3');
    const zipBuf = buildStoredZipBuffer({
      'branded_food.csv': [
        BRANDED_HEADER,
        // Harris Teeter: recovered 11-digit shadowed by older exact 12-digit
        makeBrandedRow({
          fdcId: 2002,
          brandOwner: 'HARRIS TEETER',
          gtin: '07203671581',
          availableDate: '2025-05-01',
          household: '2 ONZ',
        }),
        makeBrandedRow({
          fdcId: 1001,
          brandOwner: 'HARRIS TEETER',
          gtin: '072036715814',
          availableDate: '2021-01-01',
          servingSize: '28',
          servingUnit: 'GM',
          household: '1 ONZ',
        }),
        // R3 test (00036800113367 pattern): newest row (2238442) has NO energy, older row (2008740) is complete!
        makeBrandedRow({
          fdcId: 2238442,
          brandName: 'FOOD CLUB',
          gtin: '036800113367',
          availableDate: '2023-06-01',
          household: '4 ONZ', // should NOT be counted in shippedHouseholdUnitMappings because 2238442 fails!
        }),
        makeBrandedRow({
          fdcId: 2008740,
          brandName: 'FOOD CLUB',
          gtin: '036800113367',
          availableDate: '2021-10-28',
          household: '8 OZA', // SHOULD be counted in shippedHouseholdUnitMappings!
        }),
        // R6c non-digit chars
        makeBrandedRow({
          fdcId: 4010,
          brandName: 'BAD CHARS',
          gtin: '0441154.3042',
        }),
        makeBrandedRow({
          fdcId: 4011,
          brandName: 'BAD CHARS 2',
          gtin: '6005207001298>',
        }),
        // Daisy 07342646 -> 00073420000066
        makeBrandedRow({
          fdcId: 4001,
          brandName: 'DAISY',
          gtin: '07342646',
        }),
        // Restricted NS2
        makeBrandedRow({
          fdcId: 4003,
          brandName: 'DELI',
          gtin: '201234567899',
        }),
        // Implausible (28,000 kcal)
        makeBrandedRow({
          fdcId: 4004,
          brandName: 'BAD LABEL',
          gtin: '0012345678905',
        }),
      ].join('\n'),
      'food.csv': [
        FOOD_HEADER,
        '1001,branded_food,EXACT HARRIS TEETER ITEM,1,2021-01-01',
        '2002,branded_food,RECOVERED SHADOWED ITEM,1,2025-05-01',
        '2238442,branded_food,NEWEST INCOMPLETE ITEM,1,2023-06-01',
        '2008740,branded_food,OLDER COMPLETE RESCUED ITEM,1,2021-10-28',
        '4001,branded_food,DAISY SOUR CREAM,1,2024-01-01',
        '4003,branded_food,RANDOM WEIGHT TURKEY,1,2024-01-01',
        '4004,branded_food,KOZY PUDDING ERROR,1,2024-01-01',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '1,1001,1008,150',
        '2,2002,1008,160',
        // 2238442 intentionally has protein only (missing_energy)
        '3,2238442,1003,5',
        // 2008740 has valid energy
        '4,2008740,1008,210',
        '5,4001,1008,195',
        '6,4003,1008,110',
        '7,4004,1008,28000',
      ].join('\n'),
    });

    const zipPath = path.join(tmp, 'branded.zip');
    await writeFile(zipPath, zipBuf);
    const outDir = path.join(tmp, 'out');
    const res = await buildUpcShardsFromZip(zipPath, '2026-10-29', outDir, {
      alreadyStaged: true,
    });

    expect(res.keptItems).toBe(3); // 1001, 2008740 (rescued), 4001
    expect(res.rescuedFromOlderRow).toBe(1);
    expect(res.gtinNormalization.recovered_gtin_11).toBe(0);
    expect(res.gtinNormalization.recovered_gtin_11_shadowed).toBe(1);
    expect(res.gtinNormalization.upc_e_preferred).toBe(1);
    expect(res.dropped.invalid_gtin_chars).toBe(2);
    expect(res.dropped.restricted_circulation).toBe(1);
    expect(res.dropped.implausible).toBe(1);
    expect(res.dropped.missing_energy).toBe(0); // 00036800113367 was rescued by 2008740!

    // R4: shippedHouseholdUnitMappings counts ONLY final shipped items (1 ONZ on 1001, 8 OZA on 2008740)
    expect(res.shippedHouseholdUnitMappings).toEqual({
      ONZ: 1,
      OZA: 1,
      GRM: 0,
      MLT: 0,
      GR: 0,
    });

    const shard336 = UpcShardFile.parse(
      JSON.parse(await readFile(path.join(outDir, 'upc', '2026-10-29', '336.json'), 'utf8')),
    );
    expect(shard336.items['00036800113367']?.fdcId).toBe(2008740);
    expect(shard336.items['00036800113367']?.household).toBe('8 fl oz');
  }, 30_000);

  it('upc.ts header nit: fails loudly when branded_food.csv headers change', async () => {
    const tmp = await makeTempDir('bad-header');
    const badZip = buildStoredZipBuffer({
      'branded_food.csv':
        'fdc_id,wrong_col,brand_name,sub,gtin_upc,a,b,serving_size,serving_size_unit,household_serving_fulltext,c,d,e,f,available_date,g,discontinued_date\n',
      'food.csv': `${FOOD_HEADER}\n`,
      'food_nutrient.csv': `${FOOD_NUTRIENT_HEADER}\n`,
    });
    const zipPath = path.join(tmp, 'bad.zip');
    await writeFile(zipPath, badZip);
    await expect(
      buildUpcShardsFromZip(zipPath, '2026-10-29', path.join(tmp, 'out'), { alreadyStaged: true }),
    ).rejects.toThrow(/Unexpected CSV header in branded_food\.csv at column 1/);
    expect(normalizeServingUnit('GM')).toBe('g');
    expect(normalizeServingUnit('grm')).toBe('g');
    expect(normalizeServingUnit('MLT')).toBe('ml');
  });

  it('Issue #6 & R6e: tests every branded text & household serving formatting rule including R6e leftovers', () => {
    // UN/CEFACT and >=1,000 unit codes in household serving text
    expect(cleanHouseholdServing('12 OZA')).toBe('12 fl oz');
    expect(cleanHouseholdServing('2.75 ONZ')).toBe('2.75 oz');
    expect(cleanHouseholdServing('1 BAR (40 GRM)')).toBe('1 Bar (40 g)');
    expect(cleanHouseholdServing('20 MLT')).toBe('20 ml');
    expect(cleanHouseholdServing('17.00 GR')).toBe('17.00 g');
    expect(cleanHouseholdServing('1 Cup (240 MLT)')).toBe('1 Cup (240 ml)');

    // R6e leftovers:
    // 1. ONZ / OZA in product names (both mixed-case "20OZA" and all-caps "8 ONZ")
    expect(formatBrandedText('Coke 20OZA PL BT', 200)).toBe('Coke 20 fl oz PL BT');
    expect(formatBrandedText('Coca-Cola Cherry 6-16.9OZA PL BT', 200)).toBe(
      'Coca-Cola Cherry 6-16.9 fl oz PL BT',
    );
    expect(formatBrandedText('SOURDOUGH PRETZELS 8 ONZ', 200)).toBe('Sourdough Pretzels 8 oz');
    // Non-unit brand word without leading digit stays untouched
    expect(formatBrandedText('OZA FAMILY SPICES', 200)).toBe('Oza Family Spices');

    // 2. Unit followed by a period ('0.8 OZ.' -> '0.8 oz.')
    expect(cleanHouseholdServing('0.8 OZ.')).toBe('0.8 oz.');
    expect(cleanHouseholdServing('1 TEA BAG, MAKES 8 FL. OZ.')).toBe('1 Tea Bag, Makes 8 fl. oz.');

    // 3. Single uppercase 'G' / 'L' ('41.22 G' -> '41.22 g', while 'SIZE L' stays 'Size L')
    expect(cleanHouseholdServing('41.22 G')).toBe('41.22 g');
    expect(cleanHouseholdServing('2 L')).toBe('2 l');
    expect(formatBrandedText('SHIRT SIZE L', 200)).toBe('Shirt Size L');

    // HTML entity decoding + NFC
    expect(decodeHtmlEntities('GOOD &#38; GATHER &#8482;')).toBe('GOOD & GATHER ™');
    expect(formatBrandedText('GOOD &#38; GATHER &#8482;', 200)).toBe('Good & Gather ™');
    expect(formatBrandedText('BEN &amp; JERRY&#39;S ICE CREAM', 200)).toBe(
      "Ben & Jerry's Ice Cream",
    );
    expect(decodeHtmlEntities('CAF&#xE9;')).toBe('CAFé');

    // "Grade A" / "Vitamin A", apostrophes, &-joined initials, acronyms, Mc vs Mac, litre l
    expect(formatBrandedText('GRADE A WHOLE MILK', 200)).toBe('Grade A Whole Milk');
    expect(formatBrandedText('VITAMIN A & D 1% LOWFAT MILK', 200)).toBe(
      'Vitamin A & D 1% Lowfat Milk',
    );
    expect(formatBrandedText("1'S, 2'S AND 3'S", 200)).toBe("1's, 2's and 3's");
    expect(formatBrandedText("KELLOGG'S CORN FLAKES", 200)).toBe("Kellogg's Corn Flakes");
    expect(formatBrandedText("N!CK'S SWEDISH ICE CREAM", 200)).toBe("N!ck's Swedish Ice Cream");
    expect(formatBrandedText('A&W ROOT BEER', 200)).toBe('A&W Root Beer');
    expect(formatBrandedText("M&M'S MILK CHOCOLATE CANDIES", 200)).toBe(
      "M&M's Milk Chocolate Candies",
    );
    expect(formatBrandedText('H&M SNACKS', 200)).toBe('H&M Snacks');
    expect(formatBrandedText('IGA ORIGINAL NY BBQ SAUCE FROM USA KFC UPC', 200)).toBe(
      'IGA Original NY BBQ Sauce from USA KFC UPC',
    );
    expect(formatBrandedText("Sweet Baby Ray's BBQ Sauce", 200)).toBe("Sweet Baby Ray's BBQ Sauce");
    expect(formatBrandedText('XYZ Organic Oat Milk', 200)).toBe('XYZ Organic Oat Milk');
    expect(formatBrandedText("MCDOUGALL'S RIGHT FOODS", 200)).toBe("McDougall's Right Foods");
    expect(formatBrandedText('MCDONNELLS CURRY SAUCE', 200)).toBe('McDonnells Curry Sauce');
    expect(formatBrandedText('MACARONI AND CHEESE', 200)).toBe('Macaroni and Cheese');
    expect(formatBrandedText('MACKEREL FILLETS IN OIL', 200)).toBe('Mackerel Fillets in Oil');
    expect(formatBrandedText('SPARKLING MINERAL WATER 1.5 L', 200)).toBe(
      'Sparkling Mineral Water 1.5 l',
    );
    expect(computeDistribution([10, 20, 30, 40, 100])).toEqual({
      min: 10,
      median: 30,
      p95: 100,
      max: 100,
    });
  });

  it('Plumbing nits: zip.ts handles compressedSize === 0, and sources.ts enforces byte-count and fetch timeout', async () => {
    const dir = await makeTempDir('plumbing-nits');

    const zipPath = path.join(dir, 'empty-entry.zip');
    await writeFile(zipPath, buildStoredZipBuffer({ 'empty.csv': '', 'nonempty.csv': 'ok\n' }));
    const emptyStream = await openZipEntryStream(zipPath, 'empty.csv');
    const chunks: Buffer[] = [];
    for await (const ch of emptyStream) {
      chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(String(ch)));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe('');

    const fakeCache = path.join(dir, 'cache');
    await mkdir(fakeCache, { recursive: true });
    const content = 'tampered contents';
    await writeFile(path.join(fakeCache, 'eff_large_wordlist.txt'), content, 'utf8');
    const sourcesPathMismatch = path.join(dir, 'sources-bytes.json');
    await writeFile(
      sourcesPathMismatch,
      JSON.stringify({
        format: 1,
        usdaRelease: '2026-10-29',
        sources: {
          'eff-large-wordlist': {
            filename: 'eff_large_wordlist.txt',
            url: 'https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt',
            sha256: sha256Hex(content),
            bytes: 999,
            license: 'CC-BY-3.0-US',
            retrievedAt: '2026-12-06',
          },
        },
      }),
      'utf8',
    );
    // A bad cached file is deleted and downloaded again; the stub serves the same wrong bytes every time.
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(content)));
    await expect(
      ensureCachedSource('eff-large-wordlist', {
        cacheDir: fakeCache,
        sourcesPath: sourcesPathMismatch,
      }),
    ).rejects.toThrow(/Byte-count mismatch/);

    const sourcesPathSha = path.join(dir, 'sources-sha.json');
    await writeFile(
      sourcesPathSha,
      JSON.stringify({
        format: 1,
        usdaRelease: '2026-10-29',
        sources: {
          'eff-large-wordlist': {
            filename: 'eff_large_wordlist.txt',
            url: 'https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt',
            sha256: 'a'.repeat(64),
            bytes: Buffer.byteLength(content),
            license: 'CC-BY-3.0-US',
            retrievedAt: '2026-12-06',
          },
        },
      }),
      'utf8',
    );
    await expect(
      ensureCachedSource('eff-large-wordlist', {
        cacheDir: fakeCache,
        sourcesPath: sourcesPathSha,
      }),
    ).rejects.toThrow(/SHA-256 mismatch/);
    fetchSpy.mockRestore();

    const server = createServer(() => {
      // Intentionally never respond so AbortSignal.timeout triggers
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        resolve();
      });
    });
    try {
      const addr = server.address();
      const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
      const timeoutCache = path.join(dir, 'timeout-cache');
      const timeoutSources = path.join(dir, 'sources-timeout.json');
      await writeFile(
        timeoutSources,
        JSON.stringify({
          format: 1,
          usdaRelease: '2026-10-29',
          sources: {
            'eff-large-wordlist': {
              filename: 'hung.txt',
              url: `http://127.0.0.1:${String(port)}/hung.txt`,
              sha256: 'b'.repeat(64),
              bytes: 10,
              license: 'CC-BY-3.0-US',
              retrievedAt: '2026-12-06',
            },
          },
        }),
        'utf8',
      );
      await expect(
        ensureCachedSource('eff-large-wordlist', {
          cacheDir: timeoutCache,
          sourcesPath: timeoutSources,
          timeoutMs: 80,
        }),
      ).rejects.toThrow();
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => {
        server.close(() => {
          resolve();
        });
      });
    }
  });
});

describe('CSV streaming, portion formatting, Issue #8 exercise instructions, wordlist & blocklist', () => {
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
        id: 3,
        seqNum: 1,
        amountStr: '1.0',
        unitName: 'cup',
        portionDescription: '',
        modifier: 'chopped',
        gramWeight: 140,
      }),
    ).toBe('1 cup, chopped');
  });

  it('Issue #8: curates real instructions for all 4 empty upstream exercises and fails loudly when instructions are empty', async () => {
    const overridesCsv = await readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8');
    const additionsCsv = await readFile(path.join(CURATION_DIR, 'additions.csv'), 'utf8');

    await expect(
      transformExercisesCatalog(
        [
          {
            id: 'Missing_Instructions_Test',
            name: 'Missing Instructions Test',
            force: 'push',
            level: 'beginner',
            mechanic: 'compound',
            equipment: 'body only',
            primaryMuscles: ['chest'],
            secondaryMuscles: [],
            instructions: [],
            category: 'strength',
          },
        ],
        'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions\n',
        'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n',
      ),
    ).rejects.toThrow(/has no instructions/);

    for (const id of ['Iron_Cross', 'One-Arm_Kettlebell_Swings', 'Side_Bridge', 'Side_Jackknife']) {
      expect(overridesCsv).toContain(`${id},`);
    }

    const overrideLines = overridesCsv
      .split(/\r?\n/)
      .filter((l, idx) => idx === 0 || l.startsWith('Side_Bridge,'));
    const builtSideBridge = await transformExercisesCatalog(
      [
        {
          id: 'Side_Bridge',
          name: 'Side Bridge',
          force: 'static',
          level: 'beginner',
          mechanic: null,
          equipment: 'body only',
          primaryMuscles: ['abdominals'],
          secondaryMuscles: ['shoulders'],
          instructions: [],
          category: 'strength',
        },
      ],
      overrideLines.join('\n'),
      additionsCsv,
    );
    const sideBridge = builtSideBridge.exercises.find((e) => e.id === 'fx:Side_Bridge');
    expect(sideBridge?.trackingMode).toBe('time');
    expect(sideBridge?.instructions.length).toBeGreaterThanOrEqual(2);

    const filteredBlock = await filterBlocklistStreams([
      () => Readable.from(['short', 'AAAAAAAAAAAAAAA', 'Password12345678', 'password12345678']),
    ]);
    expect(filteredBlock.entries).toEqual(['password12345678']);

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

describe('R1, Deploy guard, R6a, R6b, R6g, Issues #2 & #3: staging recovery, check-dist, and determinism', () => {
  it('R1: stages outside public/, cleans stale staging dirs, restores backups, handles legacy siblings and rejects EXDEV', async () => {
    const workspace = await makeTempDir('r1-staging');
    const publicDir = path.join(workspace, 'public');
    const dataDir = path.join(publicDir, 'data');
    const stagingRoot = path.join(workspace, 'cache-staging');
    const slug = stagingSlugForTarget(dataDir);

    // 1. Pre-plant a leftover staging dir + two backups (with missing target data/) + legacy staging dir
    await mkdir(publicDir, { recursive: true });
    await mkdir(path.join(publicDir, 'data.staging-legacy-123'), { recursive: true });
    await writeFile(path.join(publicDir, 'data.staging-legacy-123', 'orphan.txt'), 'x', 'utf8');

    const staleStage = path.join(stagingRoot, `${slug}-staging-0000000000001-99-1`);
    const oldBackup = path.join(stagingRoot, `${slug}-backup-0000000000001-99-1`);
    const newestBackup = path.join(stagingRoot, `${slug}-backup-0000000000002-99-2`);
    await mkdir(staleStage, { recursive: true });
    await mkdir(oldBackup, { recursive: true });
    await mkdir(newestBackup, { recursive: true });
    await writeFile(path.join(oldBackup, 'marker.txt'), 'older', 'utf8');
    await writeFile(path.join(newestBackup, 'marker.txt'), 'newest', 'utf8');
    await utimes(oldBackup, 1000, 1000);
    await utimes(newestBackup, 2000, 2000);

    // Start a run that sees restored `data/marker.txt === 'newest'` BEFORE failing mid-run:
    let observedRestoredMarker = '';
    await expect(
      withStagedOutputDir(
        dataDir,
        async (stagingDir) => {
          // Verify stagingDir is inside stagingRoot (outside publicDir!)
          expect(stagingDir.startsWith(stagingRoot)).toBe(true);
          expect(stagingDir.startsWith(publicDir)).toBe(false);
          observedRestoredMarker = await readFile(path.join(dataDir, 'marker.txt'), 'utf8');
          throw new Error('abort after recovery check');
        },
        { stagingRoot },
      ),
    ).rejects.toThrow(/abort after recovery check/);

    expect(observedRestoredMarker).toBe('newest');
    expect(existsSync(path.join(publicDir, 'data.staging-legacy-123'))).toBe(false);
    expect(await readdir(stagingRoot)).toEqual([]); // staleStage, oldBackup, newestBackup and failed stagingDir all gone!

    // 2. Legacy `data.old-*` recovery when `data/` is missing vs deletion when `data/` exists:
    await rm(dataDir, { recursive: true, force: true });
    const legacyOld = path.join(publicDir, 'data.old-legacy-456');
    await mkdir(legacyOld, { recursive: true });
    await writeFile(path.join(legacyOld, 'legacy.txt'), 'recovered-legacy', 'utf8');

    await withStagedOutputDir(
      dataDir,
      async (stagingDir) => {
        // Legacy backup was already restored to dataDir before fn() ran!
        expect(await readFile(path.join(dataDir, 'legacy.txt'), 'utf8')).toBe('recovered-legacy');
        await writeFile(path.join(stagingDir, 'fresh.txt'), 'v2', 'utf8');
      },
      { stagingRoot },
    );
    expect(existsSync(legacyOld)).toBe(false);
    expect(await readFile(path.join(dataDir, 'fresh.txt'), 'utf8')).toBe('v2');
    expect(await readdir(publicDir)).toEqual(['data']); // zero siblings in publicDir!

    // When `data/` ALREADY exists, a leftover `data.old-*` is deleted rather than overwriting `data/`
    const staleLegacyOld = path.join(publicDir, 'data.old-stale-789');
    await mkdir(staleLegacyOld, { recursive: true });
    await writeFile(path.join(staleLegacyOld, 'stale.txt'), 'stale', 'utf8');
    await withStagedOutputDir(
      dataDir,
      async (stagingDir) => {
        await writeFile(path.join(stagingDir, 'fresh.txt'), 'v3', 'utf8');
      },
      { stagingRoot },
    );
    expect(existsSync(staleLegacyOld)).toBe(false);
    expect(await readFile(path.join(dataDir, 'fresh.txt'), 'utf8')).toBe('v3');

    // 3. Cross-device EXDEV rename fails loudly and never copies into publicDir
    await expect(
      withStagedOutputDir(
        dataDir,
        async (stagingDir) => {
          await writeFile(path.join(stagingDir, 'fresh.txt'), 'should-not-land', 'utf8');
        },
        {
          stagingRoot,
          renameImpl: async (fromPath, toPath) => {
            if (path.basename(fromPath).includes('-staging-') && toPath === dataDir) {
              const exdev = Object.assign(new Error('EXDEV: cross-device link not permitted'), {
                code: 'EXDEV',
              });
              throw exdev;
            }
            await rename(fromPath, toPath);
          },
        },
      ),
    ).rejects.toThrow(/Cross-device rename \(EXDEV\)/);
    // Previous v3 data was restored from backup and stagingDir was cleaned up!
    expect(await readFile(path.join(dataDir, 'fresh.txt'), 'utf8')).toBe('v3');
  });

  it('Deploy guard (data:check-dist) & R6g: validates full dist trees and rejects fixtures, missing shards, and staging leftovers', async () => {
    const root = await makeTempDir('deploy-guard');
    const stagingRoot = path.join(root, 'staging');
    const distDir = path.join(root, 'dist');
    const distDataDir = path.join(distDir, 'data');

    // Build fixture dataset into dist/data first -> source is "fixtures", so checkDistData MUST fail!
    await buildDataFromFixtures({
      outDir: distDataDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    await expect(checkDistData(distDir)).rejects.toThrow(
      /has source="fixtures" \(expected "full"\)/,
    );

    // Rewrite manifest with source: "full" -> now checkDistData MUST pass!
    await buildManifest({ outDir: distDataDir, reportsDir: null, source: 'full' });
    const okManifest = await checkDistData(distDir);
    expect(okManifest.source).toBe('full');
    expect(okManifest.upc.shardCount).toBe(1000);

    // Leftover staging directory anywhere in dist -> checkDistData MUST fail!
    const leftoverDir = path.join(distDir, 'data.staging-orphan-1');
    await mkdir(leftoverDir, { recursive: true });
    await expect(checkDistData(distDir)).rejects.toThrow(/leftover staging\/backup entries/);
    await rm(leftoverDir, { recursive: true, force: true });

    // Missing shard -> checkDistData MUST fail!
    await rm(path.join(distDataDir, 'upc', okManifest.upc.release, '042.json'));
    await expect(checkDistData(distDir)).rejects.toThrow(/missing 1 of 1000 UPC shard files/);

    // R6g: running ensureDataBundles on this incomplete source="full" directory prints a clear warning!
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ensured = await ensureDataBundles({
      outDir: distDataDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    expect(ensured.builtFromFixtures).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringMatching(/WARNING: replacing an incomplete or forced full-dataset manifest/),
    );
  }, 30_000);

  it('data:ensure restores an interrupted full-data swap (S1) and cleans stale staging dirs on no-op runs (S5)', async () => {
    const root = await makeTempDir('s1-s5-ensure');
    const publicDir = path.join(root, 'public');
    const outDir = path.join(publicDir, 'data');
    const stagingRoot = path.join(root, 'staging');
    const slug = stagingSlugForTarget(outDir);

    await buildDataFromFixtures({
      outDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    const manifestPath = path.join(outDir, 'manifest.json');
    const rawManifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>;
    await writeFile(manifestPath, canonicalBundleJson({ ...rawManifest, source: 'full' }), 'utf8');

    // S1: Recreate Re-review 2's interrupted-swap state: move full `public/data` to `<slug>-backup-…`
    // and add legacy `public/data.staging-x/` and `public/data.old-x/` directories.
    const backup = path.join(stagingRoot, `${slug}-backup-0000000000000-1-000001`);
    await rename(outDir, backup);
    const legacyStaging = path.join(publicDir, 'data.staging-x');
    const legacyOld = path.join(publicDir, 'data.old-x');
    await mkdir(legacyStaging, { recursive: true });
    await writeFile(path.join(legacyStaging, 'orphan.json'), '{}', 'utf8');
    await mkdir(legacyOld, { recursive: true });
    await writeFile(path.join(legacyOld, 'stale.txt'), 'older-legacy', 'utf8');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const res = await ensureDataBundles({
      outDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });

    expect(res.builtFromFixtures).toBe(false);
    expect(await readManifestSourceIfPresent(outDir)).toBe('full');
    expect(existsSync(backup)).toBe(false);
    expect(existsSync(legacyStaging)).toBe(false);
    expect(existsSync(legacyOld)).toBe(false);
    expect(await readdir(stagingRoot)).toEqual([]);
    expect(await readdir(publicDir)).toEqual(['data']);
    expect(warnSpy).not.toHaveBeenCalled();

    // S5: With complete full data in place, a no-op `ensureDataBundles` removes stale staging dirs!
    const staleStaging = path.join(stagingRoot, `${slug}-staging-9999999999999-1-000099`);
    const staleLegacyStaging = path.join(publicDir, 'data.staging-crash-99');
    await mkdir(staleStaging, { recursive: true });
    await writeFile(path.join(staleStaging, 'foods-generic.deadbeef1234.json'), '{}', 'utf8');
    await mkdir(staleLegacyStaging, { recursive: true });

    const resNoOp = await ensureDataBundles({
      outDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    expect(resNoOp.builtFromFixtures).toBe(false);
    expect(await readManifestSourceIfPresent(outDir)).toBe('full');
    expect(existsSync(staleStaging)).toBe(false);
    expect(existsSync(staleLegacyStaging)).toBe(false);
    expect(await readdir(stagingRoot)).toEqual([]);
    expect(await readdir(publicDir)).toEqual(['data']);
  }, 30_000);

  it('data:manifest and standalone refresh preserve fixture source without writing reports, so data:check-dist exits non-zero (S2 & S3)', async () => {
    const root = await makeTempDir('s2-s3-manifest');
    const stagingRoot = path.join(root, 'staging');
    const distDir = path.join(root, 'dist');
    const distDataDir = path.join(distDir, 'data');
    const reportsDir = path.join(root, 'reports');

    await buildDataFromFixtures({
      outDir: distDataDir,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });

    // S2 programmatic check: rebuildManifestPreservingSource keeps source="fixtures" and writes no report
    const rebuilt1 = await rebuildManifestPreservingSource(distDataDir, reportsDir);
    expect(rebuilt1.source).toBe('fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);

    // S2 fail-closed check when manifest.json is missing: defaults to source="fixtures", writes no report
    await rm(path.join(distDataDir, 'manifest.json'));
    const rebuilt2 = await rebuildManifestPreservingSource(distDataDir, reportsDir);
    expect(rebuilt2.source).toBe('fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);

    // S2 end-to-end CLI regression test: fixture dist + `data:manifest` CLI, then `data:check-dist` CLI exits non-zero
    const manifestCli = await execFileAsync(process.execPath, [
      path.join(REPO_ROOT, 'tools/data/src/manifest.ts'),
      '--out-dir',
      distDataDir,
      '--reports-dir',
      reportsDir,
    ]);
    expect(manifestCli.stdout).toContain('source=fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);

    const checkDistExit = await execFileAsync(process.execPath, [
      path.join(REPO_ROOT, 'tools/data/src/check-dist.ts'),
      '--dist-dir',
      distDir,
    ]).then(
      () => ({ code: 0, stderr: '' }),
      (err: unknown) => {
        const e = err as { code?: number; stderr?: string };
        return { code: e.code ?? 1, stderr: e.stderr ?? '' };
      },
    );
    expect(checkDistExit.code).toBe(1);
    expect(checkDistExit.stderr).toMatch(/has source="fixtures" \(expected "full"\)/);

    // S3: standalone refresh on fixture data (and with missing manifest + no preferredSource) never writes reports/manifest.json
    const standaloneFixture = await refreshStandaloneManifest({
      outDir: distDataDir,
      reportsDir,
      preferredSource: 'fixtures',
      scriptName: 'words',
    });
    expect(standaloneFixture?.source).toBe('fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);

    await rm(path.join(distDataDir, 'manifest.json'));
    const standaloneMissing = await refreshStandaloneManifest({
      outDir: distDataDir,
      reportsDir,
      preferredSource: null,
      scriptName: 'words',
    });
    expect(standaloneMissing?.source).toBe('fixtures');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(false);

    // Conversely, when source is "full", refreshStandaloneManifest preserves "full" AND writes reports/manifest.json
    await buildManifest({ outDir: distDataDir, reportsDir: null, source: 'full' });
    const standaloneFull = await refreshStandaloneManifest({
      outDir: distDataDir,
      reportsDir,
      preferredSource: 'full',
      scriptName: 'words',
    });
    expect(standaloneFull?.source).toBe('full');
    expect(existsSync(path.join(reportsDir, 'manifest.json'))).toBe(true);
  }, 30_000);

  it('builds 1,000 shard files deterministically, refreshes standalone manifests (R6b), and guards crash/report atomicity (Issue #3 & R6a)', async () => {
    const root = await makeTempDir('det-all');
    const stagingRoot = path.join(root, 'staging');
    const dirA = path.join(root, 'det-a');
    const dirB = path.join(root, 'det-b');

    const resA1 = await ensureDataBundles({
      outDir: dirA,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    expect(resA1.builtFromFixtures).toBe(true);

    const resA2 = await ensureDataBundles({
      outDir: dirA,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });
    expect(resA2.builtFromFixtures).toBe(false);

    const manifestB = await buildDataFromFixtures({
      outDir: dirB,
      fixturesDir: FIXTURES_DIR,
      stagingOptions: { stagingRoot },
    });

    const filesA = await listRelativeFiles(dirA);
    const filesB = await listRelativeFiles(dirB);
    expect(filesA).toEqual(filesB);
    expect(filesA.length).toBe(1005);

    const manifest = CatalogManifest.parse(
      JSON.parse(await readFile(path.join(dirA, 'manifest.json'), 'utf8')),
    );
    expect(manifest).toEqual(manifestB);
    expect(manifest.source).toBe('fixtures');
    expect(manifest.upc.shardCount).toBe(UPC_SHARD_COUNT);

    for (const rel of [
      'manifest.json',
      manifest.foods.url.replace(/^\/data\//, ''),
      manifest.exercises.url.replace(/^\/data\//, ''),
      `upc/${manifest.upc.release}/000.json`,
      `upc/${manifest.upc.release}/999.json`,
    ]) {
      const [bytesA, bytesB] = await Promise.all([
        readFile(path.join(dirA, rel)),
        readFile(path.join(dirB, rel)),
      ]);
      expect(Buffer.compare(bytesA, bytesB), `byte mismatch on ${rel}`).toBe(0);
    }

    const foods = CatalogFoodsFile.parse(
      JSON.parse(
        await readFile(path.join(dirA, manifest.foods.url.replace(/^\/data\//, '')), 'utf8'),
      ),
    );
    const exercises = CatalogExercisesFile.parse(
      JSON.parse(
        await readFile(path.join(dirA, manifest.exercises.url.replace(/^\/data\//, '')), 'utf8'),
      ),
    );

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

    // Issue #3 crash safety: simulated crash after foods leaves dirA and manifest 100% intact
    const beforeManifestRaw = await readFile(path.join(dirA, 'manifest.json'), 'utf8');
    const modFixturesDir = path.join(root, 'mod-fixtures');
    await mkdir(modFixturesDir, { recursive: true });
    for (const f of ['exercises.json', 'words.json', 'blocklist.json', 'select.json']) {
      await writeFile(path.join(modFixturesDir, f), await readFile(path.join(FIXTURES_DIR, f)));
    }
    const trimmedFoods = CatalogFoodsFile.parse({
      ...foods,
      count: foods.foods.length - 1,
      foods: foods.foods.slice(0, -1),
    });
    await writeFile(path.join(modFixturesDir, 'foods.json'), JSON.stringify(trimmedFoods), 'utf8');
    await mkdir(path.join(modFixturesDir, 'upc', manifest.upc.release), { recursive: true });
    for (const sf of await readdir(path.join(FIXTURES_DIR, 'upc', manifest.upc.release))) {
      await writeFile(
        path.join(modFixturesDir, 'upc', manifest.upc.release, sf),
        await readFile(path.join(FIXTURES_DIR, 'upc', manifest.upc.release, sf)),
      );
    }

    await expect(
      buildDataFromFixtures({
        outDir: dirA,
        fixturesDir: modFixturesDir,
        stagingOptions: { stagingRoot },
        onAfterFoods: () => {
          throw new Error('Simulated crash after foods bundle');
        },
      }),
    ).rejects.toThrow(/Simulated crash after foods bundle/);

    expect(await readFile(path.join(dirA, 'manifest.json'), 'utf8')).toBe(beforeManifestRaw);

    // R6a: if buildAllData fails before or during swap, targetReportsDir is NEVER written (zero network calls)!
    const untouchedReportsDir = path.join(root, 'untouched-reports');
    const badCacheDir = path.join(root, 'bad-cache');
    await mkdir(badCacheDir, { recursive: true });
    await writeFile(
      path.join(badCacheDir, 'FoodData_Central_foundation_food_csv_2026-10-29.zip'),
      'corrupt',
      'utf8',
    );
    // The bad cached file is deleted and downloaded again; the stub serves the same wrong body every
    // time, so the build fails after the retries and still makes no real network call.
    const badFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('corrupt')));
    await expect(
      buildAllData({
        outDir: dirA,
        reportsDir: untouchedReportsDir,
        cacheDir: badCacheDir,
        stagingOptions: { stagingRoot },
      }),
    ).rejects.toThrow(/Byte-count mismatch/);
    expect(badFetch).toHaveBeenCalledTimes(3);
    badFetch.mockRestore();
    expect(existsSync(untouchedReportsDir)).toBe(false);
  }, 30_000);

  it('preserves the fixture-subset property and keeps all 1,000 shard files after data:fixtures', async () => {
    const root = await makeTempDir('subset');
    const stagingRoot = path.join(root, 'staging');
    const supersetPublicDir = path.join(root, 'superset-public');
    const outFixturesDir = path.join(root, 'sliced-fixtures');
    const outReportsDir = path.join(root, 'sliced-reports');
    await mkdir(supersetPublicDir, { recursive: true });
    await mkdir(outFixturesDir, { recursive: true });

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
    const realShards = new Set(await readdir(fixtureShardDir));
    const emptyShardBuf = Buffer.from(
      canonicalBundleJson({ format: 1, release, items: {} }),
      'utf8',
    );
    const BATCH_SIZE = 100;
    for (let start = 0; start < UPC_SHARD_COUNT; start += BATCH_SIZE) {
      const writes: Promise<void>[] = [];
      for (let i = start; i < Math.min(UPC_SHARD_COUNT, start + BATCH_SIZE); i++) {
        const sf = `${String(i).padStart(3, '0')}.json`;
        if (realShards.has(sf)) {
          writes.push(
            readFile(path.join(fixtureShardDir, sf)).then((b) =>
              writeFile(path.join(upcOutDir, sf), b),
            ),
          );
        } else {
          writes.push(writeFile(path.join(upcOutDir, sf), emptyShardBuf));
        }
      }
      await Promise.all(writes);
    }

    await buildManifest({ outDir: supersetPublicDir, reportsDir: null, source: 'full' });
    await writeFile(path.join(outFixturesDir, 'select.json'), selectRaw, 'utf8');

    // R6b check: running writeHashedBundle + refreshStandaloneManifest via buildManifest preserves source="full"
    const updatedFoods = CatalogFoodsFile.parse({
      ...fullFoodsBundle,
      foods: fullFoodsBundle.foods.map((f) =>
        f.fdcId === 999999999 ? { ...f, name: 'Updated Extra Food' } : f,
      ),
    });
    const writtenStandalone = await writeHashedBundle(
      supersetPublicDir,
      'foods-generic',
      updatedFoods,
      { computeSizes: false },
    );
    expect(writtenStandalone.previousManifestSource).toBe('full');
    const refreshedManifest = await buildManifest({
      outDir: supersetPublicDir,
      reportsDir: null,
      source: writtenStandalone.previousManifestSource ?? 'full',
    });
    expect(refreshedManifest.source).toBe('full');

    await buildFixtures({
      publicDataDir: supersetPublicDir,
      fixturesDir: outFixturesDir,
      reportsDir: outReportsDir,
    });

    const rebuiltDir = path.join(root, 'rebuilt');
    const rebuiltManifest = await buildDataFromFixtures({
      outDir: rebuiltDir,
      fixturesDir: outFixturesDir,
      stagingOptions: { stagingRoot },
    });
    expect(rebuiltManifest.source).toBe('fixtures');
    expect(rebuiltManifest.upc.shardCount).toBe(1000);
    expect((await readdir(path.join(rebuiltDir, 'upc', release))).length).toBe(1000);

    const slicedFoods = CatalogFoodsFile.parse(
      JSON.parse(await readFile(path.join(outFixturesDir, 'foods.json'), 'utf8')),
    );
    const fullFoodMap = new Map(updatedFoods.foods.map((f) => [f.key, f]));
    for (const item of slicedFoods.foods) {
      expect(item).toEqual(fullFoodMap.get(item.key));
    }
    expect(
      CatalogWordsFile.parse(
        JSON.parse(await readFile(path.join(outFixturesDir, 'words.json'), 'utf8')),
      ),
    ).toEqual(baseWords);
  }, 30_000);

  it('[PL-5], Issue #9 & R6h: keeps committed fixtures <= 1 MB and matches every DATA_ATTRIBUTIONS field in docs/DATA_LICENSES.md', async () => {
    const fixtureFiles = await listRelativeFiles(FIXTURES_DIR);
    let totalBytes = 0;
    for (const rel of fixtureFiles) {
      const s = await stat(path.join(FIXTURES_DIR, rel));
      expect(s.size, `fixture ${rel} > 1 MB`).toBeLessThanOrEqual(MAX_FIXTURES_TOTAL_BYTES);
      totalBytes += s.size;
    }
    expect(totalBytes).toBeLessThanOrEqual(MAX_FIXTURES_TOTAL_BYTES);
    const fixturesReport = JSON.parse(
      await readFile(path.join(REPO_ROOT, 'tools/data/reports/fixtures.json'), 'utf8'),
    ) as { totalFixturesBytes: number };
    expect(totalBytes).toBe(fixturesReport.totalFixturesBytes);

    const licensesDoc = await readFile(path.join(REPO_ROOT, 'docs/DATA_LICENSES.md'), 'utf8');
    for (const attr of DATA_ATTRIBUTIONS) {
      expect(DataAttribution.safeParse(attr).success).toBe(true);
      expect(licensesDoc).toContain(attr.attribution);
      expect(licensesDoc).toContain(attr.licenseUrl);
      if (attr.notice !== undefined) {
        for (const line of attr.notice.split('\n').filter((l) => l.trim() !== '')) {
          expect(licensesDoc).toContain(line);
        }
      }
    }
    expect(
      SECLISTS_MIT_NOTICE.startsWith('MIT License\n\nCopyright (c) 2018 Daniel Miessler'),
    ).toBe(true);
  });
});
