/**
 * Schemas and types for the static data bundles built by `tools/data` and loaded by the PWA
 * (ARCHITECTURE §11.2–11.5, ADR-0006).
 *
 * Follows the `core/schema` conventions documented in `./common.ts`:
 * - Every schema and its inferred TypeScript type share a name.
 * - Object schemas use `z.looseObject` so future additive fields survive parsing.
 * - Cross-field checks also export their plain shape and check function.
 */
import { z } from './zod.ts';
import {
  APPARATUS,
  Anchor,
  Apparatus,
  Day,
  Equipment,
  ExerciseId,
  LoadType,
  MovementPattern,
  Muscle,
  NAME_MAX,
  Nutrients,
  PORTIONS_MAX,
  PORTION_LABEL_MAX,
  Portion,
  RestClass,
  TrackingMode,
} from './common.ts';

// ----------------------------------------------------------------------------------------------------------
// Shared bundle primitives
// ----------------------------------------------------------------------------------------------------------

/** Lowercase 64-hex-character SHA-256 digest used in `manifest.json` (§11.5). */
export const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
export const Sha256Hex = z.string().regex(SHA256_HEX_RE, 'Expected a lowercase 64-hex SHA-256');
export type Sha256Hex = z.infer<typeof Sha256Hex>;

/** Canonical 14-digit GTIN-14 key used in UPC shard maps (§11.3). */
export const CATALOG_GTIN14_RE = /^\d{14}$/;
export const CatalogGtin14 = z
  .string()
  .regex(CATALOG_GTIN14_RE, 'Expected a 14-digit GTIN-14')
  .refine((s) => !/^0+$/.test(s), 'GTIN-14 must not be all zeros');
export type CatalogGtin14 = z.infer<typeof CatalogGtin14>;

export const CATALOG_BASIS_UNITS = ['g', 'ml'] as const;
export const CatalogBasisUnit = z.enum(CATALOG_BASIS_UNITS);
export type CatalogBasisUnit = z.infer<typeof CatalogBasisUnit>;

/** Maximum length of a food category label (A1v #8). */
export const CATEGORY_MAX = 100;

// ----------------------------------------------------------------------------------------------------------
// §11.2 Generic foods (`foods-generic.<hash>.json`)
// ----------------------------------------------------------------------------------------------------------

export const CATALOG_FOOD_SOURCES = ['foundation', 'sr', 'fndds'] as const;
export const CatalogFoodSource = z.enum(CATALOG_FOOD_SOURCES);
export type CatalogFoodSource = z.infer<typeof CatalogFoodSource>;

export const USDA_FOOD_KEY_RE = /^usda:[1-9]\d{0,9}$/;
export const UsdaFoodKey = z
  .templateLiteral(['usda:', z.number()])
  .refine((s) => USDA_FOOD_KEY_RE.test(s), 'Expected a USDA food key such as usda:171705');
export type UsdaFoodKey = z.infer<typeof UsdaFoodKey>;

export const catalogFoodShape = {
  key: UsdaFoodKey,
  fdcId: z.int().min(1).max(9_999_999_999),
  source: CatalogFoodSource,
  name: z.string().min(1).max(NAME_MAX),
  aliases: z.array(z.string().min(1).max(NAME_MAX)),
  category: z.string().min(1).max(CATEGORY_MAX).nullable(),
  basis: CatalogBasisUnit,
  /** Optional liquid density (g / ml) on `ml`-basis foods so the client can also log them by weight. */
  gPerMl: z.number().positive().optional(),
  /** Nutrients per 100 g or per 100 ml (`basis`). */
  nutrients: Nutrients,
  /** Household portions with `amount` in `basis` units, at most 20 (§11.2). */
  portions: z.array(Portion).max(PORTIONS_MAX),
};

const CatalogFoodBase = z.looseObject(catalogFoodShape);
export type CatalogFood = z.infer<typeof CatalogFoodBase>;

export function checkCatalogFood(food: CatalogFood, ctx: z.RefinementCtx<CatalogFood>): void {
  if (food.key !== `usda:${food.fdcId}`) {
    ctx.addIssue({
      code: 'custom',
      path: ['key'],
      message: `key "${food.key}" must match "usda:${food.fdcId}"`,
    });
  }
  if (food.nutrients.energyKcal === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['nutrients', 'energyKcal'],
      message: 'Catalog foods must have a usable energyKcal value',
    });
  }
  if (food.basis === 'g' && food.gPerMl !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['gPerMl'],
      message: 'gPerMl may only be set when basis is "ml"',
    });
  }
}

