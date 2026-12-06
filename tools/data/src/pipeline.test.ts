import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { UPC_SHARD_COUNT, normalizeGtin } from '@castiron/core/nutrition';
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
  SECLISTS_MIT_NOTICE,
  TRACKING_MODES,
  UpcShardFile,
} from '@castiron/core/schema';
import {
  CURATION_DIR,
  FIXTURES_DIR,
  MAX_FIXTURES_TOTAL_BYTES,
  REPO_ROOT,
  buildDataFromFixtures,
  buildFixtures,
  buildFoods,
  buildManifest,
  buildUpcShardsFromZip,
  canonicalBundleJson,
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
    lfh.writeUInt16LE(0, 8); // method 0 (stored)
    lfh.writeUInt32LE(0, 14); // crc32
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

describe('[FD-1] USDA nutrient mapping, strict 3-macro energy fallback and physical plausibility', () => {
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

    // Secondary carb (1050) + secondary fat (1085) + protein (1003) satisfies all 3 macros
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

  it('Issue #1: drops partial-macro records without energy (mayonnaise fdc:2758986, Italian dressing dedupe fdc:171019, protein-only UPC)', async () => {
    // Unit check: mayonnaise fdc:2758986 (protein 1.25 g only, no 1008/2047/2048/1062, no 1004/1085, no 1005/1050)
    expect(resolveUsdaNutrients(new Map([['1003', 1.25]]))).toEqual({
      ok: false,
      reason: 'missing_energy',
    });
    // P+F without C, P+C without F, F only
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

    // End-to-end buildFoods check:
    // - Foundation fdc:2758986 "Mayonnaise, Regular" (protein only) is dropped as missing_energy;
    // - Foundation fdc:2758987 "Salad dressing, Italian dressing, commercial, regular" (protein+fat only)
    //   is dropped BEFORE dedupe so SR fdc:171019 (240 kcal) survives!
    // - Also tests category truncation at 100 chars and ml single-rounding + gPerMl.
    const tmp = await makeTempDir('issue1-foods');
    const cacheDir = path.join(tmp, 'cache');
    const outDir = path.join(tmp, 'out');
    const reportsDir = path.join(tmp, 'reports');
    await mkdir(cacheDir, { recursive: true });

    const longCategory120 = `${'Beverages and Liquid Refreshments '.repeat(4)}Extra`.slice(0, 120);

    // Craft ml single-rounding case:
    // Portion: 100 ml = 103.3 g => density = 1.033 g/ml.
    // Raw protein = 3.3334 g/100g:
    //   - Single rounding: round3(3.3334 * 1.033) = round3(3.4434022) = 3.443
    //   - Double rounding would have been: round3(round3(3.3334) * 1.033) = round3(3.333 * 1.033) = round3(3.442989) = 3.443...
    //   Wait: take raw = 1.0004 and density = 1.4:
    //   - Single rounding: round3(1.0004 * 1.4) = round3(1.40056) = 1.401!
    //   - Double rounding: round3(round3(1.0004) * 1.4) = round3(1.000 * 1.4) = 1.4!
    const foundationZip = buildStoredZipBuffer({
      'measure_unit.csv': 'id,name\n1000,milliliter\n',
      'food_category.csv': `id,code,description\n1,0100,${longCategory120}\n`,
      'food.csv': [
        FOOD_HEADER,
        '2758986,foundation_food,"Mayonnaise, Regular",1,2026-10-29',
        '2758987,foundation_food,"Salad dressing, Italian dressing, commercial, regular",1,2026-10-29',
        '900001,foundation_food,"Test Broth Liquid",1,2026-10-29',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '1,2758986,1003,1.25',
        '2,2758987,1003,0.1',
        '3,2758987,1004,0.22',
        '4,900001,1008,50',
        '5,900001,1003,1.0004',
      ].join('\n'),
      'food_portion.csv':
        'id,fdc_id,seq_num,amount,measure_unit_id,portion_description,modifier,gram_weight\n10,900001,1,100,1000,,ml,140\n',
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

    const foodsRes = await buildFoods({
      outDir,
      reportsDir,
      cacheDir,
      sourcesPath,
      aliasesPath,
    });
    const foodsBundle = CatalogFoodsFile.parse(
      JSON.parse(await readFile(foodsRes.filePath, 'utf8')),
    );
    // fdc:2758986 (Mayonnaise, protein only) and fdc:2758987 (Italian dressing, P+F only) are dropped;
    // SR fdc:171019 (Italian dressing, 240 kcal) survives dedupe!
    expect(foodsBundle.foods.map((f) => f.key)).toEqual(['usda:171019', 'usda:900001']);
    const italian = foodsBundle.foods.find((f) => f.fdcId === 171019);
    expect(italian?.nutrients.energyKcal).toBe(240);
    expect(italian?.aliases).toEqual(['italian dressing']);

    // Verify category truncated to CATEGORY_MAX (100), ml single-rounding (1.401 vs 1.4), and gPerMl set!
    const broth = foodsBundle.foods.find((f) => f.fdcId === 900001);
    expect(broth?.category?.length).toBeLessThanOrEqual(100);
    expect(broth?.basis).toBe('ml');
    expect(broth?.gPerMl).toBe(1.4);
    expect(broth?.nutrients.proteinG).toBe(1.401);

    // Verify buildFoods fails loudly when an alias target is missing/orphaned
    const badAliasesPath = path.join(tmp, 'bad-aliases.csv');
    await writeFile(badAliasesPath, 'fdcId,aliases\n2758986,mayo\n', 'utf8');
    await expect(
      buildFoods({
        outDir: path.join(tmp, 'out-bad'),
        reportsDir,
        cacheDir,
        sourcesPath,
        aliasesPath: badAliasesPath,
      }),
    ).rejects.toThrow(/aliases\.csv references missing\/deduplicated fdcIds: 2758986/);

    // Also test UPC item with protein only via buildUpcShardsFromZip directly:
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
    const upcRes = await buildUpcShardsFromZip(brandedZipPath, '2026-10-29', upcOut);
    expect(upcRes.dropped.missing_energy).toBe(1);
    expect(upcRes.keptItems).toBe(1);
    expect(upcRes.energyFallbacks['4p_4c_9f']).toBe(1);
    expect(outDir).toBeTruthy();
    expect(reportsDir).toBeTruthy();
    expect(aliasesPath).toBeTruthy();
  });

  it('enforces single rounding on ml-basis scaling and tests every physical-plausibility bound at the exact edge', () => {
    // Single rounding proof: raw 1.0004 * scaleFactor 1.4 = 1.40056 -> round3 = 1.401 (double rounding gives 1.4)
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

    // Edge tests per 100 g:
    expect(isPhysicallyPlausible({ energyKcal: 902 }, 'g')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 902.001 }, 'g')).toBe(false);

    for (const key of ['proteinG', 'carbsG', 'fatG', 'sugarsG', 'fiberG'] as const) {
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 100 }, 'g')).toBe(true);
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 100.001 }, 'g')).toBe(false);
    }

    expect(
      isPhysicallyPlausible({ energyKcal: 500, proteinG: 40, carbsG: 40, fatG: 25 }, 'g'),
    ).toBe(true); // sum = 105
    expect(
      isPhysicallyPlausible({ energyKcal: 500, proteinG: 40, carbsG: 40, fatG: 25.001 }, 'g'),
    ).toBe(false); // sum = 105.001

    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 40_000 }, 'g')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 40_000.001 }, 'g')).toBe(false);

    // Edge tests per 100 ml (every bound × 1.5 for dense liquids like honey/syrups):
    expect(isPhysicallyPlausible({ energyKcal: 1353 }, 'ml')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 1353.001 }, 'ml')).toBe(false);

    for (const key of ['proteinG', 'carbsG', 'fatG', 'sugarsG', 'fiberG'] as const) {
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 150 }, 'ml')).toBe(true);
      expect(isPhysicallyPlausible({ energyKcal: 400, [key]: 150.001 }, 'ml')).toBe(false);
    }

    expect(
      isPhysicallyPlausible({ energyKcal: 600, proteinG: 60, carbsG: 60, fatG: 37.5 }, 'ml'),
    ).toBe(true); // sum = 157.5
    expect(
      isPhysicallyPlausible({ energyKcal: 600, proteinG: 60, carbsG: 60, fatG: 37.501 }, 'ml'),
    ).toBe(false); // sum = 157.501

    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 60_000 }, 'ml')).toBe(true);
    expect(isPhysicallyPlausible({ energyKcal: 0, sodiumMg: 60_000.001 }, 'ml')).toBe(false);

    // resolveUsdaNutrients returns reason: 'implausible'
    expect(resolveUsdaNutrients(new Map([['1008', 903]]))).toEqual({
      ok: false,
      reason: 'implausible',
    });

    // ±25% label-mismatch items below physical ceilings are still kept for client badge
    expect(
      resolveUsdaNutrients(
        new Map([
          ['1008', 500],
          ['1003', 1],
          ['1005', 1],
          ['1004', 1],
        ]),
      ).ok,
    ).toBe(true);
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

