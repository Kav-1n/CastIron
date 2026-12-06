/**
 * `data:foods` — builds `/data/foods-generic.<hash>.json` from USDA FDC Foundation (`2026-10-29`),
 * SR Legacy (`2018-04`) and Survey / FNDDS (`2024-10-31`) CSV archives, plus curated aliases in
 * `tools/data/aliases.csv` (ARCHITECTURE §11.1, §11.2; ADR-0006 §1).
 *
 * Rules:
 * - Deduplicate on `normalizeSearchText(name)` across datasets preferring Foundation > SR Legacy >
 *   FNDDS, and preferring newer `fdcId` within the same dataset.
 * - Drop foods without usable energy (reported per source).
 * - Map the 17 Castiron nutrients via `resolveUsdaNutrients` (`tools/data/src/lib/nutrients.ts`);
 *   unreported nutrients stay absent.
 * - Liquid items with an explicit volume portion (`milliliter`, `liter`, or `fl oz` on a liquid
 *   beverage) convert from per-100 g to per-100 ml using USDA's own portion density (`gram_weight / ml`).
 * - Portions: drop `RACC`, `undetermined` (without modifier/description) and `Quantity not specified`,
 *   require `gram_weight > 0`, preserve USDA `seq_num` order, cap at 20.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  CATEGORY_MAX,
  type CatalogBasisUnit,
  CatalogFood,
  type CatalogFoodSource,
  CatalogFoodsFile,
  NAME_MAX,
  PORTIONS_MAX,
  PORTION_LABEL_MAX,
} from '@castiron/core/schema';
import { normalizeSearchText } from '@castiron/core/text';
import { ML_PER_US_FL_OZ } from '@castiron/core/units';
import { parseCsvRows, parseCsvStringRecords } from './lib/csv.ts';
import {
  type WrittenBundle,
  round3,
  writeHashedBundle,
  writeReportFile,
} from './lib/deterministic.ts';
import {
  type CanonicalUsdaNutrientId,
  type EnergySource,
  normalizeUsdaNutrientId,
  resolveUsdaNutrients,
} from './lib/nutrients.ts';
import { ALIASES_CSV_PATH, PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { type SourceId, ensureCachedSource } from './lib/sources.ts';
import { listZipEntries, openZipEntryStream } from './lib/zip.ts';
import { refreshStandaloneManifest } from './manifest.ts';

interface RawPortionRow {
  readonly id: number;
  readonly seqNum: number;
  readonly amountStr: string;
  readonly unitName: string;
  readonly portionDescription: string;
  readonly modifier: string;
  readonly gramWeight: number;
}

interface RawUsdaFood {
  readonly fdcId: number;
  readonly source: CatalogFoodSource;
  readonly name: string;
  readonly category: string | null;
  readonly rawNutrients: Map<CanonicalUsdaNutrientId, number>;
  readonly rawPortions: RawPortionRow[];
}

const SOLID_OR_DRY_RE =
  /\b(powder|powdered|dry|dried|mix|granules|crystals|leaves|grounds|beans|pods|concentrate|frozen|ice|gel|tablet|capsule|bar)\b/i;

const LIQUID_CATEGORY_RE =
  /\b(beverages?|milk|water|soft drinks?|coffee and tea|juice|beer|wine|liquor|cocktails|sport and energy drinks?|nutritional beverages?|plant-based milk)\b/i;

const EMBEDDED_ML_RE = /\b(\d+(?:\.\d+)?)\s*ml\b/i;
const LEADING_FL_OZ_RE = /^(\d+(?:\.\d+)?)\s*fl\s*oz\b/i;

function cleanNumericAmount(amtStr: string): string {
  const trimmed = amtStr.trim();
  if (trimmed === '') return '';
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return '';
  return String(round3(n));
}

export function formatUsdaPortionLabel(p: RawPortionRow): string | null {
  const unitLower = p.unitName.trim().toLowerCase();
  if (unitLower === 'racc') return null;

  const desc = p.portionDescription.trim();
  if (/^quantity not specified$/i.test(desc)) return null;

  // In Survey (FNDDS), modifier is a numeric 5-digit FNDDS portion code (e.g. "10205").
  const modRaw = p.modifier.trim();
  const mod = /^\d+$/.test(modRaw) ? '' : modRaw;

  const amt = cleanNumericAmount(p.amountStr);

  let label: string;
  if (desc !== '') {
    label =
      mod !== '' && !desc.toLowerCase().includes(mod.toLowerCase()) ? `${desc}, ${mod}` : desc;
  } else if (unitLower === '' || unitLower === 'undetermined') {
    if (mod === '' || /^undetermined$/i.test(mod)) return null;
    label = amt !== '' ? `${amt} ${mod}` : mod;
  } else {
    const base = amt !== '' ? `${amt} ${p.unitName.trim()}` : p.unitName.trim();
    label = mod !== '' ? `${base}, ${mod}` : base;
  }

  const normalized = label.replace(/\s+/g, ' ').trim();
  if (normalized === '' || /^undetermined$/i.test(normalized)) return null;
  return normalized.length > PORTION_LABEL_MAX
    ? normalized.slice(0, PORTION_LABEL_MAX).trim()
    : normalized;
}

/**
 * Infers `(basis, gramsPerMl)` for a generic USDA food. Returns `('ml', density)` only when the
 * food is a non-powder liquid with a reliable volume-to-gram reference portion in USDA `food_portion`.
 */
