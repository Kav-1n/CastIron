import { describe, expect, it } from 'vitest';
import {
  BODY_HIGHLIGHTER_MIT_NOTICE,
  CATEGORY_MAX,
  CatalogBlocklistFile,
  CatalogExercise,
  CatalogExercisesFile,
  CatalogFood,
  CatalogFoodsFile,
  CatalogManifest,
  CatalogWordsFile,
  DATA_ATTRIBUTIONS,
  DataAttribution,
  EFF_WORDLIST_COUNT,
  SECLISTS_MIT_NOTICE,
  UpcFood,
  UpcShardFile,
} from './index.ts';

const SAMPLE_SHA = 'a'.repeat(64);
const SAMPLE_COMMIT = '1932bd844ae839ec2d9bcdc95be43f49636ee0d4';

const validFood = {
  key: 'usda:171477' as const,
  fdcId: 171477,
  source: 'sr' as const,
  name: 'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
  aliases: ['chicken breast', 'roasted chicken breast'],
  category: 'Poultry Products',
  basis: 'g' as const,
  nutrients: { energyKcal: 165, proteinG: 31.02, carbsG: 0, fatG: 3.57 },
  portions: [{ label: '1 cup, chopped or diced', amount: 140 }],
};

const validExercise = {
  id: 'fx:Barbell_Bench_Press_-_Medium_Grip',
  name: 'Barbell Bench Press',
  aliases: ['bench press', 'flat bench'],
  equipment: 'barbell' as const,
  loadType: 'barbell' as const,
  trackingMode: 'weightReps' as const,
  movementPattern: 'horizontalPush' as const,
  primaryMuscles: ['chest' as const],
  secondaryMuscles: ['shoulders' as const, 'triceps' as const],
  unilateral: false,
  anchor: 'bench' as const,
  kx: 1,
  restClass: 'heavyCompound' as const,
  defaultIncrement: { kg: 2.5, lb: 5 },
  bodyweightFraction: 0,
  instructions: ['Lie flat on the bench and grip the bar slightly wider than shoulder width.'],
  level: 'intermediate' as const,
  mechanic: 'compound' as const,
  force: 'push' as const,
};

describe('CatalogFood and CatalogFoodsFile', () => {
  it('accepts valid foods, ml-basis gPerMl, and preserves unknown fields (looseObject)', () => {
    const parsed = CatalogFood.parse({ ...validFood, futureField: true });
    expect(parsed).toMatchObject(validFood);
    expect((parsed as Record<string, unknown>).futureField).toBe(true);

    const mlFood = CatalogFood.parse({
      ...validFood,
      key: 'usda:748608',
      fdcId: 748608,
      basis: 'ml',
      gPerMl: 0.907,
    });
    expect(mlFood.gPerMl).toBe(0.907);
  });

  it('enforces category <= 100 chars (passes at 100, rejects at 101) and positive gPerMl on ml only', () => {
    expect(CATEGORY_MAX).toBe(100);
    expect(CatalogFood.safeParse({ ...validFood, category: 'c'.repeat(100) }).success).toBe(true);
    expect(CatalogFood.safeParse({ ...validFood, category: 'c'.repeat(101) }).success).toBe(false);

    // gPerMl disallowed when basis is 'g' or when <= 0
    expect(CatalogFood.safeParse({ ...validFood, basis: 'g', gPerMl: 1 }).success).toBe(false);
    expect(CatalogFood.safeParse({ ...validFood, basis: 'ml', gPerMl: 0 }).success).toBe(false);
    expect(CatalogFood.safeParse({ ...validFood, basis: 'ml', gPerMl: -0.9 }).success).toBe(false);
  });

  it('rejects mismatched key/fdcId and missing energyKcal', () => {
    expect(CatalogFood.safeParse({ ...validFood, key: 'usda:999' }).success).toBe(false);
    expect(CatalogFood.safeParse({ ...validFood, nutrients: { proteinG: 31 } }).success).toBe(
      false,
    );
    expect(CatalogFood.safeParse({ ...validFood, key: 'usda:0', fdcId: 0 }).success).toBe(false);
  });

  it('validates count and strict key ordering in CatalogFoodsFile', () => {
    const f1 = { ...validFood, key: 'usda:100' as const, fdcId: 100 };
    const f2 = { ...validFood, key: 'usda:200' as const, fdcId: 200 };
    expect(
      CatalogFoodsFile.safeParse({
        format: 1,
        release: '2026-10-29',
        count: 2,
        foods: [f1, f2],
      }).success,
    ).toBe(true);

    expect(
      CatalogFoodsFile.safeParse({
        format: 1,
        release: '2026-10-29',
        count: 1,
        foods: [f1, f2],
      }).success,
    ).toBe(false);

    expect(
      CatalogFoodsFile.safeParse({
        format: 1,
        release: '2026-10-29',
        count: 2,
        foods: [f2, f1],
      }).success,
    ).toBe(false);
  });
});