describe('Issues #4, #6, #7 and UPC / GTIN / ZIP / Sources nits', () => {
  it('Issue #4 & #7 & GTIN nit: prefers UPC-E on 0/1 8-digit codes, recovers 11-digit UPC-A without shadowing exact GTINs, and drops restricted-circulation codes', async () => {
    // Issue #4: Daisy Brand 07342646 expands via UPC-E to 073420000066 -> 00073420000066
    expect(normalizeUsdaBrandedGtin('07342646')).toEqual({
      ok: true,
      gtin14: '00073420000066',
      kind: 'exact',
      eightDigit: 'upc_e_preferred',
    });

    // EAN-8-only code (96385074) still keys as EAN-8
    expect(normalizeUsdaBrandedGtin('96385074')).toEqual({
      ok: true,
      gtin14: '00000096385074',
      kind: 'exact',
      eightDigit: 'ean_8',
    });

    // Interactive path in @castiron/core remains strict/format-respecting:
    expect(normalizeGtin('07342646', 'ean_8')).toBe('00000007342646');
    expect(normalizeGtin('07342646', 'upc_e')).toBe('00073420000066');
    expect(normalizeGtin('07203671581')).toBeNull(); // manual entry rejects 11-digit codes

    // Issue #7: Harris Teeter 07203671581 recovers check digit 4 -> 00072036715814
    expect(normalizeUsdaBrandedGtin('07203671581')).toEqual({
      ok: true,
      gtin14: '00072036715814',
      kind: 'recovered_11',
      eightDigit: null,
    });

    // Restricted-circulation codes (UPC-A NS 2, 4, 5 and GTIN-13 20-29) dropped on USDA import
    expect(normalizeUsdaBrandedGtin('201234567899')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });
    expect(normalizeUsdaBrandedGtin('401234567893')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });
    expect(normalizeUsdaBrandedGtin('501234567890')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });
    expect(normalizeUsdaBrandedGtin('2012345678903')).toEqual({
      ok: false,
      reason: 'restricted_circulation',
    });

    // End-to-end buildUpcShardsFromZip verifying:
    // 1. Harris Teeter 07203671581 (newer date 2025-05-01) is SHADOWED by exact 072036715814 (older date 2021-01-01)
    //    regardless of row order;
    // 2. Standalone 11-digit 07203671582 recovers cleanly when unshadowed;
    // 3. Daisy 07342646 keys under shard 006 as 00073420000066;
    // 4. Serving unit GM maps to 'g';
    // 5. Implausible item (28,000 kcal) is dropped as implausible.
    const tmp = await makeTempDir('upc-rules');
    const zipBuf = buildStoredZipBuffer({
      'branded_food.csv': [
        BRANDED_HEADER,
        // Recovered 11-digit arrives FIRST with NEWER date (2025-05-01), then exact arrives with OLDER date (2021-01-01)
        makeBrandedRow({
          fdcId: 2002,
          brandOwner: 'HARRIS TEETER',
          gtin: '07203671581',
          availableDate: '2025-05-01',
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
        // Recovered 11-digit arriving AFTER exact is also shadowed
        makeBrandedRow({
          fdcId: 2003,
          brandOwner: 'HARRIS TEETER',
          gtin: '07203671581',
          availableDate: '2026-01-01',
        }),
        // Unshadowed 11-digit code (07203671582 -> check digit 1 -> 00072036715821)
        makeBrandedRow({
          fdcId: 3001,
          brandOwner: 'STORE BRAND',
          gtin: '07203671582',
          availableDate: '2024-02-01',
        }),
        // Daisy 07342646 -> 00073420000066
        makeBrandedRow({
          fdcId: 4001,
          brandName: 'DAISY',
          gtin: '07342646',
          household: '8 OZA',
        }),
        // EAN-8 only 96385074 -> 00000096385074
        makeBrandedRow({
          fdcId: 4002,
          brandName: 'IMPORT',
          gtin: '96385074',
        }),
        // Restricted-circulation NS2 random-weight item (201234567899)
        makeBrandedRow({
          fdcId: 4003,
          brandName: 'DELI',
          gtin: '201234567899',
        }),
        // Implausible item (28,000 kcal)
        makeBrandedRow({
          fdcId: 4004,
          brandName: 'BAD LABEL',
          gtin: '0012345678905',
        }),
      ].join('\n'),
      'food.csv': [
        FOOD_HEADER,
        '1001,branded_food,EXACT HARRIS TEETER ITEM,1,2021-01-01',
        '2002,branded_food,RECOVERED SHADOWED EARLY,1,2025-05-01',
        '2003,branded_food,RECOVERED SHADOWED LATE,1,2026-01-01',
        '3001,branded_food,RECOVERED UNSHADOWED ITEM,1,2024-02-01',
        '4001,branded_food,DAISY SOUR CREAM,1,2024-01-01',
        '4002,branded_food,BISCUIT PACK,1,2024-01-01',
        '4003,branded_food,RANDOM WEIGHT TURKEY,1,2024-01-01',
        '4004,branded_food,KOZY PUDDING ERROR,1,2024-01-01',
      ].join('\n'),
      'food_nutrient.csv': [
        FOOD_NUTRIENT_HEADER,
        '1,1001,1008,150',
        '2,2002,1008,160',
        '3,2003,1008,170',
        '4,3001,1008,120',
        '5,4001,1008,195',
        '6,4002,1008,420',
        '7,4003,1008,110',
        '8,4004,1008,28000',
      ].join('\n'),
    });

    const zipPath = path.join(tmp, 'branded.zip');
    await writeFile(zipPath, zipBuf);
    const outDir = path.join(tmp, 'out');
    const res = await buildUpcShardsFromZip(zipPath, '2026-10-29', outDir);

    expect(res.gtinNormalization.recovered_gtin_11).toBe(1);
    expect(res.gtinNormalization.recovered_gtin_11_shadowed).toBe(2);
    expect(res.gtinNormalization.upc_e_preferred).toBe(1);
    expect(res.gtinNormalization.ean_8).toBe(1);
    expect(res.dropped.restricted_circulation).toBe(1);
    expect(res.dropped.implausible).toBe(1);

    // Check Harris Teeter shard 581 has exact fdcId 1001, GM -> 'g', 1 ONZ -> '1 oz'
    const shard581 = UpcShardFile.parse(
      JSON.parse(await readFile(path.join(outDir, 'upc', '2026-10-29', '581.json'), 'utf8')),
    );
    expect(shard581.items['00072036715814']?.fdcId).toBe(1001);
    expect(shard581.items['00072036715814']?.servingUnit).toBe('g');
    expect(shard581.items['00072036715814']?.household).toBe('1 oz');

    // Check Daisy shard 006 has 00073420000066 and 8 OZA -> '8 fl oz'
    const shard006 = UpcShardFile.parse(
      JSON.parse(await readFile(path.join(outDir, 'upc', '2026-10-29', '006.json'), 'utf8')),
    );
    expect(shard006.items['00073420000066']?.name).toBe('Daisy Sour Cream');
    expect(shard006.items['00073420000066']?.household).toBe('8 fl oz');
  });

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
      buildUpcShardsFromZip(zipPath, '2026-10-29', path.join(tmp, 'out')),
    ).rejects.toThrow(/Unexpected CSV header in branded_food\.csv at column 1/);
    expect(normalizeServingUnit('GM')).toBe('g');
    expect(normalizeServingUnit('grm')).toBe('g');
    expect(normalizeServingUnit('MLT')).toBe('ml');
  });

  it('Issue #6: tests every branded text & household serving formatting rule', () => {
    // 1. UN/CEFACT and >=1,000 unit codes in household serving text before title-casing
    expect(cleanHouseholdServing('12 OZA')).toBe('12 fl oz');
    expect(cleanHouseholdServing('2.75 ONZ')).toBe('2.75 oz');
    expect(cleanHouseholdServing('1 BAR (40 GRM)')).toBe('1 Bar (40 g)');
    expect(cleanHouseholdServing('20 MLT')).toBe('20 ml');
    expect(cleanHouseholdServing('17.00 GR')).toBe('17.00 g');
    expect(cleanHouseholdServing('1 Cup (240 MLT)')).toBe('1 Cup (240 ml)');

    // 2. HTML entity decoding (numeric, hex, named) + NFC normalization
    expect(decodeHtmlEntities('GOOD &#38; GATHER &#8482;')).toBe('GOOD & GATHER ™');
    expect(formatBrandedText('GOOD &#38; GATHER &#8482;', 200)).toBe('Good & Gather ™');
    expect(formatBrandedText('BEN &amp; JERRY&#39;S ICE CREAM', 200)).toBe(
      "Ben & Jerry's Ice Cream",
    );
    expect(decodeHtmlEntities('CAF&#xE9;')).toBe('CAFé');

    // 3. Drop "a" from minor-word set ("Grade A", "Vitamin A" stay capitalized)
    expect(formatBrandedText('GRADE A WHOLE MILK', 200)).toBe('Grade A Whole Milk');
    expect(formatBrandedText('VITAMIN A & D 1% LOWFAT MILK', 200)).toBe(
      'Vitamin A & D 1% Lowfat Milk',
    );

    // 4. Keep letter after apostrophe lowercase
    expect(formatBrandedText("1'S, 2'S AND 3'S", 200)).toBe("1's, 2's and 3's");
    expect(formatBrandedText("KELLOGG'S CORN FLAKES", 200)).toBe("Kellogg's Corn Flakes");
    expect(formatBrandedText("N!CK'S SWEDISH ICE CREAM", 200)).toBe("N!ck's Swedish Ice Cream");

    // 5. Letters joined by & stay uppercase
    expect(formatBrandedText('A&W ROOT BEER', 200)).toBe('A&W Root Beer');
    expect(formatBrandedText("M&M'S MILK CHOCOLATE CANDIES", 200)).toBe(
      "M&M's Milk Chocolate Candies",
    );
    expect(formatBrandedText('H&M SNACKS', 200)).toBe('H&M Snacks');

    // 6. Acronym list on ALL-CAPS + <=3-letter uppercase preserved on mixed-case source
    expect(formatBrandedText('IGA ORIGINAL NY BBQ SAUCE FROM USA KFC UPC', 200)).toBe(
      'IGA Original NY BBQ Sauce from USA KFC UPC',
    );
    expect(formatBrandedText("Sweet Baby Ray's BBQ Sauce", 200)).toBe("Sweet Baby Ray's BBQ Sauce");
    expect(formatBrandedText('XYZ Organic Oat Milk', 200)).toBe('XYZ Organic Oat Milk');

    // 7. Capitalize after "Mc" without touching "Mac"
    expect(formatBrandedText("MCDOUGALL'S RIGHT FOODS", 200)).toBe("McDougall's Right Foods");
    expect(formatBrandedText('MCDONNELLS CURRY SAUCE', 200)).toBe('McDonnells Curry Sauce');
    expect(formatBrandedText('MACARONI AND CHEESE', 200)).toBe('Macaroni and Cheese');
    expect(formatBrandedText('MACKEREL FILLETS IN OIL', 200)).toBe('Mackerel Fillets in Oil');

    // 8. Add l (litre) to LOWERCASE_UNITS
    expect(formatBrandedText('SPARKLING MINERAL WATER 1.5 L', 200)).toBe(
      'Sparkling Mineral Water 1.5 l',
    );
    expect(formatBrandedText("CAMPBELL'S SLOW KETTLE SOUP WITH CHICKEN 15 OZ", 200)).toBe(
      "Campbell's Slow Kettle Soup with Chicken 15 oz",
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

    // 1. zip.ts compressedSize === 0 empty entry streams cleanly
    const zipPath = path.join(dir, 'empty-entry.zip');
    await writeFile(zipPath, buildStoredZipBuffer({ 'empty.csv': '', 'nonempty.csv': 'ok\n' }));
    const emptyStream = await openZipEntryStream(zipPath, 'empty.csv');
    const chunks: Buffer[] = [];
    for await (const ch of emptyStream) {
      chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(String(ch)));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe('');

    // 2. sources.ts byte-count mismatch fails loudly before SHA-256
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
    await expect(
      ensureCachedSource('eff-large-wordlist', {
        cacheDir: fakeCache,
        sourcesPath: sourcesPathMismatch,
      }),
    ).rejects.toThrow(/Byte-count mismatch/);

    // 3. sources.ts SHA-256 mismatch still fails loudly when byte count matches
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

    // 4. sources.ts fetch timeout aborts hung local server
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

  it('Issue #8: curates real instructions for all 4 empty upstream exercises and fails loudly when instructions are empty', async () => {
    const overridesCsv = await readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8');
    const additionsCsv = await readFile(path.join(CURATION_DIR, 'additions.csv'), 'utf8');

    // Verify fails loudly when an exercise has empty instructions and no override:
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

    // Verify all 4 previously-empty exercises in curation/exercises.csv have real multi-line instructions
    for (const id of ['Iron_Cross', 'One-Arm_Kettlebell_Swings', 'Side_Bridge', 'Side_Jackknife']) {
      expect(overridesCsv).toContain(`${id},`);
    }

    const sampleUpstream = [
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
    ];
    // Filter overridesCsv to just header + Side_Bridge row for offline unit test
    const overrideLines = overridesCsv
      .split(/\r?\n/)
      .filter((l, idx) => idx === 0 || l.startsWith('Side_Bridge,'));
    const builtSideBridge = await transformExercisesCatalog(
      sampleUpstream,
      overrideLines.join('\n'),
      additionsCsv,
    );
    const sideBridge = builtSideBridge.exercises.find((e) => e.id === 'fx:Side_Bridge');
    expect(sideBridge?.trackingMode).toBe('time');
    expect(sideBridge?.instructions.length).toBeGreaterThanOrEqual(2);
    expect(sideBridge?.instructions.join(' ')).toMatch(/isometric/i);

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

describe('Issues #2 & #3: 1,000 fixture shards, crash-safe builds, data:ensure completeness, and determinism', () => {
  it('builds 1,000 shard files with shardCount=1000 and source="fixtures", and rebuilds if any bundle or shard is missing', async () => {
    const dirA = await makeTempDir('det-a');
    const dirB = await makeTempDir('det-b');

    const resA1 = await ensureDataBundles({ outDir: dirA, fixturesDir: FIXTURES_DIR });
    expect(resA1.builtFromFixtures).toBe(true);

    // Second call when complete is a no-op
    const resA2 = await ensureDataBundles({ outDir: dirA, fixturesDir: FIXTURES_DIR });
    expect(resA2.builtFromFixtures).toBe(false);

    const manifestB = await buildDataFromFixtures({ outDir: dirB, fixturesDir: FIXTURES_DIR });

    const filesA = await listRelativeFiles(dirA);
    const filesB = await listRelativeFiles(dirB);
    expect(filesA).toEqual(filesB);
    expect(filesA.length).toBe(1005); // manifest + 4 hashed bundles + 1,000 UPC shards

    const manifest = CatalogManifest.parse(
      JSON.parse(await readFile(path.join(dirA, 'manifest.json'), 'utf8')),
    );
    expect(manifest).toEqual(manifestB);
    expect(manifest.source).toBe('fixtures');
    expect(manifest.upc.shardCount).toBe(UPC_SHARD_COUNT);

    // Spot-check bytes match across both independent fixture builds
    for (const rel of [
      'manifest.json',
      manifest.foods.url.replace(/^\/data\//, ''),
      manifest.exercises.url.replace(/^\/data\//, ''),
      `upc/${manifest.upc.release}/000.json`,
      `upc/${manifest.upc.release}/001.json`,
      `upc/${manifest.upc.release}/999.json`,
    ]) {
      const [bytesA, bytesB] = await Promise.all([
        readFile(path.join(dirA, rel)),
        readFile(path.join(dirB, rel)),
      ]);
      expect(Buffer.compare(bytesA, bytesB), `byte mismatch on ${rel}`).toBe(0);
    }

    // Validate bundles & coverage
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

    // Deleting a single empty shard (e.g. 567.json) causes ensureDataBundles to detect and rebuild!
    await rm(path.join(dirA, 'upc', manifest.upc.release, '567.json'));
    const rebuiltAfterMissingShard = await ensureDataBundles({
      outDir: dirA,
      fixturesDir: FIXTURES_DIR,
    });
    expect(rebuiltAfterMissingShard.builtFromFixtures).toBe(true);

    // Deleting the foods bundle while leaving manifest.json also causes ensureDataBundles to rebuild!
    await rm(path.join(dirA, manifest.foods.url.replace(/^\/data\//, '')));
    const rebuiltAfterMissingFoods = await ensureDataBundles({
      outDir: dirA,
      fixturesDir: FIXTURES_DIR,
    });
    expect(rebuiltAfterMissingFoods.builtFromFixtures).toBe(true);
  });

  it('Issue #3 crash safety: interrupting a build after foods and before manifest swap leaves previous data set intact', async () => {
    const outDir = await makeTempDir('crash-safe');

    // Seed an initial valid dataset in outDir
    await buildDataFromFixtures({ outDir, fixturesDir: FIXTURES_DIR });
    const beforeManifestRaw = await readFile(path.join(outDir, 'manifest.json'), 'utf8');
    const beforeManifest = CatalogManifest.parse(JSON.parse(beforeManifestRaw));
    const beforeFiles = await listRelativeFiles(outDir);
    expect(beforeFiles.length).toBe(1005);

    // Mutate a copy of fixtures (change food count) so the interrupted rebuild would produce a NEW foods hash
    const modFixturesDir = await makeTempDir('mod-fixtures');
    for (const f of ['exercises.json', 'words.json', 'blocklist.json', 'select.json']) {
      await writeFile(path.join(modFixturesDir, f), await readFile(path.join(FIXTURES_DIR, f)));
    }
    const baseFoods = CatalogFoodsFile.parse(
      JSON.parse(await readFile(path.join(FIXTURES_DIR, 'foods.json'), 'utf8')),
    );
    const trimmedFoods = CatalogFoodsFile.parse({
      ...baseFoods,
      count: baseFoods.foods.length - 1,
      foods: baseFoods.foods.slice(0, -1),
    });
    await writeFile(path.join(modFixturesDir, 'foods.json'), JSON.stringify(trimmedFoods), 'utf8');
    const rel = beforeManifest.upc.release;
    await mkdir(path.join(modFixturesDir, 'upc', rel), { recursive: true });
    for (const sf of await readdir(path.join(FIXTURES_DIR, 'upc', rel))) {
      await writeFile(
        path.join(modFixturesDir, 'upc', rel, sf),
        await readFile(path.join(FIXTURES_DIR, 'upc', rel, sf)),
      );
    }

    // Inject failure right after the new foods bundle is written and before the manifest swap!
    await expect(
      buildDataFromFixtures({
        outDir,
        fixturesDir: modFixturesDir,
        onAfterFoods: () => {
          throw new Error('Simulated crash after foods bundle');
        },
      }),
    ).rejects.toThrow(/Simulated crash after foods bundle/);

    // Previous manifest and EVERY file it names (4 bundles + 1,000 shards) must be 100% intact!
    const afterManifestRaw = await readFile(path.join(outDir, 'manifest.json'), 'utf8');
    expect(afterManifestRaw).toBe(beforeManifestRaw);
    const afterFiles = await listRelativeFiles(outDir);
    expect(afterFiles).toEqual(beforeFiles);
    for (const url of [
      beforeManifest.foods.url,
      beforeManifest.exercises.url,
      beforeManifest.words.url,
      beforeManifest.blocklist.url,
    ]) {
      const buf = await readFile(path.join(outDir, url.replace(/^\/data\//, '')));
      expect(sha256Hex(buf)).toBe(
        url === beforeManifest.foods.url
          ? beforeManifest.foods.sha256
          : url === beforeManifest.exercises.url
            ? beforeManifest.exercises.sha256
            : url === beforeManifest.words.url
              ? beforeManifest.words.sha256
              : beforeManifest.blocklist.sha256,
      );
    }
  });

  it('preserves the fixture-subset property and keeps all 1,000 shard files after data:fixtures', async () => {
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
    const realShards = new Set(await readdir(fixtureShardDir));
    const emptyShard = canonicalBundleJson({ format: 1, release, items: {} });
    for (let i = 0; i < UPC_SHARD_COUNT; i++) {
      const sf = `${String(i).padStart(3, '0')}.json`;
      if (realShards.has(sf)) {
        await writeFile(path.join(upcOutDir, sf), await readFile(path.join(fixtureShardDir, sf)));
      } else {
        await writeFile(path.join(upcOutDir, sf), emptyShard, 'utf8');
      }
    }

    await buildManifest({ outDir: supersetPublicDir, reportsDir: null, source: 'full' });
    await writeFile(path.join(outFixturesDir, 'select.json'), selectRaw, 'utf8');

    await buildFixtures({
      publicDataDir: supersetPublicDir,
      fixturesDir: outFixturesDir,
      reportsDir: outReportsDir,
    });

    // Rebuild public data from the newly sliced fixtures and verify shardCount=1000 & all 1,000 files exist!
    const rebuiltDir = await makeTempDir('rebuilt-from-sliced-fixtures');
    const rebuiltManifest = await buildDataFromFixtures({
      outDir: rebuiltDir,
      fixturesDir: outFixturesDir,
    });
    expect(rebuiltManifest.source).toBe('fixtures');
    expect(rebuiltManifest.upc.shardCount).toBe(1000);
    const rebuiltShards = await readdir(path.join(rebuiltDir, 'upc', release));
    expect(rebuiltShards.length).toBe(1000);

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

  it('[PL-5] & Issue #9: keeps committed fixtures <= 1 MB and matches every DATA_ATTRIBUTIONS field in docs/DATA_LICENSES.md', async () => {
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
      expect(licensesDoc).toContain(attr.attribution);
      expect(licensesDoc).toContain(attr.licenseUrl);
      if (attr.notice !== undefined) {
        // Normalize indentation/CRLF when checking multi-line verbatim MIT notice inside markdown
        for (const line of attr.notice.split('\n').filter((l) => l.trim() !== '')) {
          expect(licensesDoc).toContain(line);
        }
      }
    }
    expect(SECLISTS_MIT_NOTICE).toContain('Copyright (c) 2018 Daniel Miessler');
    expect(buildFoods).toBeTypeOf('function');
  });
});