export function inferLiquidDensity(
  name: string,
  category: string | null,
  portions: readonly RawPortionRow[],
): { basis: CatalogBasisUnit; gramsPerMl: number } {
  if (SOLID_OR_DRY_RE.test(name)) {
    return { basis: 'g', gramsPerMl: 1 };
  }

  // Priority 1: explicit `milliliter` or `liter` measure_unit (e.g. Foundation oils, SR green tea)
  for (const p of portions) {
    if (!(p.gramWeight > 0)) continue;
    const amt = Number(p.amountStr);
    if (!(amt > 0)) continue;
    const unit = p.unitName.trim().toLowerCase();
    const mod = p.modifier.trim().toLowerCase();
    if (unit === 'milliliter' || mod === 'ml' || mod === 'milliliter') {
      const density = p.gramWeight / amt;
      if (density >= 0.7 && density <= 1.45) {
        return { basis: 'ml', gramsPerMl: density };
      }
    }
    if (unit === 'liter') {
      const density = p.gramWeight / (amt * 1000);
      if (density >= 0.7 && density <= 1.45) {
        return { basis: 'ml', gramsPerMl: density };
      }
    }
  }

  // Priority 2: liquid beverage category with an explicit `fl oz` or `(NNN ml)` portion
  if (category !== null && LIQUID_CATEGORY_RE.test(category)) {
    for (const p of portions) {
      if (!(p.gramWeight > 0)) continue;
      const unit = p.unitName.trim().toLowerCase();
      const amt = Number(p.amountStr);
      if (unit === 'fl oz' && amt > 0) {
        const density = p.gramWeight / (amt * ML_PER_US_FL_OZ);
        if (density >= 0.7 && density <= 1.45) {
          return { basis: 'ml', gramsPerMl: density };
        }
      }
      const flOzMatch = LEADING_FL_OZ_RE.exec(p.portionDescription.trim());
      if (flOzMatch !== null) {
        const flOz = Number(flOzMatch[1]);
        if (flOz > 0) {
          const density = p.gramWeight / (flOz * ML_PER_US_FL_OZ);
          if (density >= 0.7 && density <= 1.45) {
            return { basis: 'ml', gramsPerMl: density };
          }
        }
      }
      const mlMatch = EMBEDDED_ML_RE.exec(`${p.portionDescription} ${p.modifier}`);
      if (mlMatch !== null) {
        const ml = Number(mlMatch[1]);
        if (ml > 0) {
          const density = p.gramWeight / ml;
          if (density >= 0.7 && density <= 1.45) {
            return { basis: 'ml', gramsPerMl: density };
          }
        }
      }
    }
  }

  return { basis: 'g', gramsPerMl: 1 };
}