export const CatalogFood = CatalogFoodBase.superRefine(checkCatalogFood);

export const catalogFoodsFileShape = {
  format: z.literal(1),
  release: Day,
  count: z.int().min(0),
  foods: z.array(CatalogFood),
};

const CatalogFoodsFileBase = z.looseObject(catalogFoodsFileShape);
export type CatalogFoodsFile = z.infer<typeof CatalogFoodsFileBase>;

export function checkCatalogFoodsFile(
  bundle: CatalogFoodsFile,
  ctx: z.RefinementCtx<CatalogFoodsFile>,
): void {
  if (bundle.count !== bundle.foods.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['count'],
      message: `count (${bundle.count}) must equal foods.length (${bundle.foods.length})`,
    });
  }
  for (let i = 1; i < bundle.foods.length; i++) {
    const prev = bundle.foods[i - 1]?.key ?? '';
    const curr = bundle.foods[i]?.key ?? '';
    if (!(prev < curr)) {
      ctx.addIssue({
        code: 'custom',
        path: ['foods', i, 'key'],
        message: `foods must be strictly sorted by key ("${prev}" before "${curr}")`,
      });
      break;
    }
  }
}

export const CatalogFoodsFile = CatalogFoodsFileBase.superRefine(checkCatalogFoodsFile);

// ----------------------------------------------------------------------------------------------------------
// §11.3 Static USDA Branded UPC shards (`upc/<release>/<ddd>.json`)
// ----------------------------------------------------------------------------------------------------------

export const upcFoodShape = {
  name: z.string().min(1).max(NAME_MAX),
  brand: z.string().min(1).max(NAME_MAX).nullable(),
  basis: CatalogBasisUnit,
  /** Nutrients per 100 `basis` units. */
  nutrients: Nutrients,
  servingSize: z.number().positive().nullable(),
  servingUnit: CatalogBasisUnit.nullable(),
  household: z.string().min(1).max(PORTION_LABEL_MAX).nullable(),
  discontinued: z.boolean(),
  fdcId: z.int().min(1).max(9_999_999_999),
};

const UpcFoodBase = z.looseObject(upcFoodShape);
export type UpcFood = z.infer<typeof UpcFoodBase>;

export function checkUpcFood(food: UpcFood, ctx: z.RefinementCtx<UpcFood>): void {
  if (food.nutrients.energyKcal === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['nutrients', 'energyKcal'],
      message: 'UPC foods must have a usable energyKcal value',
    });
  }
  if ((food.servingSize === null) !== (food.servingUnit === null)) {
    ctx.addIssue({
      code: 'custom',
      path: ['servingUnit'],
      message: 'servingSize and servingUnit must either both be null or both be set',
    });
  }
  if (food.servingUnit !== null && food.basis !== food.servingUnit) {
    ctx.addIssue({
      code: 'custom',
      path: ['basis'],
      message: `basis ("${food.basis}") must match servingUnit ("${food.servingUnit}") when set`,
    });
  }
}

export const UpcFood = UpcFoodBase.superRefine(checkUpcFood);

export const UpcShardFile = z.looseObject({
  format: z.literal(1),
  release: Day,
  items: z.record(CatalogGtin14, UpcFood),
});
export type UpcShardFile = z.infer<typeof UpcShardFile>;

// ----------------------------------------------------------------------------------------------------------
// §11.4 Exercises (`exercises.<hash>.json`)
// ----------------------------------------------------------------------------------------------------------

export const EXERCISE_LEVELS = ['beginner', 'intermediate', 'expert'] as const;
export const ExerciseLevel = z.enum(EXERCISE_LEVELS);
export type ExerciseLevel = z.infer<typeof ExerciseLevel>;

export const EXERCISE_MECHANICS = ['compound', 'isolation'] as const;
export const ExerciseMechanic = z.enum(EXERCISE_MECHANICS);
export type ExerciseMechanic = z.infer<typeof ExerciseMechanic>;

export const EXERCISE_FORCES = ['push', 'pull', 'static'] as const;
export const ExerciseForce = z.enum(EXERCISE_FORCES);
export type ExerciseForce = z.infer<typeof ExerciseForce>;

export const CatalogExerciseId = ExerciseId.refine(
  (id) => id.startsWith('fx:'),
  'Catalog exercise ids must start with "fx:"',
);
export type CatalogExerciseId = z.infer<typeof CatalogExerciseId>;