describe('UpcFood and UpcShardFile', () => {
  const validUpcFood = {
    name: 'Wesson Vegetable Oil',
    brand: 'Wesson',
    basis: 'ml' as const,
    nutrients: { energyKcal: 867, fatG: 93.33, proteinG: 0, carbsG: 0 },
    servingSize: 15,
    servingUnit: 'ml' as const,
    household: '1 Tbsp (15 ml)',
    discontinued: false,
    fdcId: 1105904,
  };

  it('accepts valid UPC foods and shard files', () => {
    expect(UpcFood.safeParse(validUpcFood).success).toBe(true);
    expect(
      UpcFood.safeParse({
        ...validUpcFood,
        basis: 'g',
        servingSize: null,
        servingUnit: null,
      }).success,
    ).toBe(true);
    expect(
      UpcShardFile.safeParse({
        format: 1,
        release: '2026-10-29',
        items: { '00027000612323': validUpcFood },
      }).success,
    ).toBe(true);
  });

  it('rejects missing energyKcal, mismatched servingSize/servingUnit, basis mismatch and invalid GTIN keys', () => {
    expect(UpcFood.safeParse({ ...validUpcFood, nutrients: { fatG: 10 } }).success).toBe(false);
    expect(UpcFood.safeParse({ ...validUpcFood, servingSize: null }).success).toBe(false);
    expect(UpcFood.safeParse({ ...validUpcFood, basis: 'g' }).success).toBe(false);
    expect(
      UpcShardFile.safeParse({
        format: 1,
        release: '2026-10-29',
        items: { '00000000000000': validUpcFood },
      }).success,
    ).toBe(false);
  });
});