async function readDatasetFromZip(
  zipPath: string,
  source: CatalogFoodSource,
  expectedDataType: string,
): Promise<{
  foods: RawUsdaFood[];
  nonMatchingDataTypes: number;
}> {
  const entries = await listZipEntries(zipPath);

  // 1. Measure units (`id -> name`)
  const measureUnits = new Map<string, string>();
  {
    const stream = await openZipEntryStream(zipPath, 'measure_unit.csv', entries);
    let headerSkipped = false;
    for await (const row of parseCsvRows(stream)) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      measureUnits.set(row[0] ?? '', row[1] ?? '');
    }
  }

  // 2. Categories
  const categoryByFoodOrCatId = new Map<string, string>();
  const usesWweia = source === 'fndds';
  if (usesWweia) {
    const wweiaDesc = new Map<string, string>();
    let headerSkipped = false;
    for await (const row of parseCsvRows(
      await openZipEntryStream(zipPath, 'wweia_food_category.csv', entries),
    )) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      wweiaDesc.set(row[0] ?? '', (row[1] ?? '').trim());
    }
    headerSkipped = false;
    for await (const row of parseCsvRows(
      await openZipEntryStream(zipPath, 'survey_fndds_food.csv', entries),
    )) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const catDesc = wweiaDesc.get(row[2] ?? '');
      if (catDesc !== undefined && catDesc !== '') {
        categoryByFoodOrCatId.set(row[0] ?? '', catDesc);
      }
    }
  } else {
    let headerSkipped = false;
    for await (const row of parseCsvRows(
      await openZipEntryStream(zipPath, 'food_category.csv', entries),
    )) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const desc = (row[2] ?? '').trim();
      if (desc !== '') {
        categoryByFoodOrCatId.set(row[0] ?? '', desc);
      }
    }
  }

  // 3. `food.csv`
  const foodsByFdc = new Map<string, RawUsdaFood>();
  let nonMatchingDataTypes = 0;
  {
    let headerSkipped = false;
    for await (const row of parseCsvRows(await openZipEntryStream(zipPath, 'food.csv', entries))) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const fdcStr = row[0] ?? '';
      const dataType = row[1] ?? '';
      if (dataType !== expectedDataType) {
        nonMatchingDataTypes++;
        continue;
      }
      const fdcId = Number(fdcStr);
      if (!Number.isInteger(fdcId) || fdcId <= 0) continue;
      const rawDesc = (row[2] ?? '').replace(/\s+/g, ' ').trim();
      const name = rawDesc.length > NAME_MAX ? rawDesc.slice(0, NAME_MAX).trim() : rawDesc;
      const rawCat = usesWweia
        ? categoryByFoodOrCatId.get(fdcStr)
        : categoryByFoodOrCatId.get(row[3] ?? '');
      const category =
        rawCat && rawCat.length > 0
          ? rawCat.length > CATEGORY_MAX
            ? rawCat.slice(0, CATEGORY_MAX).trim()
            : rawCat
          : null;

      foodsByFdc.set(fdcStr, {
        fdcId,
        source,
        name,
        category,
        rawNutrients: new Map(),
        rawPortions: [],
      });
    }
  }

  // 4. `food_nutrient.csv`
  {
    let headerSkipped = false;
    for await (const row of parseCsvRows(
      await openZipEntryStream(zipPath, 'food_nutrient.csv', entries),
    )) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const food = foodsByFdc.get(row[1] ?? '');
      if (food === undefined) continue;
      const canonicalId = normalizeUsdaNutrientId(row[2] ?? '');
      if (canonicalId === null) continue;
      const amtStr = (row[3] ?? '').trim();
      if (amtStr === '') continue;
      food.rawNutrients.set(canonicalId, Number(amtStr));
    }
  }

  // 5. `food_portion.csv`
  {
    let headerSkipped = false;
    for await (const row of parseCsvRows(
      await openZipEntryStream(zipPath, 'food_portion.csv', entries),
    )) {
      if (!headerSkipped) {
        headerSkipped = true;
        continue;
      }
      const food = foodsByFdc.get(row[1] ?? '');
      if (food === undefined) continue;
      const seqStr = (row[2] ?? '').trim();
      const seqNum = seqStr === '' ? Number.MAX_SAFE_INTEGER : Number(seqStr);
      const unitName = measureUnits.get(row[4] ?? '') ?? '';
      food.rawPortions.push({
        id: Number(row[0] ?? '0'),
        seqNum: Number.isFinite(seqNum) ? seqNum : Number.MAX_SAFE_INTEGER,
        amountStr: row[3] ?? '',
        unitName,
        portionDescription: row[5] ?? '',
        modifier: row[6] ?? '',
        gramWeight: Number(row[7] ?? '0'),
      });
    }
  }

  return {
    foods: [...foodsByFdc.values()],
    nonMatchingDataTypes,
  };
}