export const DefaultIncrement = z.looseObject({
  kg: z.number().min(0),
  lb: z.number().min(0),
});
export type DefaultIncrement = z.infer<typeof DefaultIncrement>;

export const catalogExerciseShape = {
  id: CatalogExerciseId,
  name: z.string().min(1).max(NAME_MAX),
  aliases: z.array(z.string().min(1).max(NAME_MAX)),
  equipment: Equipment,
  needs: z.array(Apparatus).default([]),
  loadType: LoadType,
  trackingMode: TrackingMode,
  movementPattern: MovementPattern,
  primaryMuscles: z.array(Muscle).min(1),
  secondaryMuscles: z.array(Muscle),
  unilateral: z.boolean(),
  anchor: Anchor.nullable(),
  kx: z.number().positive().max(2).nullable(),
  restClass: RestClass,
  defaultIncrement: DefaultIncrement,
  bodyweightFraction: z.number().min(0).max(1),
  instructions: z.array(z.string().min(1)).min(1),
  level: ExerciseLevel,
  mechanic: ExerciseMechanic.nullable(),
  force: ExerciseForce.nullable(),
};

const CatalogExerciseBase = z.looseObject(catalogExerciseShape);
export type CatalogExercise = z.infer<typeof CatalogExerciseBase>;

export function checkCatalogExercise(
  ex: CatalogExercise,
  ctx: z.RefinementCtx<CatalogExercise>,
): void {
  if ((ex.anchor === null) !== (ex.kx === null)) {
    ctx.addIssue({
      code: 'custom',
      path: ['kx'],
      message: 'anchor and kx must either both be null or both be set',
    });
  }
  if (ex.equipment === 'machine' && ex.anchor !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['anchor'],
      message: 'Machine exercises have no Strength Score anchor in v1 (§11.4)',
    });
  }
  const primarySet = new Set(ex.primaryMuscles);
  for (const m of ex.secondaryMuscles) {
    if (primarySet.has(m)) {
      ctx.addIssue({
        code: 'custom',
        path: ['secondaryMuscles'],
        message: `Muscle "${m}" must not appear in both primaryMuscles and secondaryMuscles`,
      });
      break;
    }
  }
  let prevNeedsIndex = -1;
  for (let i = 0; i < ex.needs.length; i++) {
    const item = ex.needs[i];
    if (item === undefined) continue;
    const idx = APPARATUS.indexOf(item);
    if (idx <= prevNeedsIndex) {
      ctx.addIssue({
        code: 'custom',
        path: ['needs', i],
        message: 'needs must have no duplicates and follow canonical APPARATUS order',
      });
      break;
    }
    prevNeedsIndex = idx;
  }
}

export const CatalogExercise = CatalogExerciseBase.superRefine(checkCatalogExercise);

export const CatalogExercisesSource = z.looseObject({
  repo: z.literal('yuhonas/free-exercise-db'),
  commit: z.string().regex(/^[0-9a-f]{40}$/, 'Expected a 40-hex git commit hash'),
});
export type CatalogExercisesSource = z.infer<typeof CatalogExercisesSource>;

export const catalogExercisesFileShape = {
  format: z.literal(1),
  source: CatalogExercisesSource,
  count: z.int().min(0),
  exercises: z.array(CatalogExercise),
};

const CatalogExercisesFileBase = z.looseObject(catalogExercisesFileShape);
export type CatalogExercisesFile = z.infer<typeof CatalogExercisesFileBase>;

export function checkCatalogExercisesFile(
  bundle: CatalogExercisesFile,
  ctx: z.RefinementCtx<CatalogExercisesFile>,
): void {
  if (bundle.count !== bundle.exercises.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['count'],
      message: `count (${bundle.count}) must equal exercises.length (${bundle.exercises.length})`,
    });
  }
  for (let i = 1; i < bundle.exercises.length; i++) {
    const prev = bundle.exercises[i - 1]?.id ?? '';
    const curr = bundle.exercises[i]?.id ?? '';
    if (!(prev < curr)) {
      ctx.addIssue({
        code: 'custom',
        path: ['exercises', i, 'id'],
        message: `exercises must be strictly sorted by id ("${prev}" before "${curr}")`,
      });
      break;
    }
  }
}

export const CatalogExercisesFile = CatalogExercisesFileBase.superRefine(checkCatalogExercisesFile);

// ----------------------------------------------------------------------------------------------------------
// §11.5 Words, blocklist and manifest
// ----------------------------------------------------------------------------------------------------------