describe('CatalogExercise and CatalogExercisesFile', () => {
  it('accepts valid exercises (including Castiron additions fx:cs-*)', () => {
    const parsed = CatalogExercise.parse(validExercise);
    expect(parsed.needs).toEqual([]);
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        id: 'fx:cs-hip-thrust-barbell',
        anchor: null,
        kx: null,
      }).success,
    ).toBe(true);
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        id: 'fx:cs-assisted-pull-up-machine',
        equipment: 'machine',
        loadType: 'bodyweight',
        anchor: null,
        kx: null,
      }).success,
    ).toBe(true);
  });

  it('[PG-8] defaults missing needs to [], enforces canonical APPARATUS order without duplicates, and rejects unknown apparatus', () => {
    const withoutNeeds = CatalogExercise.parse(validExercise);
    expect(withoutNeeds.needs).toEqual([]);

    const bundleWithoutNeeds = CatalogExercisesFile.parse({
      format: 1,
      source: { repo: 'yuhonas/free-exercise-db', commit: SAMPLE_COMMIT },
      count: 1,
      exercises: [validExercise],
    });
    expect(bundleWithoutNeeds.format).toBe(1);
    expect(bundleWithoutNeeds.exercises[0]?.needs).toEqual([]);

    expect(CatalogExercise.parse({ ...validExercise, needs: ['rack', 'bench'] }).needs).toEqual([
      'rack',
      'bench',
    ]);
    expect(
      CatalogExercise.parse({
        ...validExercise,
        needs: ['rack', 'bench', 'pullUpBar', 'dipBars'],
      }).needs,
    ).toEqual(['rack', 'bench', 'pullUpBar', 'dipBars']);

    // Duplicate apparatus
    expect(CatalogExercise.safeParse({ ...validExercise, needs: ['bench', 'bench'] }).success).toBe(
      false,
    );
    expect(
      CatalogExercise.safeParse({ ...validExercise, needs: ['rack', 'bench', 'rack'] }).success,
    ).toBe(false);

    // Out-of-order apparatus
    expect(CatalogExercise.safeParse({ ...validExercise, needs: ['bench', 'rack'] }).success).toBe(
      false,
    );
    expect(
      CatalogExercise.safeParse({ ...validExercise, needs: ['dipBars', 'pullUpBar'] }).success,
    ).toBe(false);

    // Unknown apparatus
    expect(CatalogExercise.safeParse({ ...validExercise, needs: ['sled'] }).success).toBe(false);
  });

  it('enforces fx: prefix, non-empty instructions, anchor/kx pairing, no anchor on machines and disjoint muscles', () => {
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        id: 'custom:3f2b8c1e-5d4a-4b6c-9e8f-0a1b2c3d4e5f',
      }).success,
    ).toBe(false);
    expect(CatalogExercise.safeParse({ ...validExercise, instructions: [] }).success).toBe(false);
    expect(CatalogExercise.safeParse({ ...validExercise, kx: null }).success).toBe(false);
    expect(CatalogExercise.safeParse({ ...validExercise, anchor: null }).success).toBe(false);
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        equipment: 'machine',
        loadType: 'stack',
      }).success,
    ).toBe(false);
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        secondaryMuscles: ['chest'],
      }).success,
    ).toBe(false);
    expect(
      CatalogExercise.safeParse({
        ...validExercise,
        primaryMuscles: [],
      }).success,
    ).toBe(false);
  });

  it('validates count and strict id sorting in CatalogExercisesFile', () => {
    const e1 = { ...validExercise, id: 'fx:A_Lift' };
    const e2 = { ...validExercise, id: 'fx:B_Lift' };
    expect(
      CatalogExercisesFile.safeParse({
        format: 1,
        source: { repo: 'yuhonas/free-exercise-db', commit: SAMPLE_COMMIT },
        count: 2,
        exercises: [e1, e2],
      }).success,
    ).toBe(true);
    expect(
      CatalogExercisesFile.safeParse({
        format: 1,
        source: { repo: 'yuhonas/free-exercise-db', commit: SAMPLE_COMMIT },
        count: 1,
        exercises: [e1, e2],
      }).success,
    ).toBe(false);
    expect(
      CatalogExercisesFile.safeParse({
        format: 1,
        source: { repo: 'yuhonas/free-exercise-db', commit: SAMPLE_COMMIT },
        count: 2,
        exercises: [e2, e1],
      }).success,
    ).toBe(false);
  });
});