export async function loadAliasesMap(
  aliasesPath: string = ALIASES_CSV_PATH,
): Promise<Map<number, string[]>> {
  const csvText = await readFile(aliasesPath, 'utf8');
  const { records } = await parseCsvStringRecords(csvText);
  const map = new Map<number, string[]>();
  for (const row of records) {
    const fdcId = Number((row.fdcId ?? '').trim());
    if (!Number.isInteger(fdcId) || fdcId <= 0) {
      throw new Error(`Invalid fdcId "${String(row.fdcId)}" in aliases.csv`);
    }
    const aliases = (row.aliases ?? '')
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (map.has(fdcId)) {
      throw new Error(`Duplicate fdcId ${fdcId} in aliases.csv`);
    }
    map.set(fdcId, aliases);
  }
  return map;
}

export async function buildFoods(
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    sourcesPath?: string;
    aliasesPath?: string;
    updateManifest?: boolean;
  } = {},
): Promise<WrittenBundle & { count: number; release: string }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;
  const aliasesMap = await loadAliasesMap(options.aliasesPath ?? ALIASES_CSV_PATH);

  const datasetSpecs: readonly {
    sourceId: SourceId;
    source: CatalogFoodSource;
    dataType: string;
  }[] = [
    { sourceId: 'usda-foundation', source: 'foundation', dataType: 'foundation_food' },
    { sourceId: 'usda-sr-legacy', source: 'sr', dataType: 'sr_legacy_food' },
    { sourceId: 'usda-survey', source: 'fndds', dataType: 'survey_fndds_food' },
  ];

  let usdaRelease = '2026-10-29';
  const inputCounts: Record<string, number> = {};
  const droppedFoods = {
    empty_name: 0,
    missing_energy: 0,
    invalid_nutrient_value: 0,
    implausible: 0,
    duplicate_normalized_name: 0,
  };
  const droppedPortions = {
    non_positive_weight: 0,
    racc_or_undetermined: 0,
    duplicate_label: 0,
    over_max_20: 0,
  };
  const energyFallbackCounts: Record<EnergySource, number> = {
    '1008': 0,
    '2047': 0,
    '2048': 0,
    '1062_kj': 0,
    '4p_4c_9f': 0,
  };
  const sourceOutputCounts: Record<CatalogFoodSource, number> = {
    foundation: 0,
    sr: 0,
    fndds: 0,
  };
  const basisCounts: Record<CatalogBasisUnit, number> = { g: 0, ml: 0 };

  const seenNormalizedNames = new Set<string>();
  const catalogFoods: CatalogFood[] = [];

  for (const spec of datasetSpecs) {
    const { path: zipPath, config } = await ensureCachedSource(spec.sourceId, {
      ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
      ...(options.sourcesPath !== undefined ? { sourcesPath: options.sourcesPath } : {}),
    });
    usdaRelease = config.usdaRelease;

    const { foods } = await readDatasetFromZip(zipPath, spec.source, spec.dataType);
    inputCounts[spec.source] = foods.length;

    // Within a dataset, prefer the newest fdcId when two releases share the same normalized name.
    foods.sort((a, b) => b.fdcId - a.fdcId);

    for (const raw of foods) {
      if (raw.name === '') {
        droppedFoods.empty_name++;
        continue;
      }

      // Sort portions in USDA seq_num order before inferring liquid density, then round gPerMl
      // first (R6d) so `value * gPerMl` agrees with the stored per-100-ml nutrient values.
      const sortedPortions = [...raw.rawPortions].sort((a, b) =>
        a.seqNum !== b.seqNum ? a.seqNum - b.seqNum : a.id - b.id,
      );
      const { basis, gramsPerMl } = inferLiquidDensity(raw.name, raw.category, sortedPortions);
      const gPerMl = basis === 'ml' ? round3(gramsPerMl) : undefined;

      const resolved = resolveUsdaNutrients(raw.rawNutrients, {
        scaleFactor: gPerMl ?? 1,
        basis,
      });
      if (!resolved.ok) {
        droppedFoods[resolved.reason]++;
        continue;
      }

      const normName = normalizeSearchText(raw.name);
      if (normName === '') {
        droppedFoods.empty_name++;
        continue;
      }
      if (seenNormalizedNames.has(normName)) {
        droppedFoods.duplicate_normalized_name++;
        continue;
      }
      seenNormalizedNames.add(normName);

      const seenLabels = new Set<string>();
      const portions: { label: string; amount: number }[] = [];
      for (const p of sortedPortions) {
        if (!Number.isFinite(p.gramWeight) || p.gramWeight <= 0) {
          droppedPortions.non_positive_weight++;
          continue;
        }
        const label = formatUsdaPortionLabel(p);
        if (label === null) {
          droppedPortions.racc_or_undetermined++;
          continue;
        }
        const labelKey = label.toLowerCase();
        if (seenLabels.has(labelKey)) {
          droppedPortions.duplicate_label++;
          continue;
        }
        const amount = round3(gPerMl !== undefined ? p.gramWeight / gPerMl : p.gramWeight);
        if (amount <= 0) {
          droppedPortions.non_positive_weight++;
          continue;
        }
        if (portions.length >= PORTIONS_MAX) {
          droppedPortions.over_max_20++;
          continue;
        }
        seenLabels.add(labelKey);
        portions.push({ label, amount });
      }

      const aliases = aliasesMap.get(raw.fdcId) ?? [];
      energyFallbackCounts[resolved.energySource]++;
      sourceOutputCounts[spec.source]++;
      basisCounts[basis]++;

      catalogFoods.push(
        CatalogFood.parse({
          key: `usda:${raw.fdcId}`,
          fdcId: raw.fdcId,
          source: spec.source,
          name: raw.name,
          aliases,
          category: raw.category,
          basis,
          ...(gPerMl !== undefined ? { gPerMl } : {}),
          nutrients: resolved.nutrients,
          portions,
        }),
      );
    }
  }

  // Verify every curated fdcId in aliases.csv matched a kept food
  const keptFdcIds = new Set(catalogFoods.map((f) => f.fdcId));
  const unmatchedAliases = [...aliasesMap.keys()].filter((id) => !keptFdcIds.has(id));
  if (unmatchedAliases.length > 0) {
    throw new Error(
      `aliases.csv references missing/deduplicated fdcIds: ${unmatchedAliases.join(', ')}`,
    );
  }

  // Sort strictly by key in UTF-16 order (§11.2)
  catalogFoods.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  const payload = CatalogFoodsFile.parse({
    format: 1,
    release: usdaRelease,
    count: catalogFoods.length,
    foods: catalogFoods,
  });

  const written = await writeHashedBundle(outDir, 'foods-generic', payload);

  await writeReportFile(reportsDir, 'foods', {
    script: 'foods',
    release: usdaRelease,
    inputCounts,
    outputCount: payload.count,
    bySource: sourceOutputCounts,
    byBasis: basisCounts,
    aliasedFoodCount: aliasesMap.size,
    energyFallbacks: energyFallbackCounts,
    droppedFoods,
    droppedPortions,
    output: {
      filename: written.filename,
      sha256: written.sha256,
      sizes: written.sizes,
    },
  });

  if (options.updateManifest !== false) {
    await refreshStandaloneManifest({
      outDir,
      reportsDir,
      preferredSource: written.previousManifestSource,
      scriptName: 'foods',
    });
  }

  return { ...written, count: payload.count, release: usdaRelease };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildFoods();
  console.log(
    `[data:foods] wrote ${res.filename} (${res.count} foods, ${res.sizes.brotliBytes} B Brotli)`,
  );
}