export const EFF_WORDLIST_COUNT = 7776;

export const catalogWordsFileShape = {
  format: z.literal(1),
  source: z.string().min(1),
  count: z.literal(EFF_WORDLIST_COUNT),
  words: z.array(z.string().regex(/^[a-z-]+$/, 'Expected a lowercase EFF wordlist entry')),
};

const CatalogWordsFileBase = z.looseObject(catalogWordsFileShape);
export type CatalogWordsFile = z.infer<typeof CatalogWordsFileBase>;

export function checkCatalogWordsFile(
  bundle: CatalogWordsFile,
  ctx: z.RefinementCtx<CatalogWordsFile>,
): void {
  if (bundle.words.length !== EFF_WORDLIST_COUNT) {
    ctx.addIssue({
      code: 'custom',
      path: ['words'],
      message: `words.length (${bundle.words.length}) must equal ${EFF_WORDLIST_COUNT}`,
    });
  }
}

export const CatalogWordsFile = CatalogWordsFileBase.superRefine(checkCatalogWordsFile);

export const catalogBlocklistFileShape = {
  format: z.literal(1),
  source: z.string().min(1),
  count: z.int().min(0),
  entries: z.array(z.string().min(15).max(128)),
};

const CatalogBlocklistFileBase = z.looseObject(catalogBlocklistFileShape);
export type CatalogBlocklistFile = z.infer<typeof CatalogBlocklistFileBase>;

export function checkCatalogBlocklistFile(
  bundle: CatalogBlocklistFile,
  ctx: z.RefinementCtx<CatalogBlocklistFile>,
): void {
  if (bundle.count !== bundle.entries.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['count'],
      message: `count (${bundle.count}) must equal entries.length (${bundle.entries.length})`,
    });
  }
  for (let i = 1; i < bundle.entries.length; i++) {
    const prev = bundle.entries[i - 1] ?? '';
    const curr = bundle.entries[i] ?? '';
    if (!(prev < curr)) {
      ctx.addIssue({
        code: 'custom',
        path: ['entries', i],
        message: 'blocklist entries must be strictly sorted and deduplicated for binary search',
      });
      break;
    }
  }
}

export const CatalogBlocklistFile = CatalogBlocklistFileBase.superRefine(checkCatalogBlocklistFile);

export const BundleManifestEntry = z.looseObject({
  url: z.string().regex(/^\/data\/[a-z0-9._-]+\.json$/, 'Expected a /data/<name>.json URL'),
  sha256: Sha256Hex,
  count: z.int().min(0),
});
export type BundleManifestEntry = z.infer<typeof BundleManifestEntry>;

export const upcManifestEntryShape = {
  release: Day,
  shardCount: z.literal(1000),
  baseUrl: z.string().regex(/^\/data\/upc\/\d{4}-\d{2}-\d{2}\/$/, 'Expected /data/upc/<release>/'),
};

const UpcManifestEntryBase = z.looseObject(upcManifestEntryShape);
export type UpcManifestEntry = z.infer<typeof UpcManifestEntryBase>;

export function checkUpcManifestEntry(
  upc: UpcManifestEntry,
  ctx: z.RefinementCtx<UpcManifestEntry>,
): void {
  const expectedBase = `/data/upc/${upc.release}/`;
  if (upc.baseUrl !== expectedBase) {
    ctx.addIssue({
      code: 'custom',
      path: ['baseUrl'],
      message: `baseUrl "${upc.baseUrl}" must match "${expectedBase}"`,
    });
  }
}

export const UpcManifestEntry = UpcManifestEntryBase.superRefine(checkUpcManifestEntry);

export const MANIFEST_SOURCES = ['full', 'fixtures'] as const;
export const ManifestSource = z.enum(MANIFEST_SOURCES);
export type ManifestSource = z.infer<typeof ManifestSource>;

export const CatalogManifest = z.looseObject({
  format: z.literal(1),
  source: ManifestSource,
  foods: BundleManifestEntry,
  exercises: BundleManifestEntry,
  words: BundleManifestEntry,
  blocklist: BundleManifestEntry,
  upc: UpcManifestEntry,
});
export type CatalogManifest = z.infer<typeof CatalogManifest>;

// ----------------------------------------------------------------------------------------------------------
// Data attributions for Settings -> About -> Data sources & licences (ADR-0006 §5)
// ----------------------------------------------------------------------------------------------------------