describe('CatalogWordsFile, CatalogBlocklistFile, CatalogManifest and DATA_ATTRIBUTIONS', () => {
  it('validates EFF wordlist length of 7,776', () => {
    const words = Array.from({ length: EFF_WORDLIST_COUNT }, (_, i) => {
      let n = i;
      let s = '';
      for (let k = 0; k < 5; k++) {
        s += String.fromCharCode(97 + (n % 6));
        n = Math.floor(n / 6);
      }
      return s;
    });
    expect(
      CatalogWordsFile.safeParse({
        format: 1,
        source: 'eff_large_wordlist.txt',
        count: EFF_WORDLIST_COUNT,
        words,
      }).success,
    ).toBe(true);
    expect(
      CatalogWordsFile.safeParse({
        format: 1,
        source: 'eff_large_wordlist.txt',
        count: EFF_WORDLIST_COUNT,
        words: words.slice(0, 10),
      }).success,
    ).toBe(false);
  });

  it('validates sorted deduplicated blocklist entries of 15..128 chars', () => {
    expect(
      CatalogBlocklistFile.safeParse({
        format: 1,
        source: 'SecLists',
        count: 2,
        entries: ['123456789012345', 'correcthorsebatterystaple'],
      }).success,
    ).toBe(true);

    expect(
      CatalogBlocklistFile.safeParse({
        format: 1,
        source: 'SecLists',
        count: 2,
        entries: ['correcthorsebatterystaple', '123456789012345'],
      }).success,
    ).toBe(false);
    expect(
      CatalogBlocklistFile.safeParse({
        format: 1,
        source: 'SecLists',
        count: 1,
        entries: ['too-short-14ch'],
      }).success,
    ).toBe(false);
  });

  it('enforces manifest source ("full" | "fixtures"), shardCount === 1000 and UPC baseUrl', () => {
    const validManifest = {
      format: 1 as const,
      source: 'full' as const,
      foods: { url: '/data/foods-generic.abcdef012345.json', sha256: SAMPLE_SHA, count: 200 },
      exercises: { url: '/data/exercises.abcdef012345.json', sha256: SAMPLE_SHA, count: 60 },
      words: { url: '/data/words.abcdef012345.json', sha256: SAMPLE_SHA, count: 7776 },
      blocklist: { url: '/data/blocklist.abcdef012345.json', sha256: SAMPLE_SHA, count: 1000 },
      upc: { release: '2026-10-29', shardCount: 1000 as const, baseUrl: '/data/upc/2026-10-29/' },
    };
    expect(CatalogManifest.safeParse(validManifest).success).toBe(true);
    expect(CatalogManifest.safeParse({ ...validManifest, source: 'fixtures' }).success).toBe(true);
    expect(CatalogManifest.safeParse({ ...validManifest, source: 'dev' }).success).toBe(false);
    expect(
      CatalogManifest.safeParse({
        ...validManifest,
        upc: { ...validManifest.upc, shardCount: 3 },
      }).success,
    ).toBe(false);
    expect(
      CatalogManifest.safeParse({
        ...validManifest,
        upc: { release: '2026-10-29', shardCount: 1000, baseUrl: '/data/upc/2025-01-01/' },
      }).success,
    ).toBe(false);
  });

  it('[PL-5] includes licenseUrl on all 6 DATA_ATTRIBUTIONS entries and verbatim MIT notices on SecLists and body art', () => {
    expect(DATA_ATTRIBUTIONS.map((d) => d.id)).toEqual([
      'usda-fdc',
      'open-food-facts',
      'free-exercise-db',
      'eff-wordlist',
      'seclists',
      'react-native-body-highlighter',
    ]);
    for (const entry of DATA_ATTRIBUTIONS) {
      expect(DataAttribution.safeParse(entry).success).toBe(true);
      expect(entry.licenseUrl).toMatch(/^https:\/\//);
    }
    const off = DATA_ATTRIBUTIONS.find((d) => d.id === 'open-food-facts');
    expect(off?.redistributed).toBe(false);
    expect(off?.licenseUrl).toBe('https://opendatacommons.org/licenses/odbl/1-0/');

    const eff = DATA_ATTRIBUTIONS.find((d) => d.id === 'eff-wordlist');
    expect(eff?.licenseUrl).toBe('https://creativecommons.org/licenses/by/3.0/us/');

    const seclists = DATA_ATTRIBUTIONS.find((d) => d.id === 'seclists');
    expect(seclists?.licenseUrl).toBe('https://opensource.org/licenses/MIT');
    expect(seclists?.notice).toBe(SECLISTS_MIT_NOTICE);
    expect(seclists?.notice?.startsWith('MIT License\n\nCopyright (c) 2018 Daniel Miessler')).toBe(
      true,
    );
    expect(seclists?.notice).toContain('Permission is hereby granted, free of charge');

    const bodyArt = DATA_ATTRIBUTIONS.find((d) => d.id === 'react-native-body-highlighter');
    expect(bodyArt?.redistributed).toBe(true);
    expect(bodyArt?.licenseUrl).toBe('https://opensource.org/licenses/MIT');
    expect(bodyArt?.notice).toBe(BODY_HIGHLIGHTER_MIT_NOTICE);
    expect(bodyArt?.notice?.startsWith('MIT License\n\nCopyright (c) 2022 ELABBASSI Hicham')).toBe(
      true,
    );
    expect(bodyArt?.notice).toContain('Permission is hereby granted, free of charge');

    // R6h: MIT license requires non-empty notice
    for (const mitEntry of [seclists, bodyArt]) {
      if (mitEntry !== undefined) {
        const { notice: _omitted, ...withoutNotice } = mitEntry;
        expect(_omitted).toBeDefined();
        expect(DataAttribution.safeParse(withoutNotice).success).toBe(false);
        expect(DataAttribution.safeParse({ ...mitEntry, notice: '   ' }).success).toBe(false);
      }
    }
  });
});