export const DATA_ATTRIBUTION_IDS = [
  'usda-fdc',
  'open-food-facts',
  'free-exercise-db',
  'eff-wordlist',
  'seclists',
  'react-native-body-highlighter',
] as const;
export const DataAttributionId = z.enum(DATA_ATTRIBUTION_IDS);
export type DataAttributionId = z.infer<typeof DataAttributionId>;

export const dataAttributionShape = {
  id: DataAttributionId,
  name: z.string().min(1),
  license: z.string().min(1),
  licenseUrl: z.url(),
  sourceUrl: z.url(),
  redistributed: z.boolean(),
  attribution: z.string().min(1),
  notice: z.string().min(1).optional(),
};

const DataAttributionBase = z.looseObject(dataAttributionShape);
export type DataAttribution = z.infer<typeof DataAttributionBase>;

export function checkDataAttribution(
  attr: DataAttribution,
  ctx: z.RefinementCtx<DataAttribution>,
): void {
  if (attr.license === 'MIT' && (attr.notice === undefined || attr.notice.trim() === '')) {
    ctx.addIssue({
      code: 'custom',
      path: ['notice'],
      message: 'MIT-licensed attributions must include a non-empty copyright and permission notice',
    });
  }
}

export const DataAttribution = DataAttributionBase.superRefine(checkDataAttribution);

export const SECLISTS_MIT_NOTICE = `MIT License

Copyright (c) 2018 Daniel Miessler

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

export const BODY_HIGHLIGHTER_MIT_NOTICE = `MIT License

Copyright (c) 2022 ELABBASSI Hicham

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

/**
 * Required dataset attributions rendered offline on `/about/licenses` and documented verbatim in
 * `docs/DATA_LICENSES.md` (ADR-0006 §5).
 */
export const DATA_ATTRIBUTIONS: readonly DataAttribution[] = [
  {
    id: 'usda-fdc',
    name: 'USDA FoodData Central',
    license: 'CC0 1.0 Universal',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    sourceUrl: 'https://fdc.nal.usda.gov/',
    redistributed: true,
    attribution:
      'U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData Central. Available from https://fdc.nal.usda.gov/ (CC0 1.0 Universal).',
  },
  {
    id: 'open-food-facts',
    name: 'Open Food Facts',
    license: 'ODbL 1.0',
    licenseUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    sourceUrl: 'https://world.openfoodfacts.org/',
    redistributed: false,
    attribution:
      'Product data from Open Food Facts, available under the Open Database License (ODbL).',
  },
  {
    id: 'free-exercise-db',
    name: 'free-exercise-db',
    license: 'The Unlicense',
    licenseUrl: 'https://unlicense.org/',
    sourceUrl: 'https://github.com/yuhonas/free-exercise-db',
    redistributed: true,
    attribution:
      'Exercise metadata derived from yuhonas/free-exercise-db, dedicated to the public domain under The Unlicense.',
  },
  {
    id: 'eff-wordlist',
    name: 'EFF Large Wordlist for Random Passphrases',
    license: 'CC BY 3.0 US',
    licenseUrl: 'https://creativecommons.org/licenses/by/3.0/us/',
    sourceUrl: 'https://www.eff.org/dice',
    redistributed: true,
    attribution:
      'Passphrase generation wordlist from the Electronic Frontier Foundation (EFF Large Wordlist for Random Passphrases, by Joseph Bonneau), licensed under Creative Commons Attribution 3.0 United States (CC BY 3.0 US, https://creativecommons.org/licenses/by/3.0/us/).',
  },
  {
    id: 'seclists',
    name: 'SecLists Common-Credentials',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    sourceUrl: 'https://github.com/danielmiessler/SecLists',
    redistributed: true,
    attribution:
      'Common-passphrase blocklist derived from SecLists by Daniel Miessler and contributors, licensed under the MIT License.',
    notice: SECLISTS_MIT_NOTICE,
  },
  {
    id: 'react-native-body-highlighter',
    name: 'react-native-body-highlighter (muscle map body art)',
    license: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    sourceUrl: 'https://github.com/HichamELBSI/react-native-body-highlighter',
    redistributed: true,
    attribution:
      'Front and back body artwork in the muscle map adapted from react-native-body-highlighter 3.2.0 by ELABBASSI Hicham (MIT). Modified: path precision reduced, obliques mapped to abdominals, teres major grouped with lats, and the upper-back and gluteal regions split.',
    notice: BODY_HIGHLIGHTER_MIT_NOTICE,
  },
] as const;
